// Suggests what to print on a new cable's label, going by the labels this site already has.
import { endKey, isPanel, lookup, portInfo } from '../../../../shared/lookup.ts';
import type { Cable, CableEnd, Site } from '../../../../shared/schema.ts';

type Parts = { before: string; n: number; digits: string; after: string };
type Pattern = { before: string; after: string; /** How many digits to fill up to with zeros. */ pad: number };

/** 'A-17' is 'A-', 17 and ''. Goes by the last number, and gives null when there is none to count with. */
function takeApart(label: string): Parts | null {
  const m = /^(.*?)(\d{1,9})(\D*)$/.exec(label);
  return m && { before: m[1], n: Number(m[2]), digits: m[2], after: m[3] };
}
/** Labels that differ only in their number, the biggest group first. */
function runsOf(all: Parts[]): Parts[][] {
  const runs = new Map<string, Parts[]>();
  for (const p of all) {
    const key = `${p.before}\n${p.after}`;
    const run = runs.get(key);
    if (run) run.push(p); else runs.set(key, [p]);
  }
  return [...runs.values()].sort((a, b) => b.length - a.length);
}
const write = (p: Pattern, n: number): string => `${p.before}${String(n).padStart(p.pad, '0')}${p.after}`;
/** Only a zero in front says that numbers are padded: 'A-09' means two digits, 'A-9' and 'A-17' mean nothing. */
const padOf = (all: Parts[]): number => Math.max(1, ...all.filter((p) => p.digits.startsWith('0')).map((p) => p.digits.length));

type JackEnd = Extract<CableEnd, { type: 'port' }>;
const onPanel = (site: Site, e: CableEnd | null): e is JackEnd => e?.type === 'port' && isPanel(lookup(site).device.get(e.deviceId));
const jackNumber = (site: Site, e: JackEnd): number | null => takeApart(portInfo(site, e.deviceId, e.portId)?.label ?? '')?.n ?? null;

/** How a panel's labels follow its jack numbers, such as 'A-' and the number. null when most of them don't. */
function patternOf(site: Site, panelId: string): Pattern | null {
  const theirs: Parts[] = [];
  let labelled = 0;
  for (const c of lookup(site).cablesOf.get(panelId) ?? []) {
    const parts = takeApart(c.label);
    if (c.label) labelled++;
    const here = [c.a, c.b].some((e) => onPanel(site, e) && e.deviceId === panelId && parts?.n === jackNumber(site, e));
    if (parts && here) theirs.push(parts);
  }
  const [best] = runsOf(theirs);
  return best && best.length * 2 > labelled ? { before: best[0].before, after: best[0].after, pad: padOf(best) } : null;
}

const lastWord = (s: string): string => s.trim().split(/\s+/).at(-1) ?? '';

/** The panel's own pattern or, before it has any labels, the one another panel uses with the letter swapped: A-17 on panel A makes D-04 on panel D. */
function patternFor(site: Site, panelId: string): Pattern | null {
  const own = patternOf(site, panelId);
  const l = lookup(site);
  const me = l.device.get(panelId);
  if (own || !me || (l.cablesOf.get(panelId) ?? []).some((c) => c.label)) return own;
  for (const d of site.devices) {
    const theirs = d.id !== panelId && isPanel(d) ? patternOf(site, d.id) : null;
    const name = lastWord(d.name);
    if (theirs && name && theirs.before.startsWith(name)) return { ...theirs, before: lastWord(me.name) + theirs.before.slice(name.length) };
  }
  return null;
}

/** True unless this site usually gives the two sides of a panel jack different labels. */
function sidesShare(site: Site): boolean {
  let same = 0;
  let different = 0;
  for (const [key, c] of lookup(site).cableAt) {
    const back = key.endsWith('/front') && lookup(site).cableAt.get(`${key.slice(0, -5)}back`);
    if (back && back.label && c.label) { if (back.label === c.label) same++; else different++; }
  }
  return same >= different;
}

/** The one after the highest, when most of the other labels here are one run of numbers: C-008 after C-007. */
function nextInRun(site: Site, power: boolean, used: Set<string>): string {
  const patterns = new Map<string, Pattern | null>();
  const followsJack = (c: Cable): boolean => [c.a, c.b].some((e) => {
    if (!onPanel(site, e)) return false;
    if (!patterns.has(e.deviceId)) patterns.set(e.deviceId, patternOf(site, e.deviceId));
    const [p, n] = [patterns.get(e.deviceId), jackNumber(site, e)];
    return !!p && n !== null && write(p, n) === c.label;
  });
  const pool = site.cables.filter((c) => c.label && (c.kind === 'power') === power && !followsJack(c));
  const [best] = runsOf(pool.flatMap((c) => takeApart(c.label) ?? []));
  // One 'WAN 1' among a dozen labels in words is not a pattern.
  if (!best || best.length * 3 < pool.length) return '';
  const pattern = { before: best[0].before, after: best[0].after, pad: padOf(best) };
  let n = Math.max(...best.map((p) => p.n)) + 1;
  while (used.has(write(pattern, n))) n++;
  return write(pattern, n);
}

/** The next label in the pattern this site uses, or '' when it doesn't have one. */
export function nextLabel(site: Site, ends: (CableEnd | null)[], power = false): string {
  const used = new Set(site.cables.map((c) => c.label));
  for (const e of ends) {
    if (!onPanel(site, e)) continue;
    const through = lookup(site).cableAt.get(endKey(e.deviceId, e.portId, e.side === 'front' ? 'back' : 'front'));
    if (through?.label && sidesShare(site)) return through.label;
    const pattern = patternFor(site, e.deviceId);
    const n = jackNumber(site, e);
    const label = pattern && n !== null ? write(pattern, n) : '';
    if (label && !used.has(label)) return label;
  }
  return nextInRun(site, power, used);
}
