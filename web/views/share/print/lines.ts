// Words in the cells of a printed table. One that needs more room than its column has goes on to another line, so nobody has to guess at
// the end of a name. How wide words are comes from their letters, so a page can be worked out before it is drawn.
import { widthOf, wrap } from '../labels/fit.ts';

/** From one line to the next, as a share of the type size. */
export const LEADING = 1.15;
/** Words that matter less are printed this much smaller. */
export const SMALL = 0.88;
/** The space between the words that matter and the smaller ones after them, as a share of the type size. */
const BETWEEN = 0.28;
/** The patch of colour before a colour's name, as a share of the type size, then the millimetres after it. */
export const PATCH = 0.72;
export const AFTER_PATCH = 0.9;
/** Between two columns, in millimetres. */
export const GUTTER = 1.6;

/** One line of a cell: the words that matter, then the smaller ones, or the end of the first and then the second. */
export type Line = { words: string; small: string };

/** How wide they are beside each other at a type size of 1. */
export const lineWidth = (words: string, small: string): number => widthOf(words) + (small ? (words ? BETWEEN : 0) + widthOf(small) * SMALL : 0);

/** The smaller words stay on the last line of the others if they fit there, and otherwise get lines of their own, all of them together. */
export function linesOf(words: string, small: string, room: number): Line[] {
  if (lineWidth(words, small) <= room) return words || small ? [{ words, small }] : [];
  const lines = wrap(words, room).map((x) => ({ words: x, small: '' }));
  const last = lines.at(-1);
  if (!small) return lines;
  if (last && lineWidth(last.words, small) <= room) { last.small = small; return lines; }
  return [...lines, ...wrap(small, room / SMALL).map((x) => ({ words: '', small: x }))];
}
