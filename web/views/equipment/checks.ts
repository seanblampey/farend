// What is wrong with a piece of equipment someone is making, in plain words, beside the thing that puts it right.
import { capital } from '../../../shared/words.ts';
import type { z } from 'zod';
import { faceplate, printedLabel, type PortBox } from '../../../shared/faceplate.ts';
import { Template, type PortGroup } from '../../../shared/schema.ts';
import type { Side } from '../../draw/flat.ts';
import { drawable, finished, groupOf, hasNames, nextNumber, place, setGroup } from './draft.ts';
import { safeSource } from './file.ts';
import { namesOf } from './glance.ts';
import { clearSpot, reach, sizeOf, spans, usable, type Span } from './layout.ts';

export type Problem = {
  /** The group it is about, or null when it is about the whole thing. */
  group: string | null;
  /** The control it belongs beside, named the way the schema names it. */
  field: string;
  /** For beside that control. */
  words: string;
  /** For the top of the page, where the group has to be named. */
  aloud: string;
  /** It can't be saved like this. Anything else is only worth a look. */
  stops: boolean;
  /** One press that puts it right. */
  fix?: { words: string; to: (t: Template) => Template };
};

const whole = (n: number): string => Math.max(1, Math.round(n)).toLocaleString('en-AU');

/** A group in the middle of a sentence: 'ports 1 to 24', 'SFP+ 1 to 4', 'outlet 3'. */
export function callIt(g: PortGroup): string {
  const names = namesOf(g);
  const text = names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ').replace(/, ([^,]*)$/, ' and $1');
  if (!/^\d/.test(text)) return text;
  return `${g.kind === 'outlet' ? 'outlet' : 'port'}${g.count === 1 ? '' : 's'} ${text}`;
}
const many = (g: PortGroup): boolean => g.count > 1;

/* ------------------------------------------------------------------ things that stop it being saved */

/** What each control is called, on the page and in a message about it. */
export const CALLED = {
  model: 'Name', maker: 'Maker', kind: 'What it is', form: 'Where it goes', units: 'Units high', width: 'Width', height: 'Height', depth: 'Depth', finish: 'Paint', drives: 'Drives on the front', source: 'Where you checked', groups: 'Ports',
  count: 'How many', rows: 'Rows', order: 'Numbered', start: 'First number', prefix: 'Before the number', labels: 'Names', block: 'Gap after every', speed: 'Speed', poe: 'PoE', role: 'Used for', face: 'Side', x: 'From the left edge', y: 'From the top edge',
} as const;

const MM = new Set(['width', 'height', 'depth', 'x', 'y']);
const TEXT: Record<string, string> = {
  maker: 'Keep the maker to 160 letters', model: 'Keep the name to 120 letters', prefix: 'Keep this to 12 letters', labels: 'Keep each name to 16 letters, so it fits beside a port',
  source: 'Paste the whole web address, starting with https://', groups: 'That is as many groups of ports as one piece of equipment can have',
};

function wordsFor(issue: z.core.$ZodIssue, field: string): string {
  if (field === 'model' && issue.code === 'too_small') return 'Give it a name';
  if (TEXT[field]) return TEXT[field];
  const unit = MM.has(field) ? ' mm' : '';
  if (issue.code === 'too_small') return `Make it ${Number(issue.minimum).toLocaleString('en-AU')}${unit} or more`;
  if (issue.code === 'too_big') return `Make it ${Number(issue.maximum).toLocaleString('en-AU')}${unit} or less`;
  if (issue.code === 'invalid_type' && String(issue.expected) === 'int') return 'Whole numbers only';
  return 'Type a number';
}

/** What the schema has against it, one line for each control. */
function refusals(t: Template): Problem[] {
  const done = finished(t);
  const read = Template.safeParse(done);
  const issues = read.success ? [] : read.error.issues;
  const out = new Map<string, Problem>();
  for (const issue of issues) {
    const [first, i, inner] = issue.path;
    const g = first === 'groups' && typeof i === 'number' ? done.groups[i] : null;
    const field = String(g ? inner : first);
    const words = wordsFor(issue, field);
    const key = `${g?.id ?? ''}.${field}`;
    if (out.has(key)) continue;
    const called = CALLED[field as keyof typeof CALLED] ?? field;
    if (field === 'count' && issue.code === 'too_big') { out.set(key, { group: g?.id ?? null, field, words, aloud: 'One group can have up to 96 ports. Add another group for the rest', stops: true }); continue; }
    out.set(key, { group: g?.id ?? null, field, words, aloud: `${called}${g ? ` for ${callIt(groupOf(drawable(t), g.id) ?? g)}` : ''}: ${words.charAt(0).toLowerCase()}${words.slice(1)}`, stops: true });
  }
  if (t.source.trim() && !safeSource(t.source.trim())) out.set('.source', { group: null, field: 'source', words: TEXT.source, aloud: `${CALLED.source}: paste the whole web address, starting with https://`, stops: true });
  return [...out.values()];
}

/* ------------------------------------------------------------------ things worth a look */

/** Real sockets are drawn at their real size. Smaller than this and something has been squashed to fit. */
const SQUASHED = 0.94;
const SIDES: { side: Side; on: string }[] = [{ side: 'front', on: 'the front' }, { side: 'rear', on: 'the back' }];

const touching = (a: PortBox, b: PortBox): boolean => a.x < b.x + b.w - 0.05 && b.x < a.x + a.w - 0.05 && a.y < b.y + b.h - 0.05 && b.y < a.y + a.h - 0.05;
const moveClear = (t: Template, id: string): Problem['fix'] => {
  const x = clearSpot(t, id);
  return x == null ? undefined : { words: 'Move it clear', to: (now) => place(now, id, x) };
};

/** Ports on top of other ports. The one being moved is the one that is in the way. */
function overlaps(t: Template, side: Side, all: Span[], moving: string | null): Problem[] {
  const boxes = faceplate(t)[side];
  const out: Problem[] = [];
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
    if (a.from >= b.to || b.from >= a.to) return;
    const [mine, theirs] = [boxes.filter((x) => x.group === a.g), boxes.filter((x) => x.group === b.g)];
    if (!mine.some((x) => theirs.some((y) => touching(x, y)))) return;
    const [g, other] = a.g.id === moving || (b.g.id !== moving && a.from > b.from) ? [a.g, b.g] : [b.g, a.g];
    const by = `${whole(Math.min(a.to, b.to) - Math.max(a.from, b.from))} mm`;
    const fix = moveClear(t, g.id);
    const rest = fix ? '' : '. There is no room beside it, so use more rows or a wider case';
    out.push({ group: g.id, field: 'x', words: `Overlaps ${callIt(other)} by ${by}${rest}`, aloud: `${capital(callIt(g))} overlap${many(g) ? '' : 's'} ${callIt(other)} by ${by}`, stops: false, fix });
  }));
  return out;
}

/** Ports placed by hand that go past the edge of the metal, or onto the ears that bolt to the rack. */
function offTheEdge(t: Template, all: Span[]): Problem[] {
  const { left, right } = usable(t);
  return all.filter((s) => s.g.x != null).flatMap(({ g }): Problem[] => {
    const from = g.x as number;
    const { w } = sizeOf(g);
    const past = from + w - t.width;
    const { least, most } = reach(t, g);
    const about = (words: string, aloud: string, fix?: Problem['fix']): Problem[] => [{ group: g.id, field: 'x', words, aloud: `${capital(callIt(g))} ${aloud}`, stops: false, fix }];
    if (w > right - left + 0.5) return about(`Needs ${whole(w)} mm, and the case is ${whole(right - left)} mm wide. Use more rows or a wider case`, `need${many(g) ? '' : 's'} ${whole(w)} mm, and the case is ${whole(right - left)} mm wide`, inMoreRows(t, g));
    const back: Problem['fix'] = { words: 'Bring it back', to: (now) => place(now, g.id, Math.min(Math.max(from, least), most)) };
    if (past > 0.5) return about(`Runs ${whole(past)} mm off the right edge`, `run${many(g) ? '' : 's'} ${whole(past)} mm off the right edge`, back);
    if (from + w > right + 0.5 || from < left - 0.5) return about('Sits on the ear that bolts to the rack', `sit${many(g) ? '' : 's'} on the ear that bolts to the rack`, back);
    return [];
  });
}

/** Offers the fewest extra rows that make a group fit the width, when the height allows it. */
function inMoreRows(t: Template, g: PortGroup): Problem['fix'] {
  const { left, right } = usable(t);
  const others = spans(t, g.face).filter((s) => s.g !== g && s.g.x == null).reduce((sum, s) => sum + sizeOf(s.g).w + 11, 0);
  for (let rows = g.rows + 1; rows <= 6; rows++) {
    const size = sizeOf({ ...g, rows });
    if (size.w + others <= right - left - 16 && size.h <= t.height - 3) return { words: `Use ${rows} rows`, to: (now) => setGroup(now, g.id, { rows }) };
  }
  return undefined;
}

/** More ports than there is width or height for. The faceplate squashes them to fit, which no real port does. */
function squashed(t: Template, side: Side, on: string, all: Span[]): Problem[] {
  const out: Problem[] = [];
  const flowing = all.filter((s) => s.g.x == null);
  const tight = flowing.filter((s) => (s.to - s.from) / sizeOf(s.g).w < SQUASHED);
  if (tight.length) {
    const widest = flowing.reduce((a, b) => (sizeOf(b.g).w > sizeOf(a.g).w ? b : a)).g;
    const need = flowing.reduce((sum, s) => sum + sizeOf(s.g).w, 0) + (flowing.length - 1) * 11;
    const { left, right } = usable(t);
    const words = `The ports on ${on} need ${whole(need)} mm, and the case has room for ${whole(right - left - 16)} mm`;
    const fix = inMoreRows(t, widest);
    out.push({ group: widest.id, field: 'count', words: `${words}. ${fix ? 'More rows would do it' : 'Use fewer ports or a wider case'}`, aloud: words, stops: false, fix });
  }
  for (const { g } of all) {
    const { h } = sizeOf(g);
    if (g.y != null && g.y + h > t.height + 0.5 && h <= t.height) {
      const past = `${whole(g.y + h - t.height)} mm off the bottom edge`;
      out.push({ group: g.id, field: 'y', words: `Runs ${past}`, aloud: `${capital(callIt(g))} run${many(g) ? '' : 's'} ${past}`, stops: false, fix: { words: 'Bring it back', to: (now) => setGroup(now, g.id, { y: Math.max(0, Math.floor(t.height - h)) }) } });
      continue;
    }
    if ((t.height - 3) / h >= SQUASHED) continue;
    const words = `${g.rows === 1 ? 'These need' : `${g.rows} rows need`} ${whole(h + 3)} mm, and the case is ${whole(t.height)} mm high`;
    const fits = [5, 4, 3, 2, 1].find((rows) => rows < g.rows && (t.height - 3) / sizeOf({ ...g, rows }).h >= SQUASHED);
    out.push({ group: g.id, field: 'rows', words, aloud: `${capital(callIt(g))}: ${words.charAt(0).toLowerCase()}${words.slice(1)}`, stops: false, fix: fits ? { words: fits === 1 ? 'Use one row' : `Use ${fits} rows`, to: (now) => setGroup(now, g.id, { rows: fits }) } : undefined });
  }
  return out;
}

/** Two sockets of the same sort with the same name printed on them. Nobody could say which one a cable is in. */
function twins(t: Template): Problem[] {
  const seen = new Map<string, PortGroup>();
  const out: Problem[] = [];
  for (const g of t.groups) {
    let told = false;
    for (let i = 0; i < g.count; i++) {
      const name = printedLabel(g, i);
      const key = `${g.kind} ${name.toLowerCase()}`;
      const other = seen.get(key);
      if (!other) { seen.set(key, g); continue; }
      if (told) continue;
      told = true;
      const next = nextNumber(t, g);
      const fix = other !== g && !hasNames(g) && next !== g.start && next + g.count <= 10_000 ? { words: `Start at ${next}`, to: (now: Template) => setGroup(now, g.id, { start: next }) } : undefined;
      const words = other === g ? `Two of these are called ${name}` : `Another port is called ${name} too`;
      out.push({ group: g.id, field: hasNames(g) ? 'labels' : 'start', words, aloud: `Two ports are both called ${name}`, stops: false, fix });
    }
  }
  return out;
}

const spareNames = (t: Template): Problem[] => t.groups.filter((g) => g.labels.length > g.count && g.labels.slice(g.count).some(Boolean)).map((g) => {
  const over = g.labels.length - g.count;
  const words = `${over === 1 ? 'The last name isn’t' : `The last ${over} names aren’t`} used, because there ${g.count === 1 ? 'is only one port' : `are only ${g.count} ports`}`;
  return { group: g.id, field: 'labels', words, aloud: words, stops: false };
});

/** Everything worth saying about it, what stops it first. `moving` is the group in hand, which takes the blame when two overlap. */
export function problems(t: Template, moving: string | null = null): Problem[] {
  const now = drawable(t);
  const layout = SIDES.flatMap(({ side, on }) => {
    const all = spans(now, side);
    return [...overlaps(now, side, all, moving), ...offTheEdge(now, all), ...squashed(now, side, on, all)];
  });
  return [...refusals(t), ...layout, ...twins(now), ...spareNames(now)];
}

/** Nothing has been put in that box yet. That only needs saying once someone tries to save. */
export function stillEmpty(t: Template, { stops, group, field }: Problem): boolean {
  const value = (group ? groupOf(t, group) : t)?.[field as keyof (Template | PortGroup)] as unknown;
  return stops && (typeof value === 'string' ? !value.trim() : typeof value === 'number' && Number.isNaN(value));
}
