// Which site needs someone today, and the small things the list of sites works out for itself.
import type { SiteCard } from '../../../shared/schema.ts';
import { count } from '../../../shared/words.ts';
import { byWords } from './lists.ts';

export const needsLook = (c: SiteCard): boolean => c.quiet > 0 || c.toCheck > 0;

/** Most things gone quiet first, then most to look at, then by name. */
export const byNeed = (cards: SiteCard[]): SiteCard[] => [...cards].sort((a, b) => b.quiet - a.quiet || b.toCheck - a.toCheck || byWords(a.name, b.name));

export type Need = { tone: 'bad' | 'slow' | 'plain'; words: string };
/** What to say about a site, most pressing first. */
export function needsOf(c: SiteCard): Need[] {
  const out: Need[] = [];
  if (c.quiet) out.push({ tone: 'bad', words: `${count(c.quiet, 'device')} ${c.quiet === 1 ? 'has' : 'have'} gone quiet` });
  // What has gone quiet is worth a look as well, and is among the things the site itself counts.
  if (c.toCheck) out.push({ tone: 'slow', words: `${count(c.toCheck, c.quiet ? 'other thing' : 'thing')} worth a look` });
  return out.length ? out : [{ tone: 'plain', words: c.lastScanAt ? 'Nothing needs a look' : 'Not scanned yet' }];
}

/** The answer to 'which one needs me today?' in one line. A site nobody has scanned is never called fine, because nobody knows. */
export function summary(cards: SiteCard[]): string {
  const need = cards.filter(needsLook);
  const all = cards.length;
  const others = all - need.length;
  const unknown = cards.filter((c) => !needsLook(c) && !c.lastScanAt).length;
  if (all === 1) return need.length ? `${need[0].name} needs a look.` : unknown ? 'Once it has been scanned, this page says what needs a look.' : 'Nothing needs a look.';
  if (unknown === all) return all === 2 ? 'Neither site has been scanned yet.' : `None of your ${all} sites has been scanned yet.`;
  if (!others) return all === 2 ? 'Both sites need a look.' : `All ${all} sites need a look.`;
  const first = need.length === 1 ? `${need[0].name} needs a look.` : need.length ? `${need.length} of your ${all} sites need a look.`
    : unknown ? 'Nothing needs a look.' : `Nothing needs a look at ${all === 2 ? 'either site' : `any of your ${all} sites`}.`;
  const rest = unknown ? (others === 1 ? 'The other one hasn’t been scanned yet.' : unknown === 1 ? 'One hasn’t been scanned yet.' : `${unknown} haven’t been scanned yet.`)
    : need.length === 1 ? `The other ${others === 1 ? 'one is' : `${others} are`} fine.` : '';
  return rest ? `${first} ${rest}` : first;
}

/** '2 racks', '47 devices' and so on, leaving out what there is none of. */
export const partsOf = (c: Pick<SiteCard, 'racks' | 'devices' | 'cables'>): string[] =>
  [c.racks && count(c.racks, 'rack'), c.devices && count(c.devices, 'device'), c.cables && count(c.cables, 'cable')].filter((x) => typeof x === 'string');
export const sizeOf = (c: SiteCard): string => partsOf(c).join(', ') || 'Nothing written down yet';

/** How many letters each box takes. */
export const MOST = { name: 120, code: 12, address: 300 } as const;

const tidy = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();
/** Capitals and spaces make no difference to anybody reading a list. */
export const sameName = (a: string, b: string): boolean => tidy(a) === tidy(b);

/** 'Depot (copy)', or with the next number: what to call a site that goes in beside itself, so that nobody opens or removes the wrong one. */
export function copyName(name: string, names: string[]): string {
  const base = name.trim().replace(/(?<=\S) \(copy(?: \d+)?\)$/i, '');
  for (let n = 1; ; n++) {
    const end = n === 1 ? ' (copy)' : ` (copy ${n})`;
    const next = base.slice(0, MOST.name - end.length).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + end;
    if (!names.some((x) => sameName(x, next))) return next;
  }
}

const plain = (s: string): string => s.normalize('NFKD').toLowerCase().replace(/[\p{M}'’‘]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Every word has to start a word of the name, code or address. */
export function findSites(cards: SiteCard[], q: string): SiteCard[] {
  const words = plain(q).split(' ').filter(Boolean);
  return words.length ? cards.filter((c) => { const all = ` ${plain(`${c.name} ${c.code} ${c.address}`)}`; return words.every((w) => all.includes(` ${w}`)); }) : cards;
}

const SMALL = new Set(['the', 'of', 'and', 'at', 'on', 'in', 'for', 'a']);
/** 'Saltbush Brewing Co' is SBC and 'Depot' is DEP, with a number after it when another site already has that code. */
export function codeFrom(name: string, taken: string[]): string {
  const words = name.normalize('NFKD').replace(/[\p{M}'’‘]/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const main = words.filter((w) => !SMALL.has(w.toLowerCase()));
  const use = main.length ? main : words;
  if (!use.length) return '';
  // Numbers stay whole, so 'Shop 12' is S12 and never the same as 'Shop 1'.
  const code = (use.length === 1 ? use[0].slice(0, 3) : use.slice(0, 5).map((w) => (/^\d+$/.test(w) ? w : w[0])).join('')).toUpperCase().slice(0, 8);
  const used = new Set(taken.map((c) => c.toUpperCase()));
  for (let n = 1; ; n++) { const next = n === 1 ? code : `${code}${/\d$/.test(code) ? '-' : ''}${n}`; if (!used.has(next)) return next; }
}
