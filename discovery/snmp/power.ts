// Which ports are powering something over the cable, and how many watts.
import type { Poe } from '../../shared/schema.ts';
import { CISCO_POE_PART, makerPart, PART_TO_INTERFACE, POE, USUAL_WATTS, WATTS, type WattsTable } from './oids.ts';
import type { Device } from './session.ts';
import { asNumber } from './values.ts';
import { type Column, walk } from './walk.ts';

export type Power = {
  /** Null when the switch says it is powering something but not how much. */
  watts: number | null;
  poe: Poe;
};
type Place = { index: number; on: string; number: number | null };

const DELIVERING = 3;
const MOST_WATTS = 200; // no port gives more, so anything above is a different unit or nonsense

function tablesFor(objectId: string): WattsTable[] {
  const mine = makerPart(objectId).split('.');
  for (let n = mine.length; n > 0; n--) { const t = WATTS[mine.slice(0, n).join('.')]; if (t) return t; }
  return USUAL_WATTS;
}

/** Turns 'group.port' rows into interface numbers. Some makers use the interface number itself, the rest count ports on each unit. */
function placer(rows: string[], sockets: Place[], parts: Map<string, number>, byInterface: boolean): (row: string) => number | null {
  const known = new Set(sockets.map((s) => s.index));
  const ports = rows.map((r) => Number(r.split('.').pop()));
  const sameNumbers = byInterface || (new Set(ports).size === ports.length && ports.every((p) => known.has(p)));
  const units = new Set(sockets.map((s) => s.on.split('/')[0]));
  return (row) => {
    const [port, group] = row.split('.').map(Number).reverse();
    if (parts.has(row)) return parts.get(row)!;
    if (sameNumbers) return known.has(port) ? port : null;
    // The main slot comes before any add-on card, so the first match is the right one.
    return sockets.find((s) => s.number === port && (units.size === 1 || s.on.split('/')[0] === String(group)))?.index ?? null;
  };
}

const inWatts = (rows: Column, per: number): Map<string, number> => new Map([...rows].flatMap(([row, v]) => {
  const n = asNumber(v);
  return n === null || n < 0 || n / per > MOST_WATTS ? [] : [[row, Math.round((n / per) * 10) / 10] as const];
}));

/** Cisco numbers its PoE rows by module, so go through the parts list. */
async function ciscoParts(device: Device): Promise<Map<string, number>> {
  const partOf = await walk(device, CISCO_POE_PART, 4096);
  if (!partOf.size) return new Map();
  const interfaceOf = new Map([...await walk(device, PART_TO_INTERFACE, 8192)].map(([row, v]) => [row.split('.')[0], Number(String(v).split('.').pop())]));
  return new Map([...partOf].flatMap(([row, part]) => { const i = interfaceOf.get(String(part)); return i ? [[row, i] as const] : []; }));
}

export async function readPower(device: Device, objectId: string, sockets: Place[]): Promise<Map<number, Power>> {
  const states = await walk(device, POE.state, 4096);
  // MikroTik and TP-Link have a table of their own and leave the standard one out.
  const tables = tablesFor(objectId).filter((t) => states.size || t.rows !== 'group.port');
  let [watts, limits, byInterface] = [new Map<string, number>(), new Map<string, number>(), false];
  for (const t of tables) {
    watts = inWatts(await walk(device, t.watts, 4096), t.perWatt);
    if (!watts.size) continue;
    byInterface = t.rows === 'interface';
    if (t.limit) limits = inWatts(await walk(device, t.limit, 4096), t.perWatt);
    break;
  }
  const rows = states.size ? [...states.keys()] : [...watts.keys()];
  if (!rows.length) return new Map();
  const classes = states.size ? await walk(device, POE.class, 4096) : new Map();
  const place = placer(rows, sockets, makerPart(objectId).startsWith('9.') ? await ciscoParts(device) : new Map(), byInterface);

  const out = new Map<number, Power>();
  for (const row of rows) {
    const index = place(row);
    if (index === null) continue;
    const given = watts.get(row) ?? watts.get(row.split('.').pop()!);
    const on = states.size ? asNumber(states.get(row)) === DELIVERING : (given ?? 0) > 0;
    // Class 4 (which is written as 5) asks for more than ordinary PoE can give, so the port must be PoE+.
    const most = Math.max(limits.get(row) ?? 0, given ?? 0, on && asNumber(classes.get(row)) === 5 ? 25 : 0);
    out.set(index, { watts: on ? given ?? null : 0, poe: most > 34 ? 'bt' : most > 16 ? 'at' : 'af' });
  }
  // Every port on a switch has the same power hardware, give or take a few special ones, so one PoE+ port speaks for its neighbours.
  const usual = [...out.values()].some((p) => p.poe === 'at') ? 'at' : 'af';
  for (const p of out.values()) if (p.poe === 'af') p.poe = usual;
  return out;
}
