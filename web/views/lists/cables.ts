// What the cables page knows about each cable: both ends in words, how fast it is going, and whether its trail stops halfway.
import { portLight, type Light } from '../../../shared/light.ts';
import { portLive } from '../../../shared/live.ts';
import { describeEnd, endKey, isPanel, lookup } from '../../../shared/lookup.ts';
import type { Cable, CableKind, Op, Site, SiteLive } from '../../../shared/schema.ts';
import { searchSite } from '../../../shared/search.ts';
import { wholeRun, type Run } from '../../../shared/trace.ts';
import { CABLE_KINDS, JACKETS, count, jacketName, jacketOf, speedText } from '../../../shared/words.ts';
import type { Bulk } from './devices.ts';
import { byWords, sift, tally } from './lists.ts';
import { isWanted, todoOptions, type Want } from './todo.ts';

/** What the network says about a cable: '1 Gb', and all of it in words for a screen reader. */
export type Now = { light: Light; short: string; words: string; mbps: number | null };
/** Why there is something to do about a cable, and that reason in a few words. */
export type CableTodo = { why: 'flagged' | 'dead' | 'slow' | 'stops' | 'confirm' | 'bare'; text: string };
/** The reasons in a word or two, most pressing first. */
export const CABLE_TODO: Record<CableTodo['why'], string> = { flagged: 'Flagged', dead: 'No link', slow: 'Slow link', stops: 'Stops at a panel', confirm: 'To confirm', bare: 'No label' };
export type CableRow = {
  id: string;
  c: Cable;
  from: string;
  to: string;
  colour: string;
  now: Now | null;
  /** Every reason there is, most pressing first. */
  todo: CableTodo[];
};

/** A run has two ends, and either can be a panel jack that nobody has written anything past. */
export function stopsAtPanel(site: Site, run: Run): boolean {
  const { device, cableAt } = lookup(site);
  if (!run.cables.length) return false;
  if (run.end.type === 'open' && isPanel(device.get(run.end.deviceId))) return true;
  const first = run.steps[0];
  return first?.type === 'port' && isPanel(device.get(first.deviceId)) && !cableAt.has(endKey(first.deviceId, first.portId, first.side));
}

/** A cable in the wall goes as fast as the lead it is patched to, so the whole run is asked and not just this piece of it. */
function nowOn(site: Site, live: SiteLive, run: Run): Now | null {
  const { device } = lookup(site);
  const ends = run.steps.flatMap((x) => (x.type === 'port' && !isPanel(device.get(x.deviceId)) ? [{ x, p: portLive(site, live, x.deviceId, x.portId) }] : [])).filter(({ p }) => p.state !== 'unknown');
  const best = ends.find(({ p }) => p.state === 'up') ?? ends.map((e) => ({ ...e, ...portLight(site, live, e.x.deviceId, e.x.portId) })).sort((a, b) => Number(b.light === 'bad') - Number(a.light === 'bad'))[0];
  if (!best) return null;
  const { light, words } = portLight(site, live, best.x.deviceId, best.x.portId);
  const mbps = best.p.state === 'up' ? best.p.port?.speed ?? null : null;
  return { light, words, mbps, short: best.p.state === 'up' ? speedText(mbps) || 'Linked' : best.p.state === 'off' ? 'Turned off' : 'No link' };
}

function toDo(c: Cable, now: Now | null, stops: boolean): CableTodo[] {
  const is: Record<CableTodo['why'], string> = {
    flagged: c.status === 'flagged' ? c.flag || 'Flagged for a look' : '', dead: now?.light === 'bad' ? now.words : '', slow: now?.light === 'slow' ? `Linked at only ${now.short}` : '',
    stops: stops ? 'Nothing known past the panel' : '', confirm: c.status === 'to-confirm' ? 'Not confirmed yet' : '', bare: c.label ? '' : 'It has no label',
  };
  return (Object.keys(CABLE_TODO) as CableTodo['why'][]).flatMap((why) => (is[why] ? [{ why, text: is[why] }] : []));
}

export function cableRows(site: Site, live: SiteLive): CableRow[] {
  // Every cable on a run shares the answer, so each run is only followed once.
  const runs = new Map<string, { now: Now | null; stops: boolean }>();
  return site.cables.map((c) => {
    let about = runs.get(c.id);
    if (!about) {
      const run = wholeRun(site, { cableId: c.id });
      about = { now: nowOn(site, live, run), stops: stopsAtPanel(site, run) };
      for (const id of run.cables) runs.set(id, about);
    }
    return { id: c.id, c, from: describeEnd(site, c.a), to: describeEnd(site, c.b), colour: jacketName(c.color), now: about.now, todo: toDo(c, about.now, about.stops) };
  });
}

/* ------------------------------------------------------------------ finding one */

/** Best match first, or null when nothing has been typed. */
export function matchCables(site: Site, live: SiteLive, q: string): Map<string, number> | null {
  if (!q.trim()) return null;
  const l = lookup(site);
  const rank = new Map<string, number>();
  const add = (id: string): void => { if (!rank.has(id)) rank.set(id, rank.size); };
  for (const hit of searchSite(site, live, q, Infinity)) {
    if (hit.type === 'cable') {
      // One answer stands for every cable on the run that carries the same label.
      const label = l.cable.get(hit.id)?.label;
      add(hit.id);
      for (const id of wholeRun(site, { cableId: hit.id }).cables) if (l.cable.get(id)?.label === label) add(id);
    } else if (hit.type === 'device') for (const c of l.cablesOf.get(hit.id) ?? []) add(c.id);
  }
  return rank;
}

/** Stands for 'nobody has written the colour down' among the colours to choose from. */
export const UNSAID = 'unsaid';
export type CableFilter = { q: string; colour: string | null; kind: CableKind | null; todo: Want<CableTodo['why']> };
export const EVERY_CABLE: CableFilter = { q: '', colour: null, kind: null, todo: null };

/** Every green is found under green, whatever shade another system has for it. */
const colourOf = (r: CableRow): string => (r.c.color === null ? UNSAID : jacketOf(r.c.color).hex);
/** The rows that are left, best match first while something is typed, and what each filter would leave if it were chosen. */
export function siftCables(rows: CableRow[], f: CableFilter, found: Map<string, number> | null) {
  const { rows: left, but } = sift(found ? rows.filter((r) => found.has(r.id)) : rows, {
    colour: (r) => !f.colour || colourOf(r) === f.colour,
    kind: (r) => !f.kind || r.c.kind === f.kind,
    todo: (r) => isWanted(r, f.todo),
  });
  if (found) left.sort((a, b) => (found.get(a.id) as number) - (found.get(b.id) as number));
  const colours = tally(but.colour, colourOf);
  const kinds = tally(but.kind, (r) => r.c.kind);
  const place = (hex: string): number => (hex === UNSAID ? JACKETS.length : JACKETS.findIndex((j) => j.hex === hex));
  // The one that is chosen stays on offer even when the last of them has just been changed or removed.
  return {
    rows: left,
    colours: [...new Set([...rows.map(colourOf), ...(f.colour ? [f.colour] : [])])].map((hex) => ({ value: hex, label: jacketName(hex === UNSAID ? null : hex), count: colours.get(hex) ?? 0 })).sort((a, b) => place(a.value) - place(b.value)),
    kinds: [...new Set([...rows.map((r) => r.c.kind), ...(f.kind ? [f.kind] : [])])].map((k) => ({ value: k, label: CABLE_KINDS[k], count: kinds.get(k) ?? 0 })).sort((a, b) => Number(a.value === 'unknown') - Number(b.value === 'unknown') || byWords(a.label, b.label)),
    todo: todoOptions(rows, but.todo, CABLE_TODO, f.todo),
  };
}

/* ------------------------------------------------------------------ changing several at once */

const cables = (n: number): string => count(n, 'cable');
const update = (id: string, patch: Extract<Op, { op: 'cable.update' }>['patch']): Op => ({ op: 'cable.update', id, patch });

export function confirmCables(rows: CableRow[]): Bulk {
  const ops = rows.filter(({ c }) => c.status !== 'confirmed' || c.flag).map(({ id }) => update(id, { status: 'confirmed', flag: '' }));
  return { ops, said: `${cables(ops.length)} confirmed` };
}
/** null takes the colour out of the record again. */
export function colourCables(rows: CableRow[], hex: string | null): Bulk {
  const ops = rows.filter(({ c }) => c.color !== hex).map(({ id }) => update(id, { color: hex }));
  return { ops, said: hex === null ? `Cleared the colour of ${cables(ops.length)}` : `${cables(ops.length)} changed to ${jacketName(hex).toLowerCase()}` };
}
export function retypeCables(rows: CableRow[], kind: CableKind): Bulk {
  const ops = rows.filter(({ c }) => c.kind !== kind).map(({ id }) => update(id, { kind }));
  if (kind === 'unknown') return { ops, said: `Cleared the type of ${cables(ops.length)}` };
  return { ops, said: `${cables(ops.length)} changed to ${kind === 'other' ? 'another type' : kind.startsWith('cat') ? CABLE_KINDS[kind] : CABLE_KINDS[kind].toLowerCase()}` };
}
export const removeCables = (rows: CableRow[]): Bulk => ({ ops: rows.map(({ id }): Op => ({ op: 'cable.remove', id })), said: `${cables(rows.length)} removed` });
