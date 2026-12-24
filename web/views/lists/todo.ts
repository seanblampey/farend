// What there is to do about the things in a list, and why. The devices and cables pages each have reasons of their own, and ask here the same way.
import type { Option } from './Finding.tsx';

/** What somebody wants to see: 'any' for everything there is something to do about, one reason, or null for the whole list. */
export type Want<W extends string> = 'any' | W | null;
type Row<W extends string> = { todo: { why: W }[] };

export const isWanted = <W extends string>(r: Row<W>, want: Want<W>): boolean => !want || (want === 'any' ? r.todo.length > 0 : r.todo.some((t) => t.why === want));

/** The reason to give for a row: the one that was asked for, or else its most pressing one. */
export const reason = <T extends { why: string }>(todo: T[], want: string | null): T | null => todo.find((t) => t.why === want) ?? todo[0] ?? null;

/** Everything there is to do, then each reason, with how many choosing it would leave of `left`. The one that is chosen stays on offer when the last of them has just been dealt with. */
export function todoOptions<W extends string>(all: Row<W>[], left: Row<W>[], words: Record<W, string>, want: Want<W>): Option<'any' | W>[] {
  const reasons = (Object.keys(words) as W[]).filter((w) => w === want || all.some((r) => isWanted(r, w)));
  if (!reasons.length && !want) return [];
  return (['any', ...reasons] as const).map((w) => ({ value: w, label: w === 'any' ? 'Everything to do' : words[w], count: left.filter((r) => isWanted(r, w)).length }));
}

/** What an address asks for: '?todo=confirm' is one reason, and any other '?todo=' is everything. */
export const wantIn = <W extends string>(address: string, words: Record<W, string>): Want<W> => {
  const text = new URLSearchParams(address).get('todo');
  return text === null ? null : Object.hasOwn(words, text) ? (text as W) : 'any';
};
