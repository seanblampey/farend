// Making sense of the words in a cell about a cable: a colour, a length, a speed, a kind.
import type { Cable, CableKind, Status } from '../schema.ts';
import { CABLE_KINDS, JACKETS } from '../words.ts';
import type { Row } from './cable-rows.ts';
import type { CableColumn } from './columns.ts';
import { key } from './rules.ts';

const COLOUR_WORDS = new Map(Object.entries({ gray: 'grey', silver: 'grey', violet: 'purple', teal: 'aqua', cyan: 'aqua', turquoise: 'aqua', magenta: 'pink', gold: 'yellow' }));
function readColour(s: string): string | null {
  if (/^#?[0-9a-f]{6}$/i.test(s)) return `#${s.replace('#', '').toLowerCase()}`;
  const words = s.toLowerCase().split(/[^a-z]+/).map((w) => COLOUR_WORDS.get(w) ?? w);
  // 'Grey/Blue' is one or the other, or both. Only a person can say which, so the words are kept instead.
  const named = JACKETS.filter((j) => words.includes(j.name.toLowerCase()));
  return named.length === 1 ? named[0].hex : null;
}

const CABLE_WORDS: [RegExp, CableKind][] = [
  [/dac|twinax|direct/, 'dac'], [/multi|mmf|\bmm\b|\bom ?[1-5]/, 'fiber-multi'], [/fib(re|er)|smf|single|\bos ?[12]/, 'fiber-single'], [/coax|\brg ?-?\d|bnc/, 'coax'],
  [/console|serial|rollover/, 'console'], [/power|\biec\b|\bc1[3-9]\b/, 'power'], [/phone|rj-?1[12]/, 'phone'],
];
export function readCableKind(s: string): CableKind | null {
  const whole = (Object.keys(CABLE_KINDS) as CableKind[]).find((k) => k === s.toLowerCase() || key(CABLE_KINDS[k]) === key(s));
  const cat = /\bc(?:at(?:egory)?)?[\s.-]*([5-8]a?)e?\b/i.exec(s)?.[1].toLowerCase();
  if (whole) return whole;
  if (cat) return cat === '6a' ? 'cat6a' : ({ 5: 'cat5e', 6: 'cat6', 7: 'cat7', 8: 'cat8' } as Record<string, CableKind>)[cat[0]];
  return CABLE_WORDS.find(([re]) => re.test(s.toLowerCase()))?.[1] ?? null;
}

/** '0,5' in a sheet from Europe is a half. '1,000' is a thousand. */
const readNumber = (s: string): number => Number.parseFloat(/^\d+,\d{1,2}(\D|$)/.test(s) ? s.replace(',', '.') : s.replaceAll(',', ''));
function readLength(s: string, heading: string): number | null {
  const n = readNumber(s);
  const unit = /^[\d.,\s]*([a-z'"]*)/i.exec(s)?.[1].toLowerCase() || (/ft|feet|foot/i.test(heading) ? 'ft' : 'm');
  const scale = /^(m|met)/.test(unit) && unit !== 'mm' ? 1 : /^(f|')/.test(unit) ? 0.3048 : /^(in|")/.test(unit) ? 0.0254 : unit === 'cm' ? 0.01 : unit === 'mm' ? 0.001 : NaN;
  const meters = scale === 1 ? n : Math.round(n * scale * 100) / 100;
  return meters >= 0 && meters <= 100_000 ? meters : null;
}
function readSpeed(s: string, heading: string): number | null {
  // '10/100/1000' is everything a port can do, and the last of those is what it runs at.
  const [numbers] = /^\s*[\d.,]+(\s*\/\s*[\d.,]+)*/.exec(s) ?? [''];
  const n = /^\s*gig/i.test(s) ? 1 : Math.max(...numbers.split('/').map(readNumber));
  const after = s.slice(numbers.length);
  const unit = /^\s*([gmt])/i.exec(after)?.[1].toLowerCase() ?? /[^a-z]([gm])b/i.exec(heading)?.[1].toLowerCase() ?? (n < 100 && !/^\s*-?base/i.test(after) ? 'g' : 'm');
  const mbps = Math.round(n * (unit === 't' ? 1e6 : unit === 'g' ? 1000 : 1));
  return mbps >= 1 && mbps <= 800_000 ? mbps : null;
}
const STATUSES: [RegExp, Status][] = [
  [/^(confirmed|yes|y|ok|okay|verified|checked|done|true|✓|✔)$/i, 'confirmed'], [/^flag/i, 'flagged'],
  [/^(to (be )?(confirm|check|verif)\p{L}*|unconfirmed|unverified|unchecked|not (yet )?(confirmed|checked|verified)|no|n|false)$/iu, 'to-confirm'],
];
/** Says no more than that it is there today, or isn't. The network knows that better. */
const PASSING = /^(connected|active|online|offline|up|down|live|in (use|service|production)|enabled|working|running|installed|deployed|ready|current|reachable|unreachable)$/i;
/** How sure somebody is. null for words about something else, such as 'Planned'. */
export const readStatus = (s: string): Status | 'passing' | null => STATUSES.find(([re]) => re.test(s))?.[1] ?? (PASSING.test(s) ? 'passing' : null);

/** Everything a row says about the cable itself. What can't be understood is kept in the notes in words. */
export function readCable(r: Row): Partial<Cable> {
  const out: Partial<Cable> = {};
  const lost: string[] = [];
  const take = <T>(column: CableColumn, word: string, read: (s: string) => T | null, put: (v: T) => void): void => {
    const s = r.cell(column);
    const v = s ? read(s) : null;
    if (v !== null) put(v); else if (s && !/^auto/i.test(s)) lost.push(`${word}: ${s}.`);
  };
  take('kind', 'Type', readCableKind, (v) => { out.kind = v; });
  if (r.cell('kind') && !out.kind) out.kind = 'other';
  take('color', 'Colour', readColour, (v) => { out.color = v; });
  take('length', 'Length', (s) => readLength(`${s} ${r.cell('unit')}`, r.heading('length')), (v) => { out.meters = v; });
  take('speed', 'Speed', (s) => readSpeed(s, r.heading('speed')), (v) => { out.speed = v; });
  take('watts', 'Power', (s) => { const n = readNumber(s); return n >= 0 && n <= 2000 ? n : null; }, (v) => { out.watts = v; });
  if (r.cell('flag')) { out.flag = r.cell('flag').slice(0, 160).trim(); out.status = 'flagged'; }
  take('status', 'Status', readStatus, (v) => { if (v !== 'passing') out.status = v; });
  const label = r.cell('label');
  if (label) out.label = label.slice(0, 60).trim();
  if (label.length > 60) lost.push(`Full label: ${label}.`);
  const notes = [r.cell('notes'), lost.join(' ')].filter(Boolean).join('\n');
  if (notes) out.notes = notes.slice(0, 4000);
  return out;
}
