// The changes a sheet with one cable on each row would make, without making them.
import { usualCable, usualColour, whyNotJoin } from '../joins.ts';
import type { PortInfo } from '../faceplate.ts';
import { plainIp } from '../live/names.ts';
import { describeEnd, isPanel, otherEnd, type PortRef } from '../lookup.ts';
import { makeCable, tidyMac } from '../make.ts';
import { isOutThere } from '../out-there.ts';
import type { Cable, CableEnd, CableKind, Op, PortKind, Site, Template } from '../schema.ts';
import { listOf } from '../words.ts';
import { readIp } from './addresses.ts';
import { isInRoom, isLoose, jackOf, nameOf, portAt, readEnd, sameEnd, type End } from './cable-ends.ts';
import type { Row } from './cable-rows.ts';
import { readCable } from './cells.ts';
import { gather, portNamed, type Gear } from './gear.ts';
import { isFull, MOST_CABLES, MOST_DEVICES, MOST_OPS, type Problem } from './limits.ts';
import { isMangled } from './mangled.ts';
import { takeSide } from './ports.ts';
import { vlanEnd } from './rules.ts';
import { isAnySupply } from './supplies.ts';

/** One cable, however many rows are about it. */
type Entry = {
  cable: Cable;
  /** As it is on record. null for a new one. */
  was: Cable | null;
  /** The first row about it. */
  row: number;
  ours: boolean;
  /** An end where the sheet didn't say which port, so this one was only picked. */
  picked: 'a' | 'b' | null;
  said: Partial<Cable>;
  /** Which row said each thing. */
  rowOf: Map<string, number>;
  notes: string[];
  labels: string[];
};
const entryFor = (cable: Cable, p: Partial<Entry>): Entry => ({ cable, was: null, row: 0, ours: false, picked: null, said: {}, rowOf: new Map(), notes: [], labels: [], ...p });
type Detail = 'kind' | 'color' | 'meters' | 'speed' | 'watts' | 'status' | 'flag';
const WORDS: Record<Detail, string> = { kind: 'type', color: 'colour', meters: 'length', speed: 'speed', watts: 'power', status: 'status', flag: 'reason for its flag' };
const COLUMN_OF = { kind: 'kind', color: 'color', meters: 'length', speed: 'speed', watts: 'watts', status: 'status', flag: 'flag' } as const;

const remark = (device: string): string => `The spreadsheet did not say which port on ${device}.`;
const joinLines = (...all: string[]): string => all.filter(Boolean).join('\n').slice(0, 4000);
/** The cable with everything its rows say. */
function finish({ cable, was, said, notes, labels, ours }: Entry): Cable {
  const kind = said.kind ?? cable.kind;
  // A cable can have a different label on each end. The one on record stays where it is.
  const [label = cable.label, ...others] = labels.includes(cable.label) ? [cable.label, ...labels.filter((x) => x !== cable.label)] : labels;
  const more = others.map((x) => `Also labelled ${x}.`).filter((x) => !cable.notes.includes(x));
  const old = cable.notes.replace(/\r\n?/g, '\n');
  const isThere = (words: string): boolean => (ours ? old === words : old.includes(words));
  // A new one takes its usual colour from its type. On record, what the sheet says goes in place of other words, but words that are in there already stay as they are.
  const text = !was ? joinLines(...notes, ...more, cable.notes) : notes.every(isThere) ? (more.length ? joinLines(cable.notes, ...more) : cable.notes) : joinLines(...notes, ...more);
  return { ...cable, ...said, kind, color: said.color ?? (was ? cable.color : usualColour(kind) || cable.color), label, notes: text };
}
/** What that changes about one on record. */
function changesTo(e: Entry): Partial<Cable> {
  const done = finish(e);
  return Object.fromEntries((Object.keys(done) as (keyof Cable)[]).filter((k) => done[k] !== e.was?.[k]).map((k) => [k, done[k]]));
}

/** What a row says, without what a spreadsheet does to numbers by itself. */
function asItWas(was: Cable, read: Partial<Cable>): Partial<Cable> {
  const same = Object.fromEntries((['label', 'notes', 'flag'] as const).filter((k) => read[k] && isMangled(was[k], read[k] as string)).map((k) => [k, was[k]]));
  return { ...read, ...same };
}

const usual = (p: PortInfo | undefined, q: PortInfo | undefined): CableKind => usualCable((p ?? q)?.kind as PortKind, (q ?? p)?.kind as PortKind);

export type CableChanges = { ops: Op[]; problems: Problem[]; /** Cables on record that the sheet has nothing new about. */ already: number; stopsAt: number | null };
export function planCables(site: Site, rows: Row[]): CableChanges {
  const problems: Problem[] = [];
  const tell = (row: number, message: string): void => { const last = problems.at(-1); if (last?.row !== row || last.message !== message) problems.push({ row, message }); };
  const gearFor = gather(site, rows);
  /** What is in each jack. */
  const taken = new Map<string, Entry>();
  const plug = (e: Entry): void => { for (const end of [e.cable.a, e.cable.b]) if (end.type === 'port') taken.set(jackOf(end), e); };
  const devices = new Map(site.devices.map((d) => [d.id, d]));
  for (const cable of site.cables) {
    const isPicked = (e: CableEnd): boolean => e.type === 'port' && cable.notes.includes(remark(devices.get(e.deviceId)?.name ?? ''));
    plug(entryFor(cable, { was: cable, picked: !cable.notes.includes(remark('').slice(0, -1)) ? null : isPicked(cable.a) ? 'a' : isPicked(cable.b) ? 'b' : null }));
  }
  /** Whether something out in the building is already wired to this jack. */
  const leadsOut = (e: CableEnd): boolean => {
    const cable = taken.get(jackOf(e))?.cable;
    const far = cable && otherEnd(cable, e as PortRef);
    const device = far?.type === 'port' ? devices.get(far.deviceId) : undefined;
    return !!far && (far.type !== 'port' || !device || isOutThere(device));
  };

  const entries = new Set<Entry>();
  const changing = new Set<Entry>();
  const fresh = new Set<Gear>();
  const newTemplates = new Map<string, Template>();
  const addresses = new Map<Gear, { ip?: string; mac?: string }>();
  /** What the first row about a port says its VLAN is, and the change if that is news. */
  const vlans = new Map<string, { vlan: string; row: number; op: Op | null }>();
  let [added, newVlans, full] = [0, 0, false];

  /** Ports that some row gives by name. Where a row leaves that out, these are the last to be picked. */
  const spokenFor = new Set<string>();
  for (const r of rows) for (const end of ['from', 'to'] as const) {
    const port = r.cell(`${end}.port`);
    const g = port && !r.empty && !isAnySupply(port) ? gearFor(r.cell(`${end}.device`), r.cell(`${end}.place`)) : '';
    const p = typeof g === 'string' ? undefined : portNamed(g, takeSide(port, g.fresh ? null : g).name, r.power);
    if (typeof g !== 'string' && p) spokenFor.add(`${g.device.id}/${p.id}`);
  }
  const isSpokenFor = (e: CableEnd): number => (e.type === 'port' && spokenFor.has(`${e.deviceId}/${e.portId}`) ? 1 : 0);

  const whoHas = (x: End): string => {
    const users = x.jacks.flatMap((e) => taken.get(jackOf(e)) ?? []);
    const from = [...new Set(users.filter((u) => !u.was).map((u) => u.row))].sort((a, b) => a - b);
    const several = !x.said && new Set(x.jacks.map((e) => e.type === 'port' && e.portId)).size > 1;
    const what = several ? `Everything on ${x.gear?.device.name} that this could plug into` : nameOf(x);
    if (several && users.some((u) => u.was)) return `${what} already has a cable in it.`;
    if (from.length) return `${what} is already used by ${from.length > 1 ? 'rows' : 'row'} ${listOf(from.map(String))}.`;
    return `${nameOf(x)} already has a cable in it, going to ${describeEnd(site, otherEnd(users[0].cable, x.jacks[0] as PortRef))}.`;
  };

  /** The parts of a row that belong to the devices: the VLAN on the port, and the addresses. */
  const readExtras = (r: Row, a: End, b: End, cable: Cable): void => {
    const { end } = vlanEnd({ kind: a.gear?.device.kind ?? null, end: a }, { kind: b.gear?.device.kind ?? null, end: b });
    const jack = [cable.a, cable.b].find((e) => e.type === 'port' && end.jacks.some((y) => sameEnd(e, y)));
    const vlan = r.cell('vlan').slice(0, 60).trim();
    if (vlan && jack?.type === 'port') {
      const [at, known] = [jackOf(jack), vlans.get(jackOf(jack))];
      if (known && known.vlan !== vlan) tell(r.n, `Row ${known.row} gives this port another VLAN, so ${vlan} was left out.`);
      if (!known) {
        const now = end.gear?.device.ports[jack.portId]?.vlan ?? '';
        const isNews = now !== vlan && !isMangled(now, vlan);
        if (isNews) newVlans++;
        vlans.set(at, { vlan, row: r.n, op: isNews ? { op: 'port.update', deviceId: jack.deviceId, portId: jack.portId, patch: { vlan } } : null });
      }
    }
    for (const [side, g] of [['from', a.gear], ['to', b.gear]] as const) for (const what of ['ip', 'mac'] as const) {
      const typed = r.cell(`${side}.${what}`);
      if (!typed || !g) continue;
      const word = what === 'ip' ? 'an IP address' : 'a hardware address (MAC)';
      const value = what === 'ip' ? readIp(typed) : tidyMac(typed);
      const now = addresses.get(g)?.[what] || g.device[what];
      if (!value) tell(r.n, `${typed} is not ${word}, so it was left out. The cable is still added.`);
      else if (now && now !== value && (what === 'mac' || plainIp(now) !== plainIp(value))) tell(r.n, `${g.device.name} already has ${word}, ${now}, so ${value} was left out. The cable is still added.`);
      else if (!now) addresses.set(g, { ...addresses.get(g), [what]: value });
    }
  };

  /** Takes in what one more row says about a cable. The first row wins, and whatever it left blank is filled in. */
  const learn = (e: Entry, r: Row, read: Partial<Cable>): void => {
    const { notes, label, ...details } = e.was ? asItWas(e.was, read) : read;
    e.row ||= r.n;
    e.ours = r.ours;
    if (notes && !e.notes.includes(notes)) e.notes.push(notes);
    if (label && !e.labels.includes(label)) e.labels.push(label);
    for (const [k, value] of Object.entries(details) as [Detail, never][]) {
      if (e.said[k] === undefined) { e.said[k] = value; e.rowOf.set(k, r.n); } else if (e.said[k] !== value) tell(r.n, `Row ${e.rowOf.get(k)} gives this cable another ${WORDS[k]}, so ${r.cell(COLUMN_OF[k])} was left out.`);
    }
    entries.add(e);
    if (!e.was || Object.keys(changesTo(e)).length) changing.add(e); else changing.delete(e);
  };

  /** Adds what one row says to the plan, or says why it can't. */
  const useRow = (r: Row): string | null => {
    if (r.empty) return null;
    if (!r.cell('to.port') && !r.cell('to.device') && !r.cell('to.place')) return (['label', 'kind', 'color', 'length', 'speed'] as const).some((c) => r.cell(c)) ? 'This row does not say what is on the far end.' : null;
    const details = readCable(r);
    const [a, b] = (['from', 'to'] as const).map((end) => readEnd(r, end, gearFor));
    if (typeof a === 'string') return a;
    if (typeof b === 'string') return b;
    const same = 'Both ends of this row are the same port.';
    if (!a.gear && !b.gear) return 'One end has to be a port on a device.';
    if (a.gear === b.gear && sameEnd(a.jacks[0], b.jacks[0])) return same;
    const done = (e: Entry): null => { learn(e, r, details); readExtras(r, a, b, e.cable); return null; };

    // Only jacks that the same cable could fit into at both ends.
    const clash = (x: End, e: CableEnd, y: End, f: CableEnd): string | null => { const [p, q] = [portAt(x, e), portAt(y, f)]; return p && q ? whyNotJoin(p.kind, q.kind) : null; };
    const fits = (x: End, y: End): End => ({ ...x, jacks: x.jacks.filter((e) => y.jacks.some((f) => !clash(x, e, y, f))) });
    const [near, away] = [fits(a, b), fits(b, a)];
    // Fixed wiring lands on the back of a panel and patch leads go in the front.
    for (const [x, y] of [[near, away], [away, near]]) if (isPanel(x.gear?.device) && (!y.gear || isPanel(y.gear.device) || isOutThere(y.gear.device))) x.jacks.reverse();

    for (const x of [near, away]) if (!x.said) x.jacks.sort((e, f) => isSpokenFor(e) - isSpokenFor(f));

    const means = (x: End, e: CableEnd): boolean => x.jacks.some((j) => sameEnd(j, e) || isInRoom(site, e, j));
    const isThis = ({ a: e, b: f }: Cable): boolean => (means(a, e) && means(b, f)) || (means(a, f) && means(b, e));
    const old = [...a.jacks, ...b.jacks].map((e) => taken.get(jackOf(e))).find((u) => u && isThis(u.cable));
    if (old) return done(old);
    for (const [x, y] of [[near, away], [away, near]]) {
      const known = x.said && x.jacks.length ? taken.get(jackOf(x.jacks[0])) : undefined;
      if (!known) continue;
      // One of the two knows where a cable goes and the other doesn't, so they are about the same one.
      if (y.jacks.some(isLoose)) return done(known);
      const side = sameEnd(known.cable.a, x.jacks[0]) ? 'b' : 'a';
      const far = known.cable[side];
      if (!isLoose(far) && !(known.picked === side && far.type === 'port' && y.said && y.gear?.device.id === far.deviceId)) continue;
      const end = y.jacks.find((e) => !taken.has(jackOf(e)) && !clash(x, x.jacks[0], y, e));
      if (!end) return whoHas(y);
      if (!useGear(y.gear)) return isFull('devices', MOST_DEVICES);
      if (far.type === 'port') taken.delete(jackOf(far));
      if (end.type === 'port') taken.set(jackOf(end), known);
      const { cable, picked, was } = known;
      const notes = picked === side && y.gear ? cable.notes.replace(remark(y.gear.device.name), '').replace(/\n{2,}/g, '\n').trim() : cable.notes;
      known.cable = { ...cable, [side]: end, notes, ...(!was && { kind: usual(portAt(x, x.jacks[0]), portAt(y, end)) }) };
      known.picked = picked === side ? null : picked;
      return done(known);
    }

    if (!near.jacks.length) return `${nameOf(a)} can’t be joined to ${nameOf(b)}. ${clash(a, a.jacks[0], b, b.jacks[0])}`;
    // Two far ends on one port is a slip in the sheet. Only wiring from another panel carries on out of the front.
    for (const [x, y] of [[near, away], [away, near]]) if (isPanel(x.gear?.device) && (!y.gear || isPanel(y.gear.device) || isOutThere(y.gear.device)) && x.jacks.length === 2 && leadsOut(x.jacks[0])) x.jacks.pop();
    const isFree = (e: CableEnd): boolean => !taken.has(jackOf(e));
    const from = near.jacks.find(isFree);
    if (!from) return whoHas(near);
    const to = away.jacks.find((e) => isFree(e) && !sameEnd(e, from) && !clash(near, from, away, e));
    if (!to) return away.jacks.every(isFree) ? same : whoHas(away);

    if (added + site.cables.length >= MOST_CABLES) { full = true; return isFull('cables', MOST_CABLES); }
    if (!useGear(a.gear, b.gear)) return isFull('devices', MOST_DEVICES);
    const unsaid = [near, away].filter((x) => !x.said && x.jacks.length > 1);
    const remarks = unsaid.flatMap((x) => (x.gear && !x.gear.fresh ? [remark(x.gear.device.name)] : []));
    const entry = entryFor(
      makeCable({ a: from, b: to, origin: 'import', kind: usual(portAt(near, from), portAt(away, to)), notes: remarks.join('\n') }),
      { row: r.n, picked: unsaid.includes(near) ? 'a' : unsaid.includes(away) ? 'b' : null },
    );
    added++;
    plug(entry);
    return done(entry);
  };
  /** Takes in new gear that a cable goes to. False when there is no room for it. */
  const useGear = (...all: (Gear | null)[]): boolean => {
    const more = [...new Set(all)].filter((g): g is Gear => !!g?.fresh && !fresh.has(g));
    if (more.length && site.devices.length + fresh.size + more.length > MOST_DEVICES) { full = true; return false; }
    for (const g of more) { fresh.add(g); devices.set(g.device.id, g.device); if (!site.templates[g.t.id]) newTemplates.set(g.t.id, g.t); }
    return true;
  };

  let stopsAt: number | null = null;
  for (const r of rows) {
    // Leaves room for whatever this one row can add.
    if (changing.size + newVlans + fresh.size + newTemplates.size + addresses.size + 10 > MOST_OPS) { stopsAt = r.n; break; }
    const wrong = useRow(r);
    if (wrong) tell(r.n, wrong);
    if (full) break;
  }

  const all = [...entries].sort((a, b) => a.row - b.row);
  const ops: Op[] = [
    ...[...newTemplates.values()].map((template): Op => ({ op: 'template.put', template })),
    ...[...fresh].map((g): Op => ({ op: 'device.add', device: { ...g.device, ...addresses.get(g) } })),
    ...[...addresses].filter(([g]) => !g.fresh).map(([g, patch]): Op => ({ op: 'device.update', id: g.device.id, patch })),
    ...all.filter((e) => !e.was).map((e): Op => ({ op: 'cable.add', cable: finish(e) })),
    ...all.filter((e) => e.was && changing.has(e)).map((e): Op => ({ op: 'cable.update', id: e.cable.id, patch: changesTo(e) })),
    ...[...vlans.values()].flatMap((v) => v.op ?? []),
  ];
  return { ops, problems, already: all.filter((e) => !changing.has(e)).length, stopsAt };
}
