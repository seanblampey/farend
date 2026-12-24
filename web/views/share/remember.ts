// What this browser remembers between visits: how someone likes their labels, and what was on the ones already printed.
import { useState } from 'react';
import { z } from 'zod';
import type { Grid } from './labels/stock.ts';
import { usualPaper } from './print/paper.ts';

/** Reads something saved earlier. Anything missing, broken or from an older version falls back to `otherwise`. */
export function recall<T>(store: Storage | null, key: string, shape: z.ZodType<T>, otherwise: T): T {
  try {
    const found = shape.safeParse(JSON.parse(store?.getItem(key) ?? 'null'));
    return found.success ? found.data : otherwise;
  } catch { return otherwise; }
}
/** Keeps something for next time. Storage can be full or switched off, and then it is simply forgotten. */
export function keep(store: Storage | null, key: string, value: unknown): void {
  try { store?.setItem(key, JSON.stringify(value)); } catch { /* fine without it */ }
}
/** The sample starts again with every tab, so what is remembered about it should too. */
export function storeFor(sample: boolean): Storage | null {
  try { return sample ? sessionStorage : localStorage; } catch { return null; }
}

const side = z.number().min(0).max(400);
const GridShape: z.ZodType<Grid> = z.object({
  paper: z.enum(['a4', 'letter']), across: z.number().int().min(1).max(60), down: z.number().int().min(1).max(60), width: side, height: side, left: side, top: side, gapX: side, gapY: side, corner: side,
});

/** How someone likes their labels. */
export const LabelHabits = z.object({
  wording: z.enum(['own', 'ends']), look: z.enum(['flag', 'flat']), whatFor: z.boolean(),
  /** A sheet from the list, 'own' for one they measured, or 'tape'. */
  stock: z.string().max(20), own: GridShape, tape: z.number().min(3).max(100), pieceLength: z.number().min(10).max(300).nullable(),
  startAt: z.number().int().min(1).max(3600), nudge: z.object({ x: z.number().min(-20).max(20), y: z.number().min(-20).max(20) }),
});
export type LabelHabits = z.infer<typeof LabelHabits>;

/** The same for the sheets that go on a wall. */
const PaperHabits = z.object({ paper: z.enum(['a4', 'letter']), addresses: z.boolean() });
type PaperHabits = z.infer<typeof PaperHabits>;
export function usePaperHabits(sample: boolean): [PaperHabits, (p: Partial<PaperHabits>) => void] {
  const store = storeFor(sample);
  const [habits, set] = useState(() => recall(store, 'farend-paper', PaperHabits, { paper: usualPaper(navigator.languages), addresses: true }));
  return [habits, (p) => set((h) => { const next = { ...h, ...p }; keep(store, 'farend-paper', next); return next; })];
}

/** What was on each cable's labels when they were last printed here, by cable id. */
export const PrintedLabels = z.object({ at: z.string(), marks: z.record(z.string(), z.string()) });
export type PrintedLabels = z.infer<typeof PrintedLabels>;
export const NOTHING_PRINTED: PrintedLabels = { at: '', marks: {} };
