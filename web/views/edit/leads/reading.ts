// Everything the import window shows about a spreadsheet before anything is saved.
import { planCsv, sheetLayout, type Column } from '../../../../shared/csv.ts';
import { lookup, portName, whereIs } from '../../../../shared/lookup.ts';
import { applyOps } from '../../../../shared/ops.ts';
import type { Cable, CableEnd, CablePatch, Device, DeviceKind, Op, Site } from '../../../../shared/schema.ts';
import { CABLE_KINDS, STATUS_WORDS, count, jacketName, listOf, speedText, wattsText } from '../../../../shared/words.ts';
import { endWords } from '../../lists/ends.ts';
import { rowWords } from './columns.ts';

export type EndWords = { type: CableEnd['type']; name: string; port: string; /** The back of a patch panel. */ back: boolean };
export type Reading = {
  ops: Op[];
  /** What planCsv() makes of it in a few words, for when there is nothing to add. */
  summary: string;
  problems: { row: number; message: string; /** What the row says, to recognise it by. */ words: string }[];
  /** Every heading from left to right and what it was read as. null when it isn't used. */
  headings: { heading: string; as: Column | null }[];
  leads: { id: string; a: EndWords; b: EndWords; color: string; label: string }[];
  devices: { id: string; name: string; kind: DeviceKind; /** '' when the sheet doesn't say. */ where: string }[];
  /** What is different about things already in the record: cables that change, and addresses and VLANs that get filled in. */
  changes: { name: string; what: string }[];
  /** The first row left for another go, when the sheet holds more than one change can carry. */
  stopsAt: number | null;
};

export type Tally = { cables: number; devices: number; changed: number; vlans: number; addresses: number };
export function tally(ops: Op[]): Tally {
  const n = (name: Op['op']): number => ops.filter((o) => o.op === name).length;
  return { cables: n('cable.add'), devices: n('device.add'), changed: n('cable.update'), vlans: n('port.update'), addresses: n('device.update') };
}

const words = (...parts: (string | 0)[]): string => listOf(parts.filter((x): x is string => !!x));
const added = (t: Tally): string => words(t.cables && count(t.cables, 'cable'), t.devices && count(t.devices, 'device'));
const details = (t: Tally): string => words(t.vlans && count(t.vlans, 'VLAN'), t.addresses && count(t.addresses, 'address', 'addresses'));

/** What the button will do: 'Bring in 34 cables and 12 devices'. '' when there is nothing to do. */
export function willDo(t: Tally): string {
  if (added(t)) return `Bring in ${added(t)}`;
  if (t.changed) return `Update ${count(t.changed, 'cable')}`;
  return details(t) && `Write down ${details(t)}`;
}
/** The same once it is done, for the message and the history. */
export function didDo(t: Tally): string {
  return willDo(t).replace(/^Bring/, 'Brought').replace(/^Update/, 'Updated').replace(/^Write/, 'Wrote');
}

/** The outcome in a sentence, and whatever else changes along with it. */
export function willHappen(r: Pick<Reading, 'ops' | 'summary'>): { main: string; also: string } {
  const t = tally(r.ops);
  const [main, ...rest] = [
    added(t) && `${added(t)} will be added`,
    t.changed && `${count(t.changed, 'cable')} already in the record will be updated`,
    details(t) && `${details(t)} will be written down`,
  ].filter((x): x is string => !!x);
  if (main) return { main, also: rest.length ? `${words(...rest)}.` : '' };
  const [, already] = /^Nothing new\. (.+)$/.exec(r.summary) ?? [];
  return already ? { main: 'Nothing new', also: `${already}.` } : { main: 'None of these rows can be brought in yet', also: '' };
}

/** Why a sheet can't be used at all, and what to do about it. null when its rows can be read. */
export function whyUnusable(r: Reading): string | null {
  const wrong = r.problems.find((p) => p.row === 1); // the headings are never below this, so no cable can be on it
  if (!wrong || r.ops.length) return null;
  const has = (...columns: Column[]): boolean => r.headings.some((h) => h.as && columns.includes(h.as));
  if (has('from.device') && !has('to.device', 'via.device', 'from.port', 'to.port', 'via.port')) return 'This looks like a list of devices. Farend brings in cables, one on each row, and adds the devices they mention. Add a To device and a To port column, then bring it in again.';
  return r.headings.some((h) => h.as) && r.headings.length > 1 && /headings/.test(wrong.message) ? `${wrong.message} Put one cable on each row below them, then bring it in again.` : wrong.message;
}

/** 'Green instead of blue, 3 m, with notes' */
function changeWords(was: Cable, is: CablePatch): string {
  const turn = (now: string, before: string): string => (before ? `${now || 'nothing'} instead of ${before}` : now);
  const all = [
    is.label !== undefined && `label ${turn(is.label, was.label)}`,
    is.kind && turn(CABLE_KINDS[is.kind], CABLE_KINDS[was.kind]),
    is.color && turn(jacketName(is.color).toLowerCase(), jacketName(was.color).toLowerCase()),
    is.meters != null && turn(`${is.meters} m`, was.meters === null ? '' : `${was.meters} m`),
    is.speed != null && turn(speedText(is.speed), speedText(was.speed)),
    is.watts != null && turn(wattsText(is.watts), wattsText(was.watts)),
    is.status && turn(STATUS_WORDS[is.status], STATUS_WORDS[was.status]).toLowerCase(),
    is.flag && `flagged because ${is.flag}`,
    is.notes !== undefined && (was.notes ? 'different notes' : 'with notes'),
  ].filter((x): x is string => !!x).join(', ');
  return all.charAt(0).toUpperCase() + all.slice(1);
}

const isPlaced = ({ place }: Device): boolean => place.type === 'rack' || !!(place.roomId || place.spot);

/** Reads a sheet against a site. Nothing is changed. Takes a second or two for thousands of rows, so the page asks a worker to do it. */
export function readSheet(site: Site, text: string): Reading {
  const plan = planCsv(site, text);
  const layout = sheetLayout(text);
  // Only the finished site knows the names of devices that aren't in the record yet.
  const after = plan.ops.length ? applyOps(site, plan.ops).site : site;
  const [l, before] = [lookup(after), lookup(site)];
  const end = (e: CableEnd): EndWords => (e.type === 'port'
    ? { type: e.type, name: l.device.get(e.deviceId)?.name ?? '', port: portName(after, e.deviceId, e.portId), back: e.side === 'back' }
    : { type: e.type, name: e.text, port: '', back: false });
  const change = (o: Op): Reading['changes'] => {
    if (o.op === 'cable.update') {
      const was = before.cable.get(o.id);
      return was ? [{ name: was.label ? `Cable ${was.label}` : `${endWords(site, was.a)} to ${endWords(site, was.b)}`, what: changeWords(was, o.patch) }] : [];
    }
    if (o.op === 'device.update') return [{ name: l.device.get(o.id)?.name ?? '', what: words(o.patch.ip ? `IP address ${o.patch.ip}` : '', o.patch.mac ? `MAC ${o.patch.mac}` : '') }];
    if (o.op !== 'port.update') return [];
    const was = before.device.get(o.deviceId)?.ports[o.portId]?.vlan;
    return [{ name: endWords(after, { type: 'port', deviceId: o.deviceId, portId: o.portId, side: 'front' }), what: `VLAN ${o.patch.vlan}${was ? ` instead of ${was}` : ''}` }];
  };
  const full = plan.problems.find((p) => /import the same file again/.test(p.message));
  return {
    ops: plan.ops, summary: plan.summary, headings: layout.headings, stopsAt: full?.row ?? null,
    problems: plan.problems.filter((p) => p !== full).map((p) => ({ ...p, words: rowWords(layout.row(p.row)) })),
    leads: plan.ops.flatMap((o) => (o.op === 'cable.add' ? [{ id: o.cable.id, a: end(o.cable.a), b: end(o.cable.b), color: o.cable.color, label: o.cable.label }] : [])),
    devices: plan.ops.flatMap((o) => (o.op === 'device.add' ? [{ id: o.device.id, name: o.device.name, kind: o.device.kind, where: isPlaced(o.device) ? whereIs(after, o.device) : '' }] : [])),
    changes: plan.ops.flatMap(change),
  };
}
