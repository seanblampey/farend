// Everything the import window shows about a spreadsheet before anything is saved.
import { planCsv, sheetLayout, type About, type Column, type CsvPlan, type Difference, type Grid, type NewRack, type PlanOptions } from '../../../../../shared/csv.ts';
import { modelWords } from '../../../../../shared/live/names.ts';
import { describeEnd, lookup, portName, templateOf, whereIs } from '../../../../../shared/lookup.ts';
import { applyOps } from '../../../../../shared/ops.ts';
import type { Cable, CableEnd, CablePatch, Device, DeviceKind, Op, Site } from '../../../../../shared/schema.ts';
import { CABLE_KINDS, DEVICE_KINDS, STATUS_WORDS, capital, colourWord, count, listOf, midSentence, speedText, wattsText } from '../../../../../shared/words.ts';
import { factWords, rowWords } from './columns.ts';

export type EndWords = { type: CableEnd['type']; name: string; port: string; /** The back of a patch panel. */ back: boolean };
export type Reading = {
  about: About;
  ops: Op[];
  /** What planCsv() makes of it in a few words, for when there is nothing to add. */
  summary: string;
  stuck: CsvPlan['stuck'];
  problems: { row: number; message: string; /** What the row says, to recognise it by. */ words: string }[];
  /** The row the headings are on, or 0 when there are none. */
  top: number;
  /** Every column with something in it, from left to right, and what it was read as. null when it isn't used. */
  columns: { i: number; letter: string; heading: string; as: Column | null; example: string }[];
  /** The first few rows, the way they are in the sheet. */
  first: { n: number; cells: string[] }[];
  leads: { id: string; a: EndWords; b: EndWords; color: string | null; label: string }[];
  devices: { id: string; name: string; kind: DeviceKind; /** '' when the sheet doesn't say. */ where: string }[];
  /** Nothing in the sheet says what the new devices are, so that was guessed from their names. */
  guessed: boolean;
  /** Rooms that aren't in the record yet, by name. */
  rooms: string[];
  /** What is different about things already in the record, apart from what is in `differs`. */
  changes: { name: string; what: string }[];
  /** Racks the sheet names that weren't in the record. */
  racks: NewRack[];
  differs: Difference[];
  /** Which of the two goes in where they differ, unless somebody says otherwise. */
  keep: CsvPlan['keep'];
  remarks: string[];
  /** The first row left for another go, when the sheet holds more than one change can carry. */
  stopsAt: number | null;
};

export type Tally = { cables: number; devices: number; rooms: number; racks: number; /** Already in the record. */ changed: number; vlans: number; addresses: number };
export function tally({ about, ops }: Pick<Reading, 'about' | 'ops'>): Tally {
  const n = (name: Op['op']): number => ops.filter((o) => o.op === name).length;
  // Something that changes places with something else is moved more than once.
  const touched = new Set(ops.flatMap((o) => (o.op === 'device.update' ? [o.id] : []))).size;
  const isCables = about === 'cables';
  return { cables: n('cable.add'), devices: n('device.add'), rooms: n('room.add'), racks: n('rack.add'), changed: isCables ? n('cable.update') : touched, vlans: n('port.update'), addresses: isCables ? touched : 0 };
}

const words = (...parts: (string | 0)[]): string => { const all = parts.filter((x): x is string => !!x); return listOf(all, all.length); };
const things = (t: Tally): string => words(t.cables && count(t.cables, 'cable'), t.devices && count(t.devices, 'device'));
const around = (t: Tally): string => words(t.rooms && count(t.rooms, 'room'), t.racks && count(t.racks, 'rack'));
const details = (t: Tally): string => words(t.vlans && count(t.vlans, 'VLAN'), t.addresses && count(t.addresses, 'address', 'addresses'));

/** What the button will do: 'Bring in 34 cables and 12 devices'. '' when there is nothing to do. */
export function willDo(r: Pick<Reading, 'about' | 'ops'>): string {
  const t = tally(r);
  const one = r.about === 'cables' ? 'cable' : 'device';
  // With cables and devices both coming in it has to say which of the two is updated.
  if (things(t)) return `Bring in ${things(t)}${!t.changed ? '' : t.cables && t.devices ? `, and update ${count(t.changed, one)}` : ` and update ${t.changed.toLocaleString('en-AU')}`}`;
  if (t.changed) return `Update ${count(t.changed, one)}`;
  return details(t) ? `Write down ${details(t)}` : around(t) && `Add ${around(t)}`;
}
/** The same once it is done, for the message and the history. */
export function didDo(r: Pick<Reading, 'about' | 'ops'>): string {
  return willDo(r).replace(/^Bring/, 'Brought').replace(/^Update/, 'Updated').replace(' and update ', ' and updated ').replace(/^Write/, 'Wrote').replace(/^Add/, 'Added');
}

/** The outcome in a sentence, and whatever else changes along with it. Or what is in the way, and what to do about that. */
export function willHappen(r: Pick<Reading, 'about' | 'ops' | 'summary' | 'stuck' | 'problems'>): { main: string; also: string } {
  const one = r.about === 'cables' ? 'cable' : 'device';
  if (r.stuck === 'empty') return { main: 'There is nothing in this sheet', also: '' };
  if (r.stuck === 'columns') return { main: 'Say what the columns are', also: `${r.problems[0]?.message ?? ''} Pick ${r.about === 'cables' ? 'them' : 'it'} in the row of menus below.` };
  if (r.stuck === 'rows') return { main: 'There are no rows under the headings', also: `Put one ${one} on each row below them, then bring it in again.` };
  const t = tally(r);
  const added = words(t.cables && count(t.cables, 'cable'), t.devices && count(t.devices, 'device'), t.rooms && count(t.rooms, 'room'), t.racks && count(t.racks, 'rack'));
  const [main, ...rest] = [
    added && `${added} will be added`,
    t.changed && `${count(t.changed, one)} already in the record will be updated`,
    details(t) && `${details(t)} will be written down`,
  ].filter((x): x is string => !!x);
  if (main) return { main, also: rest.length ? `${words(...rest)}.` : '' };
  const [, already] = /^Nothing new\. (.+)$/.exec(r.summary) ?? [];
  return already ? { main: 'Nothing new', also: `${already}.` } : { main: 'None of these rows can be brought in yet', also: '' };
}

const turn = (now: string, before: string): string => (now && now === before ? `a different ${now}` : before ? `${now || 'nothing'} instead of ${before}` : now);
const sentence = (parts: (string | false | undefined)[]): string => capital(parts.filter(Boolean).join(', '));

/** 'Green instead of blue, 3 m, with notes' */
function cableChange(was: Cable, is: CablePatch, endName: (e: CableEnd) => string): string {
  const end = (['a', 'b'] as const).find((x) => is[x]);
  return sentence([
    end && `goes to ${turn(endName(is[end] as CableEnd), endName(was[end]))}`,
    is.label !== undefined && `label ${turn(is.label, was.label)}`,
    is.kind && turn(CABLE_KINDS[is.kind], was.kind === 'unknown' ? '' : CABLE_KINDS[was.kind]),
    !!is.color && turn(colourWord(is.color).toLowerCase(), colourWord(was.color).toLowerCase()),
    is.meters != null && turn(`${is.meters} m`, was.meters === null ? '' : `${was.meters} m`),
    is.speed != null && turn(speedText(is.speed), speedText(was.speed)),
    is.watts != null && turn(wattsText(is.watts), wattsText(was.watts)),
    is.status && turn(STATUS_WORDS[is.status], STATUS_WORDS[was.status]).toLowerCase(),
    is.flag && `flagged because ${is.flag}`,
    is.notes !== undefined && (was.notes ? 'different notes' : 'with notes'),
  ]);
}

/** What a sheet fills in about a device, or changes without there being a choice in it. `chosen` is what is shown as a difference already. */
function deviceChange(before: Site, after: Site, was: Device, is: Device, chosen: Set<string>): string {
  const told = (fact: string): boolean => chosen.has(`${was.id}:${fact}`);
  const text = (['name', 'ip', 'mac', 'hostname', 'serial', 'asset', 'firmware', 'link'] as const).map((k) => was[k] !== is[k] && !told(k) && `${factWords(k)} ${turn(is[k], was[k])}`);
  const model = (site: Site, d: Device): string => { const t = templateOf(site, d); return modelWords(t.maker, t.model); };
  const [old, now] = [model(before, was), model(after, is)];
  const [from, to] = [whereIs(before, was, true), whereIs(after, is, true)];
  return sentence([
    was.kind !== is.kind && !told('kind') && `${midSentence(DEVICE_KINDS[is.kind].one)}${was.kind === 'other' ? '' : ` instead of ${midSentence(DEVICE_KINDS[was.kind].one)}`}`,
    old !== now && !told('model') && `model ${now}`,
    from !== to && !told('place') && `place ${turn(to, isPlaced(was) ? from : '')}`,
    ...text,
    was.status !== is.status && !told('status') && STATUS_WORDS[is.status].toLowerCase(),
    is.flag && was.flag !== is.flag && !told('flag') && !told('status') && `flagged because ${is.flag}`,
    was.notes !== is.notes && !told('notes') && (was.notes ? 'different notes' : 'with notes'),
  ]);
}

const isPlaced = ({ place }: Device): boolean => place.type === 'rack' || !!(place.roomId || place.spot);

/** Reads a sheet against a site. Nothing is changed. Takes a second or two for thousands of rows, so the page asks a worker to do it. */
export function readSheet(site: Site, input: string | Grid, options: PlanOptions = {}): Reading {
  const plan = planCsv(site, input, options);
  const layout = sheetLayout(input, options);
  // Only the finished site knows the names of devices that aren't in the record yet.
  const after = plan.ops.length ? applyOps(site, plan.ops).site : site;
  const [l, before] = [lookup(after), lookup(site)];
  const end = (e: CableEnd): EndWords => (e.type === 'port'
    ? { type: e.type, name: l.device.get(e.deviceId)?.name ?? '', port: portName(after, e.deviceId, e.portId), back: e.side === 'back' }
    : { type: e.type, name: e.text, port: '', back: false });
  const chosen = new Set(plan.differs.map((d) => d.id));
  const seen = new Set<string>();
  const change = (o: Op): Reading['changes'] => {
    if (o.op === 'cable.update') {
      const was = before.cable.get(o.id);
      return was ? [{ name: was.label ? `Cable ${was.label}` : `${describeEnd(site, was.a)} to ${describeEnd(site, was.b)}`, what: cableChange(was, o.patch, (e) => describeEnd(after, e)) }] : [];
    }
    if (o.op === 'device.update') {
      const [was, is] = [before.device.get(o.id), l.device.get(o.id)];
      if (!was || !is || seen.has(o.id)) return [];
      seen.add(o.id);
      const what = deviceChange(site, after, was, is, chosen);
      return what ? [{ name: was.name, what }] : [];
    }
    if (o.op !== 'port.update') return [];
    const was = before.device.get(o.deviceId)?.ports[o.portId]?.vlan;
    return [{ name: describeEnd(after, { type: 'port', deviceId: o.deviceId, portId: o.portId, side: 'front' }), what: `VLAN ${o.patch.vlan}${was ? ` instead of ${was}` : ''}` }];
  };
  const has = (...columns: Column[]): boolean => layout.headings.some((h) => h.as && columns.includes(h.as));
  return {
    about: plan.about, ops: plan.ops, summary: plan.summary, stuck: plan.stuck, stopsAt: plan.stopsAt, top: layout.top, columns: layout.headings, first: layout.first,
    problems: plan.problems.map((p) => ({ ...p, words: rowWords(layout.row(p.row)) })),
    leads: plan.ops.flatMap((o) => (o.op === 'cable.add' ? [{ id: o.cable.id, a: end(o.cable.a), b: end(o.cable.b), color: o.cable.color, label: o.cable.label }] : [])),
    devices: plan.ops.flatMap((o) => (o.op === 'device.add' ? [{ id: o.device.id, name: o.device.name, kind: o.device.kind, where: isPlaced(o.device) ? whereIs(after, o.device) : '' }] : [])),
    guessed: !has('device.kind', 'device.model'),
    rooms: plan.ops.flatMap((o) => (o.op === 'room.add' ? [o.room.name] : [])),
    changes: plan.ops.flatMap(change),
    racks: plan.racks, differs: plan.differs, keep: plan.keep, remarks: plan.remarks,
  };
}
