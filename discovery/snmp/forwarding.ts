// Which hardware addresses a switch has heard on which port, and which VLAN each port is in.
import { breathe } from '../net/timing.ts';
import type { Interface } from './interfaces.ts';
import { BRIDGE, CISCO } from './oids.ts';
import type { Device } from './session.ts';
import { asNumber, asText, macOfRow, portsInMap } from './values.ts';
import { type Column, walk } from './walk.ts';

/** Enough for a big site's core switch. */
const MOST_LEARNED = 32_768;
/** Cisco keeps a table for each VLAN. After this many we have seen enough. */
const MOST_VLANS = 128;

export type Forwarding = {
  /** Interface index to the addresses heard there. */
  learned: Map<number, Set<string>>;
  /** Everything in the bridge table, by interface index. */
  bridged: Set<number>;
  /** Interface index to words such as 'Tills (20)'. */
  vlans: Map<number, string>;
  /** It has tables for each VLAN but would not show them to this login. */
  hidden: boolean;
  /** Turns the bridge's own port numbers into interface numbers. */
  toInterface: (port: number) => number | null;
};

function translator(table: Column, all: Interface[]): (port: number) => number | null {
  const map = new Map([...table].flatMap(([port, value]) => { const i = asNumber(value); return i ? [[Number(port), i] as const] : []; }));
  const known = new Set(all.map((i) => i.index));
  // With no table to go by, or a number that isn't in it, nearly every maker uses the interface number itself.
  return (port) => (port <= 0 ? null : map.get(port) ?? (known.has(port) ? port : null));
}

export async function readForwarding(device: Device, all: Interface[], isCisco: boolean): Promise<Forwarding> {
  const table = await walk(device, BRIDGE.portToInterface, 4096);
  const toInterface = translator(table, all);
  const out: Forwarding = { learned: new Map(), bridged: new Set(), vlans: new Map(), hidden: false, toInterface };
  const add = (rows: Column, toInterface: (port: number) => number | null): void => {
    for (const [row, value] of rows) {
      const [mac, index] = [macOfRow(row), toInterface(asNumber(value) ?? 0)];
      if (!mac || index === null) continue;
      if (!out.learned.has(index)) out.learned.set(index, new Set());
      out.learned.get(index)!.add(mac);
    }
  };
  for (const port of table.keys()) { const index = toInterface(Number(port)); if (index !== null) out.bridged.add(index); }

  const byVlan = await walk(device, BRIDGE.learnedByVlan, MOST_LEARNED);
  add(byVlan, toInterface);
  if (!byVlan.size) {
    add(await walk(device, BRIDGE.learned, MOST_LEARNED), toInterface);
    if (isCisco) out.hidden = await readEachVlan(device, all, add, out.bridged);
  }
  await readVlans(device, toInterface, isCisco, all, out.vlans);
  return out;
}

/** Older Cisco switches answer about one VLAN at a time: ask again as 'community@20', or in version 3 with the context 'vlan-20'. */
async function readEachVlan(device: Device, all: Interface[], add: (rows: Column, to: (port: number) => number | null) => void, bridged: Set<number>): Promise<boolean> {
  const states = await walk(device, CISCO.vlanState, 4096);
  const vlans = [...states].filter(([, state]) => asNumber(state) === 1).map(([row]) => Number(row.split('.').pop())).filter((id) => id > 1 && !(id >= 1002 && id <= 1005));
  let shown = 0;
  for (const [tried, vlan] of vlans.slice(0, MOST_VLANS).entries()) {
    if (device.done || (tried >= 3 && !shown)) break; // three locked doors in a row: the rest will be the same
    const inside = device.inVlan(vlan);
    try {
      const table = await walk(inside, BRIDGE.portToInterface, 4096);
      if (!table.size) continue;
      shown++;
      const toInterface = translator(table, all);
      for (const port of table.keys()) { const index = toInterface(Number(port)); if (index !== null) bridged.add(index); }
      add(await walk(inside, BRIDGE.learned, MOST_LEARNED), toInterface);
    } finally { inside.close(); }
  }
  return vlans.length > 0 && shown === 0;
}

/** 'Tills (20)', or 'VLAN 20' when nobody gave it a name of its own. */
function vlanWords(id: number, name: string): string {
  const plain = !name || /^(default(_?vlan)?|vlan[ _-]?0*\d+)$/i.test(name);
  return plain ? `VLAN ${id}` : `${name.slice(0, 40)} (${id})`;
}

async function readVlans(device: Device, toInterface: (port: number) => number | null, isCisco: boolean, all: Interface[], out: Map<number, string>): Promise<void> {
  const names = new Map<number, string>();
  for (const [row, value] of await walk(device, BRIDGE.vlanName, 4096)) names.set(Number(row), asText(value, 60));
  const own = new Map<number, number>();
  const tagged = new Map<number, number>();
  for (const [port, value] of await walk(device, BRIDGE.portVlan, 4096)) {
    const [index, id] = [toInterface(Number(port)), asNumber(value)];
    if (index !== null && id) own.set(index, id);
  }
  if (own.size) {
    const plain = await walk(device, BRIDGE.vlanUntagged, 4096);
    let read = 0;
    for (const [row, value] of await walk(device, BRIDGE.vlanPorts, 4096)) {
      if (++read % 100 === 0) await breathe(); // a big switch has a map of all its ports for each of thousands of VLANs
      const bare = new Set(portsInMap(plain.get(row)));
      for (const port of portsInMap(value)) {
        const index = bare.has(port) ? null : toInterface(port);
        if (index !== null) tagged.set(index, (tagged.get(index) ?? 0) + 1);
      }
    }
  }
  const trunks = new Set<number>();
  if (isCisco) {
    for (const [row, value] of await walk(device, CISCO.vlanName, 4096)) names.set(Number(row.split('.').pop()), asText(value, 60));
    for (const [row, value] of await walk(device, CISCO.portVlan, 4096)) { const id = asNumber(value); if (id && !own.has(Number(row))) own.set(Number(row), id); }
    for (const [row, value] of await walk(device, CISCO.trunking, 4096)) if (asNumber(value) === 1) trunks.add(Number(row));
  }
  // A network that has never been divided up has everything in VLAN 1. Saying so on every port would only be noise.
  if (!trunks.size && !tagged.size && [...own.values()].every((id) => id === 1)) return;
  for (const { index } of all) {
    const id = own.get(index);
    const more = tagged.get(index) ?? 0;
    if (trunks.has(index)) out.set(index, 'Several VLANs');
    else if (id) out.set(index, `${vlanWords(id, names.get(id) ?? '')}${more ? `, and ${more} more` : ''}`);
    else if (more) out.set(index, more === 1 ? 'One VLAN, tagged' : `${more} VLANs, tagged`);
  }
}
