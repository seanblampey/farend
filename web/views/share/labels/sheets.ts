// Deals labels out onto sheets, in the order people read: across, then down.
import type { Grid } from './stock.ts';

export const perSheet = (g: Grid): number => g.across * g.down;

/** Where a label sits on its sheet, from the paper's top-left corner. Counts from 0. */
export function placeOf(g: Grid, i: number): { x: number; y: number } {
  return { x: g.left + (i % g.across) * (g.width + g.gapX), y: g.top + Math.floor(i / g.across) * (g.height + g.gapY) };
}

/** Every sheet, with null for a label left blank. `startAt` counts from 1, for a first sheet that has been partly used. */
export function dealOut<T>(labels: T[], g: Grid, startAt = 1): (T | null)[][] {
  if (!labels.length) return [];
  const size = perSheet(g);
  const skip = keepOnSheet(g, startAt) - 1;
  const all: (T | null)[] = [...Array<null>(skip).fill(null), ...labels];
  const sheets: (T | null)[][] = [];
  for (let i = 0; i < all.length; i += size) sheets.push([...all.slice(i, i + size), ...Array<null>(Math.max(0, i + size - all.length)).fill(null)]);
  return sheets;
}

/** The first unused label once these are printed. 1 when the last sheet came out full. */
export const nextStart = (labels: number, g: Grid, startAt = 1): number => (keepOnSheet(g, startAt) - 1 + labels) % perSheet(g) + 1;

/** A starting label that exists on this sheet, whatever was typed or left over from another kind of sheet. */
export const keepOnSheet = (g: Grid, startAt: number): number => Math.min(perSheet(g), Math.max(1, Math.floor(startAt) || 1));
