// How gear is laid out on the shelves of the equipment picker. Everything is worked out in millimetres, so it is all at one scale.
import type { Template } from '../../../../shared/schema.ts';

/** Six columns and the gaps between them are exactly one piece of 19-inch gear: 6 × 65.44 + 5 × 17.99 = 482.6. */
const COLUMN = 65.44;
const GAP = 17.99;

/** A till is as tall as eight rack units, so big things stand at half or a quarter of their size and say so. */
export function drawnAt(t: Template): 1 | 0.5 | 0.25 {
  const fits = (k: number): boolean => t.width * k <= 483 && t.height * k <= 168;
  return fits(1) ? 1 : fits(0.5) ? 0.5 : 0.25;
}

/** How many columns something this wide needs, and never fewer than its name needs. */
export const columnsFor = (mm: number, atLeast: number): number => Math.min(6, Math.max(atLeast, Math.ceil((mm + GAP - 0.05) / (COLUMN + GAP))));

type Box = { left: number; top: number; width: number };
/** Which one to go to when an arrow key is pressed. null means there is nothing further that way. */
export function neighbour(boxes: Box[], i: number, key: string): number | null {
  if (key === 'ArrowRight') return i + 1 < boxes.length ? i + 1 : null;
  if (key === 'ArrowLeft') return i > 0 ? i - 1 : null;
  if (key === 'Home') return 0;
  if (key === 'End') return boxes.length - 1;
  const middle = (b: Box): number => b.left + b.width / 2;
  const sameRow = (a: Box, b: Box): boolean => Math.abs(a.top - b.top) < 4;
  const way = key === 'ArrowDown' ? 1 : -1;
  let best: number | null = null;
  let row: Box | null = null;
  for (let n = i + way; n >= 0 && n < boxes.length; n += way) {
    const b = boxes[n];
    if (sameRow(b, boxes[i])) continue;
    if (row && !sameRow(row, b)) break;
    row ??= b;
    if (best === null || Math.abs(middle(b) - middle(boxes[i])) < Math.abs(middle(boxes[best]) - middle(boxes[i]))) best = n;
  }
  return best;
}
