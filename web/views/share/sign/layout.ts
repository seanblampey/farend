// Which door signs share a sheet of paper, and how big that sheet is.
import { A5, PAPER, onItsSide, type Size } from '../print/paper.ts';

export type Sign = { key: string; site: string; /** Null for a sign that covers the whole site. */ rack: string | null; /** Empty until there is a code. */ url: string };
export type SignPaper = 'a4' | 'letter' | 'a5';

export const sizeOf = (paper: SignPaper): Size => (paper === 'a5' ? A5 : onItsSide(PAPER[paper]));

/** One to a sheet of A5, or two on a bigger sheet that is cut in half. A sign with nothing beside it is printed twice, because most racks have a front and a back. */
export function pairUp(signs: Sign[], paper: SignPaper): (Sign | null)[][] {
  if (paper === 'a5') return signs.map((x) => [x]);
  if (signs.length === 1) return [[signs[0], signs[0]]];
  return Array.from({ length: Math.ceil(signs.length / 2) }, (_, i) => [signs[2 * i], signs[2 * i + 1] ?? null]);
}
