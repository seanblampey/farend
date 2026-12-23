// Work left on the bench. It stays in this browser tab, so a wrong click or a reload doesn't lose it.
import { useMemo, useSyncExternalStore } from 'react';
import { Template } from '../../../shared/schema.ts';

/** Something being made from another type, or a change to one that was made here. `id` is that type's id. */
export type Unfinished = { at: 'make' | 'change'; id: string; t: Template };
type Which = Pick<Unfinished, 'at' | 'id'>;
const same = (a: Which, b: Which): boolean => a.at === b.at && a.id === b.id;

/** Reads what was kept. Anything that no longer makes sense is left out. */
export function parse(raw: string | null): Unfinished[] {
  let list: unknown;
  try { list = JSON.parse(raw ?? '[]'); } catch { return []; }
  if (!Array.isArray(list)) return [];
  return list.flatMap((x: Partial<Unfinished> | null): Unfinished[] => {
    if (!x || (x.at !== 'make' && x.at !== 'change') || typeof x.id !== 'string' || !x.t) return [];
    // The words may still be half typed. The shape has to be right, or it can't be drawn.
    const { model, maker, source } = x.t;
    const read = Template.safeParse({ ...x.t, model: 'x', maker: '', source: '' });
    return read.success ? [{ at: x.at, id: x.id, t: { ...read.data, model: String(model ?? ''), maker: String(maker ?? ''), source: String(source ?? '') } }] : [];
  });
}
/** Newest first, one for each thing started. */
export const withOne = (list: Unfinished[], one: Unfinished): Unfinished[] => [one, ...list.filter((x) => !same(x, one))].slice(0, 8);
export const without = (list: Unfinished[], which: Which): Unfinished[] => list.filter((x) => !same(x, which));
/** What something came from may have been removed since. The work is still good, so it carries on as something being made from `instead`. One at a time: a place that is taken is left alone. */
export function rehome(list: Unfinished[], exists: (id: string) => boolean, instead: string): Unfinished[] {
  let taken = list.some((x) => same(x, { at: 'make', id: instead }));
  return list.map((x) => {
    if (taken || exists(x.id)) return x;
    taken = true;
    return { ...x, at: 'make', id: instead };
  });
}

const watchers = new Set<() => void>();
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
const nameOf = (mode: string): string => `farend-bench-${mode}`;
const raw = (mode: string): string | null => { try { return sessionStorage.getItem(nameOf(mode)); } catch { return null; } };
function write(mode: string, list: Unfinished[]): void {
  try { if (list.length) sessionStorage.setItem(nameOf(mode), JSON.stringify(list)); else sessionStorage.removeItem(nameOf(mode)); } catch { /* a full or closed store only costs the safety net */ }
  for (const w of watchers) w();
}
export const readUnfinished = (mode: string): Unfinished[] => parse(raw(mode));
export const keepUnfinished = (mode: string, one: Unfinished): void => write(mode, withOne(readUnfinished(mode), one));
export const dropUnfinished = (mode: string, which: Which): void => { const list = readUnfinished(mode); const rest = without(list, which); if (rest.length < list.length) write(mode, rest); };

export function rehomeUnfinished(mode: string, exists: (id: string) => boolean, instead: string): void {
  const list = readUnfinished(mode);
  const after = rehome(list, exists, instead);
  if (after.some((x, i) => x !== list[i])) write(mode, after);
}

export function useUnfinished(mode: string): Unfinished[] {
  const text = useSyncExternalStore(watch, () => raw(mode));
  return useMemo(() => parse(text), [text]);
}
