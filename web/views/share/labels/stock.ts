// Sheets of labels people can buy, and what to do with any other sheet. Everything is in millimetres.
import { count } from '../../../../shared/words.ts';
import { PAPER, type PaperName } from '../print/paper.ts';

/** How the labels sit on one sheet. */
export type Grid = {
  paper: PaperName;
  across: number;
  down: number;
  /** One label. */
  width: number;
  height: number;
  /** From the edges of the paper to the first label. */
  left: number;
  top: number;
  /** Bare backing between labels. */
  gapX: number;
  gapY: number;
  /** How round the corners are. */
  corner: number;
};

/** `code` is the number on the packet. Many makers sell the same sheet under a number of their own. */
export type Stock = { id: string; code: string; grid: Grid };

const sheet = (paper: PaperName, code: string, across: number, down: number, width: number, height: number, left: number, top: number, gapX: number, corner = 1.5): Stock =>
  ({ id: code.toLowerCase(), code, grid: { paper, across, down, width, height, left, top, gapX, gapY: 0, corner } });

// Measured by the label list that comes with LibreOffice and compared with gLabels where it knows the same sheet. The two differ by up to
// a millimetre or so, about as much as printers do, which is why there is a test page and a way to nudge everything over.
export const STOCK: Stock[] = [
  sheet('a4', 'L4731', 7, 27, 25.4, 10, 8.48, 13.43, 2.54, 1),
  sheet('a4', 'L4732', 5, 16, 35.56, 16.93, 11.02, 12.99, 2.54),
  sheet('a4', 'L7651', 5, 13, 38.1, 21.17, 4.67, 10.9, 2.54),
  sheet('a4', 'L7636', 4, 12, 45.72, 21.17, 9.75, 21.41, 2.54),
  sheet('a4', 'L7654', 4, 10, 45.72, 25.4, 9.75, 21.43, 2.54),
  sheet('a4', 'L6011', 3, 9, 63.5, 29.63, 7.21, 15.1, 2.54),
  sheet('a4', 'L7159', 3, 8, 64, 33.86, 6.46, 13.06, 2.54),
  sheet('a4', 'L7160', 3, 7, 63.5, 38.1, 7.21, 15.15, 2.54),
  sheet('a4', 'L7163', 2, 7, 99.06, 38.1, 4.67, 15.15, 2.54),
  sheet('letter', '5167', 4, 20, 44.45, 12.7, 7.14, 12.7, 7.95),
  sheet('letter', '5366', 2, 15, 87.33, 16.92, 13.49, 12.7, 14.27),
  sheet('letter', '5160', 3, 10, 66.68, 25.4, 4.78, 12.7, 3.17),
  sheet('letter', '5161', 2, 10, 101.6, 25.4, 3.96, 12.7, 4.76),
];

/** The sheet most people already have in a drawer. */
export const usualStock = (paper: PaperName): string => (paper === 'a4' ? 'l7160' : '5160');

/** Rolls for label makers. The narrow ones only have room for one or two short lines. */
export const TAPES = [6, 9, 12, 18, 19, 24] as const;

/** Nobody sells labels smaller than this, either way. */
export const SMALLEST = 5;
const mm = (n: number): string => String(Math.round(n * 10) / 10);
/** '21 a sheet, 63.5 by 38.1 mm' */
export const describeGrid = (g: Grid): string => `${g.across * g.down} a sheet, ${mm(g.width)} by ${mm(g.height)} mm`;

/** Why a sheet someone measured themselves can't be right, or null when it adds up. */
export function gridProblem(g: Grid): string | null {
  const { name, ...paper } = PAPER[g.paper];
  if (![g.across, g.down].every((n) => Number.isInteger(n) && n >= 1 && n <= 60)) return 'Labels across and down should be whole numbers, 1 or more.';
  if (![g.width, g.height].every((n) => n >= SMALLEST)) return `A label needs to be at least ${SMALLEST} mm each way.`;
  if (![g.left, g.top, g.gapX, g.gapY].every((n) => n >= 0)) return 'Edges and gaps can’t be less than nothing.';
  const across = g.left + g.across * g.width + (g.across - 1) * g.gapX;
  const down = g.top + g.down * g.height + (g.down - 1) * g.gapY;
  // Half a millimetre of grace, because people measure with a ruler.
  if (across > paper.width + 0.5) return `${count(g.across, 'label')} across ${g.across === 1 ? 'comes' : 'come'} to ${mm(across)} mm with the left edge, and ${name} is ${mm(paper.width)} mm wide.`;
  if (down > paper.height + 0.5) return `${count(g.down, 'label')} down ${g.down === 1 ? 'comes' : 'come'} to ${mm(down)} mm with the top edge, and ${name} is ${mm(paper.height)} mm tall.`;
  return null;
}
