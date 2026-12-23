// Turns a spreadsheet of connections into the changes it would make, without making them.
import { portsOf, type PortInfo } from '../faceplate.ts';
import { usualCable, usualColour, whyNotJoin } from '../joins.ts';
import { describeEnd, endKey, isPanel, lookup, otherEnd, whereIs, type PortRef, type Side } from '../lookup.ts';
import { makeCable, tidyMac } from '../make.ts';
import type { Cable, CableEnd, DeviceKind, Op, PortKind, Site } from '../schema.ts';
import { count, isPowerPort, listOf } from '../words.ts';
import { readCable } from './cells.ts';
import { findPort, gather, isData, type Gear } from './gear.ts';
import { EMPTY_WORDS, PANEL_SIDE, readIp, readSheet, type EndOf, type Row } from './sheet.ts';
import { key, vlanEnd } from './write.ts';

export type CsvPlan = {
  ops: Op[];
  /** What will happen, in words: '12 cables and 3 new devices'. */
  summary: string;
  /** Rows that can't be used, with the spreadsheet row number and the reason. */
  problems: { row: number; message: string }[];
};

/** The most one change to a site can carry (see Ops in schema.ts). */
const MOST = 5000;
const PLACE_WORDS = /\b(wall|floor|desk) ?(jack|plate|socket|outlet|point|box)\b|^(jack|socket|outlet)\b/i;
/** Things at the end of a building's fixed wiring, so they arrive at the back of a patch panel. */
const OUT_THERE = new Set<DeviceKind>(['access-point', 'camera', 'phone', 'printer', 'computer', 'laptop', 'tv', 'speaker', 'till', 'controller', 'sensor', 'door', 'iot', 'other']);

/** One end of a row: every jack it could mean, best first. There are several when the port, or the side of a panel, was left out. */
type End = { jacks: CableEnd[]; gear: Gear | null; said: boolean };
const jackOf = (e: CableEnd): string => (e.type === 'port' ? endKey(e.deviceId, e.portId, e.side) : '');
const sameEnd = (a: CableEnd, b: CableEnd): boolean => (a.type === 'port' || b.type === 'port' ? jackOf(a) === jackOf(b) : a.type === b.type && key(a.text) === key(b.text));
/** A sheet often gives only the room a cable goes to, which means whatever is on record in that room. */
function isInRoom(site: Site, e: CableEnd, said: CableEnd): boolean {
  if (e.type !== 'port' || said.type !== 'place') return false;
  const l = lookup(site);
  const d = l.device.get(e.deviceId);
  if (!d) return false;
  const around = d.place.type === 'rack' ? l.room.get(l.rack.get(d.place.rackId)?.roomId ?? '')?.name ?? '' : '';
  const rooms = [whereIs(site, d).split(',')[0], around].map(key).filter(Boolean);
  return said.text.split(',').some((part) => rooms.includes(key(part)));
}
const portAt = (x: End, e: CableEnd): PortInfo | undefined => (e.type === 'port' && x.gear ? portsOf(x.gear.t).get(e.portId) : undefined);
function nameOf(x: End): string {
  const p = portAt(x, x.jacks[0]);
  return x.gear && p ? `${x.gear.device.name} port ${x.gear.device.ports[p.id]?.label || p.label}` : 'That';
}

function readEnd(r: Row, end: EndOf, power: boolean, gearFor: ReturnType<typeof gather>): End | string {
  const [name, port, place] = [r.cell(`${end}.device`), r.cell(`${end}.port`), r.cell(`${end}.place`)];
  const words = (type: 'place' | 'internet', said: string): End => ({ jacks: [{ type, text: said.slice(0, 120).trim() }], gear: null, said: true });
  if (!name) return place ? words('place', place) : 'This row does not say which device it starts from.';
  if (!port && /^(the )?internet$/i.test(name)) return words('internet', place || 'Internet');
  const g = gearFor(name, place);
  if (typeof g === 'string') return g;
  if (g.fresh && !port && PLACE_WORDS.test(name)) return words('place', name);
  const panel = isPanel(g.device);
  const [, bare, side] = (panel && PANEL_SIDE.exec(port)) || ['', port, ''];
  const all = [...portsOf(g.t).values()];
  let ports: PortInfo[];
  if (bare) {
    const found = findPort(g, bare);
    if (!found) return `${g.device.name} does not have a port called ${bare}.`;
    ports = [found];
  } else {
    if (!power && (panel || (g.device.kind === 'switch' && all.filter(isData).length > 1))) return `Say which port on ${g.device.name} this plugs into.`;
    // Network ports first, then the internet side, then power in case the other end turns out to be an outlet.
    const rank = (p: PortInfo): number => (isPowerPort(p.kind) ? 2 : p.group.role === 'wan' ? 1 : 0);
    ports = all.filter((p) => isPowerPort(p.kind) || (!power && isData(p))).sort((a, b) => rank(a) - rank(b));
    if (!ports.length) return `${g.device.name} is drawn without anywhere to plug in ${power ? 'power' : 'a network cable'}.`;
  }
  const sides: Side[] = !panel || /front/i.test(side) ? ['front'] : side ? ['back'] : ['front', 'back'];
  return { jacks: ports.flatMap((p) => sides.map((x): CableEnd => ({ type: 'port', deviceId: g.device.id, portId: p.id, side: x }))), gear: g, said: !!bare };
}

/** Reads a spreadsheet of connections and works out the changes, without making them. */
export function planCsv(site: Site, text: string): CsvPlan {
  const sheet = readSheet(text);
  const problems: CsvPlan['problems'] = [];
  if (typeof sheet === 'string' || (!sheet.rows.length && !sheet.open)) {
    return { ops: [], summary: 'Nothing to add', problems: [{ row: 1, message: typeof sheet === 'string' ? sheet : 'There are no rows under the headings.' }] };
  }
  const gearFor = gather(site, sheet);
  /** What is in each jack: a cable on record (row 0) or one from an earlier row. */
  const taken = new Map<string, { cable: Cable; row: number }>();
  const plug = (cable: Cable, row: number): void => { for (const e of [cable.a, cable.b]) if (e.type === 'port') taken.set(jackOf(e), { cable, row }); };
  for (const c of site.cables) plug(c, 0);
  const kinds = new Map(site.devices.map((d) => [d.id, d.kind]));
  /** Whether something out in the building is already wired to this jack. */
  const leadsOut = (e: CableEnd): boolean => {
    const cable = taken.get(jackOf(e))?.cable;
    const far = cable && otherEnd(cable, e as PortRef);
    return !!far && (far.type !== 'port' || OUT_THERE.has(kinds.get(far.deviceId) ?? 'other'));
  };

  const ops: Op[] = [];
  const fresh = new Set<Gear>();
  const addresses = new Map<Gear, { ip?: string; mac?: string }>();
  let already = 0;

  const whoHas = (x: End): string => {
    const users = x.jacks.flatMap((e) => taken.get(jackOf(e)) ?? []);
    const rows = [...new Set(users.map((u) => u.row))].filter(Boolean).sort((a, b) => a - b);
    if (rows.length) return `${nameOf(x)} is already used by ${rows.length > 1 ? 'rows' : 'row'} ${listOf(rows.map(String))}.`;
    return `${nameOf(x)} already has a cable in it, going to ${describeEnd(site, otherEnd(users[0].cable, x.jacks[0] as PortRef))}.`;
  };

  /** The parts of a row that belong to the devices: the VLAN on the port, and the addresses. */
  const readExtras = (r: Row, a: End, b: End, cable: Cable): void => {
    const { end } = vlanEnd({ kind: a.gear?.device.kind ?? null, end: a }, { kind: b.gear?.device.kind ?? null, end: b });
    const jack = [cable.a, cable.b].find((e) => e.type === 'port' && end.jacks.some((y) => sameEnd(e, y)));
    const vlan = r.cell('vlan').slice(0, 60).trim();
    if (vlan && jack?.type === 'port' && end.gear?.device.ports[jack.portId]?.vlan !== vlan) ops.push({ op: 'port.update', deviceId: jack.deviceId, portId: jack.portId, patch: { vlan } });
    for (const [side, g] of [['from', a.gear], ['to', b.gear]] as const) for (const what of ['ip', 'mac'] as const) {
      const typed = r.cell(`${side}.${what}`);
      if (!typed || !g) continue;
      const word = what === 'ip' ? 'an IP address' : 'a hardware address (MAC)';
      const value = what === 'ip' ? readIp(typed) : tidyMac(typed);
      const now = addresses.get(g)?.[what] || g.device[what];
      if (!value) problems.push({ row: r.n, message: `${typed} is not ${word}, so it was left out. The cable is still added.` });
      else if (now && now !== value) problems.push({ row: r.n, message: `${g.device.name} already has ${word}, ${now}, so ${value} was left out. The cable is still added.` });
      else if (!now) addresses.set(g, { ...addresses.get(g), [what]: value });
    }
  };

  /** Adds what one row says to the plan, or says why it can't. */
  const useRow = (r: Row): string | null => {
    const far = r.cell('to.device');
    if (!r.cell('to.port') && (EMPTY_WORDS.test(far) || (!far && !r.cell('to.place')))) {
      return far || !(['label', 'kind', 'color', 'length', 'speed'] as const).some((c) => r.cell(c)) ? null : 'This row does not say what is on the far end.';
    }
    const details = readCable(r);
    const [a, b] = (['from', 'to'] as const).map((end) => readEnd(r, end, details.kind === 'power', gearFor));
    if (typeof a === 'string') return a;
    if (typeof b === 'string') return b;
    const same = 'Both ends of this row are the same port.';
    if (!a.gear && !b.gear) return 'One end has to be a port on a device.';
    if (a.gear === b.gear && sameEnd(a.jacks[0], b.jacks[0])) return same;

    const means = (x: End, e: CableEnd): boolean => x.jacks.some((j) => sameEnd(j, e) || isInRoom(site, e, j));
    const isThis = ({ a: e, b: f }: Cable): boolean => (means(a, e) && means(b, f)) || (means(a, f) && means(b, e));
    const old = [...a.jacks, ...b.jacks].map((e) => taken.get(jackOf(e))).find((u) => u && isThis(u.cable));
    if (old?.row) return null; // the same cable listed again, often from its other end
    if (old) {
      const patch = Object.fromEntries(Object.entries(details).filter(([k, v]) => old.cable[k as keyof Cable] !== v));
      if (Object.keys(patch).length) ops.push({ op: 'cable.update', id: old.cable.id, patch }); else already++;
      readExtras(r, a, b, old.cable);
      return null;
    }

    // Only jacks that the same cable could fit into at both ends.
    const clash = (x: End, e: CableEnd, y: End, f: CableEnd): string | null => { const [p, q] = [portAt(x, e), portAt(y, f)]; return p && q ? whyNotJoin(p.kind, q.kind) : null; };
    const fits = (x: End, y: End): End => ({ ...x, jacks: x.jacks.filter((e) => y.jacks.some((f) => !clash(x, e, y, f))) });
    const [near, away] = [fits(a, b), fits(b, a)];
    if (!near.jacks.length) return `${nameOf(a)} can’t be joined to ${nameOf(b)}. ${clash(a, a.jacks[0], b, b.jacks[0])}`;
    // Fixed wiring lands on the back of a panel and patch leads go in the front.
    for (const [x, y] of [[near, away], [away, near]]) if (isPanel(x.gear?.device) && (!y.gear || isPanel(y.gear.device) || OUT_THERE.has(y.gear.device.kind))) {
      x.jacks.reverse();
      // Two far ends on one port is a slip in the sheet. Only wiring from another panel carries on out of the front.
      if (x.jacks.length === 2 && leadsOut(x.jacks[0])) x.jacks.pop();
    }
    const isFree = (e: CableEnd): boolean => !taken.has(jackOf(e));
    const from = near.jacks.find(isFree);
    if (!from) return whoHas(near);
    const to = away.jacks.find((e) => isFree(e) && !sameEnd(e, from) && !clash(near, from, away, e));
    if (!to) return away.jacks.every(isFree) ? same : whoHas(away);

    const unsaid = [near, away].filter((x) => !x.said && x.jacks.length > 1 && !x.gear?.fresh).map((x) => `The spreadsheet did not say which port on ${x.gear?.device.name}.`);
    const [one, two] = [portAt(near, from)?.kind, portAt(away, to)?.kind];
    const kind = details.kind ?? usualCable((one ?? two) as PortKind, (two ?? one) as PortKind);
    const color = details.color ?? usualColour(kind);
    const cable = makeCable({ a: from, b: to, origin: 'import', ...details, kind, ...(color && { color }), notes: [details.notes, ...unsaid].filter(Boolean).join('\n').slice(0, 4000) });
    plug(cable, r.n);
    ops.push({ op: 'cable.add', cable });
    for (const g of [a.gear, b.gear]) if (g?.fresh) { fresh.add(g); kinds.set(g.device.id, g.device.kind); }
    readExtras(r, a, b, cable);
    return null;
  };

  for (const r of sheet.rows) {
    // Leaves room for this row's own changes and one of each equipment type.
    if (ops.length + fresh.size + addresses.size + 50 > MOST) { problems.push({ row: r.n, message: 'This is as much as one import can carry. Add these first, then import the same file again for the rest.' }); break; }
    const wrong = useRow(r);
    const said = problems.at(-1);
    if (wrong && (said?.row !== r.n || said.message !== wrong)) problems.push({ row: r.n, message: wrong });
  }
  if (sheet.open) problems.push({ row: sheet.open, message: 'A quote mark on this row is never closed, so nothing after it could be read.' });

  const templates = new Map([...fresh].filter((g) => !site.templates[g.t.id]).map((g) => [g.t.id, g.t]));
  const all: Op[] = [
    ...[...templates.values()].map((template): Op => ({ op: 'template.put', template })),
    ...[...fresh].map((g): Op => ({ op: 'device.add', device: { ...g.device, ...addresses.get(g) } })),
    ...[...addresses].filter(([g]) => !g.fresh).map(([g, patch]): Op => ({ op: 'device.update', id: g.device.id, patch })),
    ...ops,
  ];
  return { ops: all, summary: sumUp(all, already), problems };
}

function sumUp(ops: Op[], already: number): string {
  const of = (name: Op['op']): number => ops.filter((o) => o.op === name).length;
  const [cables, devices, changed, touched] = [of('cable.add'), of('device.add'), of('cable.update'), of('device.update') + of('port.update')];
  const parts = [cables && count(cables, 'cable'), devices && count(devices, 'new device'), changed && `${cables || devices ? 'changes' : 'Changes'} to ${count(changed, 'cable')}`].filter((x): x is string => !!x);
  if (parts.length) return listOf(parts);
  if (touched) return `Details for ${count(touched, 'device or port', 'devices and ports')}`;
  return already ? `Nothing new. ${already === 1 ? 'That cable is' : `All ${count(already, 'cable')} are`} already in the record` : 'Nothing to add';
}
