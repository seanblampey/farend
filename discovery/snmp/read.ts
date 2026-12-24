// Everything one switch or router can tell us, put together the way the website wants it.
import type { DeviceKind, SwitchView } from '../../shared/schema.ts';
import { breathe } from '../net/timing.ts';
import { type Forwarding, readForwarding } from './forwarding.ts';
import { type Interface, readGroups, readInterfaces, readSockets, type Socket } from './interfaces.ts';
import { makerOf, makesNetworkGear, readDetails } from './makers.ts';
import { type Heard, onlyNeighbour, readNeighbours, usualMac } from './neighbours.ts';
import { ARP, LLDP_LOCAL, makerPart, NATURE, PART_TO_INTERFACE, SYSTEM } from './oids.ts';
import { readPower } from './power.ts';
import type { Device, Value } from './session.ts';
import { asMac, asNumber, asText, ipOfBytes } from './values.ts';
import { walk } from './walk.ts';

/** What anything that answers SNMP says first. */
export type Greeting = { about: string; objectId: string; name: string; services: number | null };

export async function greet(device: Device): Promise<Greeting> {
  const v = await device.get(Object.values(SYSTEM));
  return { about: asText(v.get(SYSTEM.about), 400), objectId: asText(v.get(SYSTEM.objectId)), name: asText(v.get(SYSTEM.name)), services: asNumber(v.get(SYSTEM.services)) };
}

/** One more question that tells printers, battery backups and storage from things cables meet at. */
export type Nature = Map<string, Value>;
export const readNature = (device: Device): Promise<Nature> => device.get(Object.values(NATURE));

const bridgePorts = (nature: Nature): number => asNumber(nature.get(NATURE.bridgePorts)) ?? 0;
export const bridgeMac = (nature: Nature): string => asMac(nature.get(NATURE.bridgeMac));

/** Worth reading its ports. Computers and storage say they work at other levels; switches say they pass traffic along (the second bit). */
export function passesTrafficOn(hello: Greeting, nature: Nature): boolean {
  if ([NATURE.printerName, NATURE.printerSerial, NATURE.upsModel, NATURE.apcModel, NATURE.synologyModel, NATURE.qnapModel].some((oid) => nature.has(oid))) return false;
  return ((hello.services ?? 0) & 0b010) !== 0 || bridgePorts(nature) > 1 || makesNetworkGear(hello.objectId, hello.about);
}

export type SwitchAnswer = {
  /** Null when it has fewer than two sockets, so it is on the end of a cable rather than where cables meet. */
  view: SwitchView | null;
  kind: DeviceKind | null;
  /** Every hardware address the device itself uses, so it isn't mistaken for something plugged in. */
  own: string[];
  heard: Heard[];
  /** Its own memory of who has which address. */
  arp: { ip: string; mac: string }[];
  /** Plain sentences. */
  problems: string[];
};

const RADIO = 71;
const hasRadio = (all: Interface[]): boolean => all.some((i) => i.type === RADIO || /^(wlan|wifi|ath|wl\d|rai?\d|radio)/i.test(i.name));

function kindOf({ about, objectId }: Greeting, nature: Nature, all: Interface[], learned: boolean): DeviceKind {
  if (/firewall|fortigate|sonicwall|pfsense|opnsense|adaptive security|\basa\b/i.test(about) || makerPart(objectId).startsWith('12356.')) return 'firewall';
  if (/switch/i.test(about)) return 'switch';
  if (/router|gateway|routeros|edgeos|vyos|openwrt/i.test(about)) return 'router';
  if (hasRadio(all)) return 'access-point';
  return learned || bridgePorts(nature) > 1 || asNumber(nature.get(NATURE.forwards)) !== 1 ? 'switch' : 'router';
}

/** The most hardware addresses to keep for one port, and for one switch over all of its ports. Ports that work as one each get the lot. */
const MOST_ON_PORT = 4096;
const MOST_BEHIND = 65_536;

/** Reads in order of usefulness, so a slow device that runs out of time has already given the best of it. */
export async function readSwitch(device: Device, hello: Greeting, nature: Nature, hostKey: string): Promise<SwitchAnswer> {
  const number = makerPart(hello.objectId);
  const isCisco = number.startsWith('9.') && !number.startsWith('9.6.1.'); // the small business range works like everyone else's
  const called = hello.name || device.address;
  const all = await readInterfaces(device);
  const chassis = asMac((await walk(device, LLDP_LOCAL.chassis, 1)).get('0'));
  const own = [...new Set([...all.map((i) => i.mac), bridgeMac(nature), chassis].filter(Boolean))];
  const forwarding = await readForwarding(device, all, isCisco);
  const learned = forwarding.learned.size > 0;
  const clues = { poe: new Set<number>(), sfp: new Set<number>(), bridged: forwarding.bridged };
  const rough = readSockets(all, clues);
  const kind = rough.length < 2 && !learned ? (hasRadio(all) && makesNetworkGear(hello.objectId, hello.about) ? 'access-point' : null) : kindOf(hello, nature, all, learned);
  if (rough.length < 2) return { view: null, kind, own, heard: [], arp: [], problems: troubleReading(device, called, false) };

  const known = new Set(rough.map((s) => s.index));
  const neighbours = (await readNeighbours(device, all, known, forwarding.toInterface, isCisco)).filter((h) => known.has(h.index));
  const heardThrough = macsOn(forwarding, await readGroups(device, all), new Set(own));
  const heardOn = new Map<number, Heard[]>();
  for (const [index, some] of Map.groupBy(neighbours, (h) => h.index)) {
    const usual = usualMac(heardThrough(index));
    heardOn.set(index, some.map((h) => ({ ...h, neighbour: { ...h.neighbour, mac: usual(h.neighbour) } })));
    await breathe(); // on a busy switch each of these is a long list
  }
  const power = await readPower(device, hello.objectId, rough);
  const { sfpParts, ...details } = await readDetails(device, hello.objectId, hello.about);
  if (sfpParts.size) for (const [row, v] of await walk(device, PART_TO_INTERFACE, 8192)) if (sfpParts.has(row.split('.')[0])) clues.sfp.add(Number(String(v).split('.').pop()));
  const sockets = readSockets(all, { ...clues, poe: new Set(power.keys()) });
  const arp = await readArp(device);

  let room = MOST_BEHIND;
  const behind = (index: number): string[] => { const macs = room ? heardThrough(index).slice(0, room) : []; room -= macs.length; return macs; };
  const problems = troubleReading(device, called, true);
  if (forwarding.hidden) {
    problems.push(`${called} would not say which devices are on each port. It keeps a list for each VLAN and did not open them to this login.${device.login.kind === 'v3' ? ' On a Cisco switch, add “context vlan- match prefix” to the login’s SNMP group.' : ''}`);
  }
  return {
    kind, own, heard: [...heardOn.values()].flat(), arp, problems,
    view: {
      hostKey, source: 'snmp', name: hello.name, maker: details.maker || makerOf(hello.objectId, hello.about), model: details.model, serial: details.serial, firmware: details.firmware,
      ports: sockets.slice(0, 1024).map((s: Socket) => ({
        index: s.index, name: s.name || s.about.slice(0, 120).trimEnd() || `Port ${s.number ?? s.index}`, alias: s.alias, number: s.number, kind: s.kind, up: s.up, enabled: s.enabled,
        speed: s.up ? s.speed : null, maxSpeed: s.maxSpeed, watts: power.get(s.index)?.watts ?? null, poe: power.get(s.index)?.poe ?? 'none', vlan: forwarding.vlans.get(s.index) ?? '',
        macs: behind(s.index), neighbour: onlyNeighbour(heardOn.get(s.index) ?? [])?.neighbour ?? null, errors: s.errors,
      })),
    },
  };
}

function troubleReading(device: Device, called: string, some: boolean): string[] {
  const missing = some ? 'some of what it knows about its ports is missing' : 'Farend could not read its ports';
  if (device.lost) return [`${called} answered at first and then stopped, so ${missing}.`];
  if (device.tooMuch) return [`${called} sent far more than a switch has to say, so ${missing}.`];
  return device.done ? [`${called} was slow to answer, so ${missing}.`] : [];
}

/** What a group of ports has heard came in through one of them and nobody says which, so each of them gets all of it. */
function macsOn({ learned }: Forwarding, groups: Map<number, number>, own: ReadonlySet<string>): (index: number) => string[] {
  const lists = new Map<number, string[]>(); // so that a long one is gone through once, however many ports share it
  const list = (index: number): string[] => {
    let macs = lists.get(index);
    if (!macs) lists.set(index, macs = [...learned.get(index) ?? []].filter((m) => !own.has(m)).slice(0, MOST_ON_PORT));
    return macs;
  };
  return (index) => {
    const [mine, group] = [list(index), groups.get(index)];
    const shared = group === undefined ? [] : list(group);
    return mine.length && shared.length ? [...new Set([...mine, ...shared])].slice(0, MOST_ON_PORT) : mine.length ? mine : shared;
  };
}

/** Who has which address, as a router remembers it. The only way to learn the hardware addresses of a network behind a router. */
async function readArp(device: Device): Promise<{ ip: string; mac: string }[]> {
  const old = [...await walk(device, ARP.old)].map(([row, v]) => ({ ip: row.split('.').slice(-4).join('.'), mac: asMac(v) }));
  const found = old.length ? old : [...await walk(device, ARP.new)].map(([row, v]) => {
    const [, type, size, ...rest] = row.split('.').map(Number); // interface.type.length.address
    return { ip: type === 1 || type === 2 ? ipOfBytes(Uint8Array.from(rest.slice(0, size))) : '', mac: asMac(v) };
  });
  return found.filter((x) => x.ip !== '' && x.mac !== '');
}
