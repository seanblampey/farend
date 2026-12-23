// Turns the list of changes into days and plain sentences.
import type { Target } from '../../../shared/live.ts';
import type { Activity, Site } from '../../../shared/schema.ts';
import { dayName } from '../../app/time.ts';
import { byWords } from './lists.ts';

/** How many the server sends at once. Fewer means there is nothing older. */
export const PAGE = 50;

export type Day = { name: string; entries: Activity[] };
/** Newest first, under the day each one happened on. */
export function byDay(entries: Activity[], now: number): Day[] {
  const days: Day[] = [];
  for (const a of entries) {
    const name = dayName(a.at, now);
    const last = days.at(-1);
    if (last?.name === name) last.entries.push(a); else days.push({ name, entries: [a] });
  }
  return days;
}

/** Puts the newest page in front of what is already here. When too much has happened for the two to meet, only the new page can be trusted. */
export function addNewest(have: Activity[], newest: Activity[]): Activity[] {
  const known = new Set(have.map((a) => a.id));
  if (have.length && newest.length >= PAGE && !newest.some((a) => known.has(a.id))) return newest;
  const fresh = newest.filter((a) => !known.has(a.id));
  return fresh.length ? [...fresh, ...have].sort((a, b) => b.id - a.id) : have;
}

const day = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** What someone did, ready to go after their name: 'added Till 4'. */
export function deed(text: string): string {
  return (text.charAt(0).toLowerCase() + text.slice(1))
    .replace(/^brought in from/, 'brought this site in from')
    .replace(/\d{4}-\d\d-\d\d$/, (d) => (Number.isNaN(Date.parse(d)) ? d : day.format(Date.parse(d))));
}

/** Everyone in the list so far. No counts, because only what has loaded could be counted. */
export const whoDidIt = (entries: Activity[]): { value: string; label: string }[] =>
  [...new Set(entries.map((a) => a.who))].map((who) => ({ value: who, label: who })).sort((a, b) => byWords(a.label, b.label));

export type Mention = { text: string; to: Target };
/** Names of racks and devices, for finding them in a sentence. A name that two things share is left out, because nobody could say which was meant. */
export function namesIn(site: Site): Map<string, Target> {
  const out = new Map<string, Target>();
  const twice = new Set<string>();
  for (const t of [...site.racks.map((r) => ({ name: r.name, to: { type: 'rack', id: r.id } as const })), ...site.devices.map((d) => ({ name: d.name, to: { type: 'device', id: d.id } as const }))]) {
    if (out.has(t.name)) twice.add(t.name);
    out.set(t.name, t.to);
  }
  for (const name of twice) out.delete(name);
  return out;
}
/** Longest name anyone would write: 'Front bar, left hand till beside the big window'. */
const MOST_WORDS = 10;
/** Splits a sentence wherever it names something still in the record, taking the longest name that fits. */
export function mentions(sentence: string, names: Map<string, Target>): (string | Mention)[] {
  const words = sentence.split(' ');
  const out: (string | Mention)[] = [];
  let plain: string[] = [];
  for (let i = 0; i < words.length;) {
    let n = Math.min(MOST_WORDS, words.length - i);
    let name: string | undefined;
    // The first word is always what was done, so a device called 'Added' can't be meant by it.
    for (; i > 0 && n > 0; n--) {
      const text = words.slice(i, i + n).join(' ');
      name = [text, text.replace(/[,.:;]$/, '')].find((x) => names.has(x)); // 'Added Till 4, changed 2 devices'
      if (name) break;
    }
    if (!name) { plain.push(words[i++]); continue; }
    out.push(`${plain.join(' ')} `, { text: name, to: names.get(name) as Target });
    plain = [words.slice(i, i + n).join(' ').slice(name.length)];
    i += n;
  }
  if (plain.length > 1 || plain[0]) out.push(plain.join(' '));
  return out;
}
