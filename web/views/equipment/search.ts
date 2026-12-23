// Finds types of equipment from a name ('flex mini'), a maker, or what the thing has to have ('48 poe', 'sfp+', '2.5g', '1u').
import { findModel } from '../../../shared/library/index.ts';
import type { PortKind, Template } from '../../../shared/schema.ts';
import { DEVICE_KINDS, PORT_KINDS } from '../../../shared/words.ts';
import { dataGroups, jacks, slots, speeds } from './glance.ts';
import { nicknames } from './nicknames.ts';

const FILLER = new Set(['port', 'ports', 'with', 'and', 'a', 'an', 'the', 'for', 'of', 'in', 'on', 'unit', 'units', 'gear']);

/** Lower case without accents. A U6+ is not a U6, so the plus sign is spelt out. */
const plain = (s: string): string => s.normalize('NFKD').toLowerCase().replace(/[\p{M}'’]/gu, '').replace(/\bfiber/g, 'fibre').replace(/\bwi-?fi\b/g, 'wifi').replace(/(?<=[\p{L}\p{N}])\+/gu, 'plus');
const words = (s: string): string[] => plain(s).split(/[^\p{L}\p{N}.]+/u).filter(Boolean);
const squash = (s: string): string => plain(s).replace(/[^\p{L}\p{N}]/gu, '');

type Card = {
  t: Template; /** What it is, as one word: 'switch'. */ kind: string; name: string[]; squashed: string; /** The whole of it as one word first: 'tplink', then 'tp' and 'link'. */ maker: string[]; about: string[]; everything: string[];
  /** Numbers it could fairly be called by: a 48-port switch may have 50 copper ports when two are uplinks. */
  called: Set<number>;
  ports: number; outlets: number;
};
const cards = new WeakMap<Template, Card>();
function cardOf(t: Template): Card {
  const hit = cards.get(t);
  if (hit) return hit;
  const maker = [squash(t.maker), ...words(t.maker)].filter(Boolean);
  const about = words([DEVICE_KINDS[t.kind].one, DEVICE_KINDS[t.kind].many, nicknames(t), t.finish, ...t.groups.filter((g) => g.kind !== 'rj45').map((g) => `${PORT_KINDS[g.kind]} ${PORT_KINDS[g.kind]}s`)].join(' '));
  const sum = (groups: Template['groups']) => groups.reduce((n, g) => n + g.count, 0);
  const everyday = sum(t.groups.filter((g) => g.kind === 'rj45' && g.role === 'lan'));
  const name = words(t.model);
  const card = { t, kind: squash(DEVICE_KINDS[t.kind].one), name, squashed: squash(t.model), maker, about, everything: [...name, ...maker, ...about], called: new Set([jacks(t), everyday]), ports: sum(dataGroups(t)), outlets: sum(t.groups.filter((g) => g.kind === 'outlet')) };
  cards.set(t, card);
  return card;
}

/** One thing asked for. Gives points for how well a type answers it, or 0 when it does not. */
type Ask = { text: string; points: (c: Card) => number };

const inName = (c: Card, w: string): number => (c.name.includes(w) ? 9 : c.name.some((x) => x.startsWith(w)) ? 7 : 0);
/** What it is, or who makes it, said in full counts for more than a name that only starts that way: 'ap' is an access point before it is an AP7920B. */
const wordAsk = (w: string): Ask => ({ text: w, points: (c) => {
  const start = (list: string[]) => list.some((x) => x.startsWith(w));
  return Math.max(inName(c, w), c.kind === w ? 10 : c.maker[0] === w ? 9 : c.maker.includes(w) || c.about.includes(w) ? 8 : start(c.maker) ? 5 : w.length > 1 && start(c.about) ? 4 : w.length > 2 && c.squashed.includes(squash(w)) ? 3 : 0);
} });
const fact = (text: string, has: (t: Template) => boolean): Ask => ({ text, points: (c) => Math.max(inName(c, text), has(c.t) ? 8 : 0) });
const socket = (text: string, kind: PortKind, from: number, below = Infinity): Ask => fact(text, (t) => t.groups.some((g) => g.kind === kind && (g.speed ?? 0) >= from && (g.speed ?? 0) < below));

/** What can be asked for besides a name. Tried in order at each point in the text. */
const ASKS: [RegExp, (m: RegExpExecArray) => Ask][] = [
  [/^(\d+(?:\.\d+)?) ?(?:gb?|gbe|gbit|gbps|gig)(?:\/s)?(?![\p{L}\p{N}])/u, (m) => fact(m[0].replaceAll(' ', ''), (t) => speeds(t).includes(Number(m[1]) * 1000))],
  [/^gigabit(?![\p{L}\p{N}])/u, (m) => fact(m[0], (t) => speeds(t).includes(1000))],
  [/^(\d+) ?(?:mb|mbps|mbit)(?:\/s)?(?![\p{L}\p{N}])/u, (m) => fact(m[0].replaceAll(' ', ''), (t) => speeds(t).includes(Number(m[1])))],
  [/^(\d+)[ -]?(?:ru|u|units?)(?![\p{L}\p{N}])/u, (m) => fact(m[0], (t) => t.form === 'rack' && t.units === Number(m[1]))],
  [/^10[ -]?(?:inch|in|")(?![\p{L}\p{N}])/u, (m) => fact(m[0], (t) => t.form === 'rack' && t.width < 300)],
  [/^poe\+\+/, () => fact('poe++', (t) => t.groups.some((g) => g.poe === 'bt'))],
  [/^poe\+/, () => fact('poe+', (t) => t.groups.some((g) => g.poe === 'at' || g.poe === 'bt'))],
  [/^poe(?![\p{L}\p{N}])/u, () => fact('poe', (t) => t.groups.some((g) => g.poe !== 'none'))],
  [/^qsfp(?:28|\+)?(?![\p{L}\p{N}])/u, (m) => socket(m[0], 'qsfp', 0)],
  [/^sfp28(?![\p{L}\p{N}])/u, () => socket('sfp28', 'sfp', 25_000)],
  [/^sfp\+/, () => socket('sfp+', 'sfp', 10_000, 25_000)],
  [/^sfp(?![\p{L}\p{N}])/u, () => socket('sfp', 'sfp', 0)],
  [/^wifi ?([4-7]e?)(?![\p{L}\p{N}])/u, (m) => wordAsk(`wifi${m[1]}`)],
  [/^uplinks?(?![\p{L}\p{N}])/u, () => fact('uplink', (t) => t.groups.some((g) => g.role === 'uplink'))],
  [/^(?:dual|two|2|redundant) (?:power|psus?)(?: suppl(?:y|ies))?(?![\p{L}\p{N}])/u, (m) => fact(m[0], (t) => t.groups.reduce((n, g) => n + (g.kind === 'inlet' ? g.count : 0), 0) > 1)],
  // The size a battery backup or a PoE switch is sold by: 1500 VA for an SMT1500, 150 W for a US-16-150W.
  [/^(\d{3,5}) ?(?:va|w|watts?)(?![\p{L}\p{N}])/u, (m) => {
    const number = new RegExp(`(?<!\\d)${m[1]}(?!\\d)`);
    return { text: m[0], points: (c) => (c.name.includes(`${m[1]}w`) ? 9 : c.t.kind === 'ups' && number.test(c.squashed) ? 8 : 0) };
  }],
  [/^(\d+)[ -]?(?:way|outlets?)(?![\p{L}\p{N}])/u, (m) => ({ text: m[0], points: (c) => (c.outlets === Number(m[1]) ? 9 : 0) })],
  // A bare number is most often how many ports it has, but it may be part of the name: 9200 for a C9200L, 1500 for an SMT1500.
  [/^(\d+)(?:[ -]?(?:ports?|p))?(?![\p{L}\p{N}.])/u, (m) => ({ text: m[0], points: (c) => {
    const n = Number(m[1]);
    return c.called.has(n) ? 9 : c.name.includes(m[1]) ? 8 : c.ports === n ? 7 : slots(c.t) === n || c.outlets === n ? 6 : c.name.some((x) => x.startsWith(m[1])) ? 5 : m[1].length > 2 && c.squashed.includes(m[1]) ? 4 : 0;
  } })],
];

function read(query: string): Ask[] {
  const asks: Ask[] = [];
  let rest = query.normalize('NFKD').toLowerCase().replace(/\bfiber/g, 'fibre').replace(/\bwi-?fi\b/g, 'wifi').slice(0, 120);
  for (;;) {
    rest = rest.replace(/^[^\p{L}\p{N}]+/u, '');
    if (!rest) return asks;
    const rule = ASKS.map(([re, make]) => ({ m: re.exec(rest), make })).find((x) => x.m);
    if (rule?.m) { asks.push(rule.make(rule.m)); rest = rest.slice(rule.m[0].length); continue; }
    const [text] = /^[\p{L}\p{N}.\p{M}'’]+\+*/u.exec(rest) as RegExpExecArray;
    rest = rest.slice(text.length);
    const w = plain(text).replace(/\.+$/, '');
    if (w && !FILLER.has(w)) asks.push(wordAsk(w));
  }
}

function rank(types: Template[], asks: Ask[], query: string): Template[] {
  const whole = squash(query);
  const modelish = whole.length > 3 || /\d/.test(whole); // two or three letters say too little to be the start of a name
  const known = findModel('', query)?.id; // understands makers' own codes, such as US8P60
  return types
    .map((t, i) => {
      const c = cardOf(t);
      let points = 0;
      for (const ask of asks) { const p = ask.points(c); if (!p) { points = 0; break; } points += p; }
      if (points && modelish) points += c.squashed === whole || squash(t.maker + t.model) === whole ? 60 : c.kind === whole ? 30 : c.squashed.startsWith(whole) ? 20 : c.squashed.includes(whole) ? 12 : 0;
      return { t, i, points: points + (t.id === known ? 80 : 0) };
    })
    .filter((x) => x.points > 0)
    .sort((a, b) => b.points - a.points || a.i - b.i)
    .map((x) => x.t);
}

/** How many letters have to change to turn one word into the other, giving up past `most`. */
function slips(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  let before: number[] = [];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    [before, row] = [row, next];
  }
  return row[b.length];
}

/** The nearest words the library really uses, for a search that found nothing. '' when there are none. */
function respell(types: Template[], query: string): string {
  const known = new Set(types.flatMap((t) => cardOf(t).everything).filter((w) => /^\p{L}{4,}$/u.test(w)));
  let changed = false;
  const fixed = query.split(/\s+/).map((w) => {
    const p = plain(w);
    if (!/^\p{L}{4,}$/u.test(p) || FILLER.has(p) || [...known].some((k) => k.startsWith(p))) return w;
    const most = p.length > 7 ? 2 : 1;
    const [best] = [...known].map((k) => ({ k, n: slips(p, k, most) })).filter((x) => x.n <= most).sort((a, b) => a.n - b.n);
    if (best) changed = true;
    return best?.k ?? w;
  });
  return changed ? fixed.join(' ') : '';
}

export type Answer = { types: Template[]; /** What was searched for instead, when a word looked misspelt. */ spelt: string };

/** The types that answer everything asked for, best first. Without a question, all of them as they came. */
export function find(types: Template[], query: string): Answer {
  const asks = read(query);
  if (!asks.length) return { types, spelt: '' };
  const found = rank(types, asks, query);
  if (found.length) return { types: found, spelt: '' };
  const spelt = respell(types, query);
  const again = spelt ? rank(types, read(spelt), spelt) : [];
  return { types: again, spelt: again.length ? spelt : '' };
}

export type Less = { text: string; n: number };
/** For a search that found nothing: the same without the words that fit nothing here, and how much that finds. 'managed switch' becomes 'switch'. */
export function without(types: Template[], query: string): Less | null {
  const asks = read(query);
  const known = asks.filter((a) => types.some((t) => a.points(cardOf(t)) > 0));
  if (!known.length || known.length === asks.length) return null;
  const text = known.map((a) => a.text).join(' ');
  const n = rank(types, known, text).length;
  return n ? { text, n } : null;
}
