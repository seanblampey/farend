// How a port list fits on its pages. Each column is as wide as what is in it, words that need more room than that go on to another line,
// and the notes get the rest of the page, because that is where people write.
import { RACK_WIDTH } from '../../../../shared/make.ts';
import type { Template } from '../../../../shared/schema.ts';
import { socketSide } from '../../../draw/flat.ts';
import { PLAIN, widthOf } from '../labels/fit.ts';
import { fitPages, type Area, type Piece } from '../print/flow.ts';
import { AFTER_PATCH, GUTTER, LEADING, PATCH, linesOf, lineWidth, type Line } from '../print/lines.ts';
import type { Size } from '../print/paper.ts';
import type { ListRow, Plug, PortList } from './lists.ts';

export const MARGIN = 10;
export const HEAD = 18;
const FOOT = 5;
const LATER_HEAD = 9;

/** Rows grow to fill the page, which leaves more room to write. The last one gets a 48-port switch on a single sheet of Letter. */
const ROWS = [8.4, 7.8, 7.2, 6.6, 6, 5.6, 5.2, 4.9, 4.6, 4.4, 4.2, 4, 3.8];
export const typeFor = (row: number): number => Math.min(3.3, row * 0.62);
/** The headings of the columns, in millimetres. */
export const HEAD_TYPE = 2.6;
/** The least space over and under the words of a row together, as a share of the type size. */
const AIR = 0.4;
/** How much further apart columns stand when there is room to spare, in millimetres. */
const EASE = 2.4;

/** Rack gear is drawn as wide as the page, and smaller things to the same scale. The drawing has a millimetre of its own to spare on every side. */
export function faceOf(t: Template, paper: Size): Size {
  const scale = Math.min((paper.width - 2 * MARGIN) / (RACK_WIDTH[19] + 2), 60 / (t.height + 2));
  return { width: (t.width + 2) * scale, height: (t.height + 2) * scale };
}
/** Where the lists go on the first page and the ones after it. */
export function areas(t: Template, paper: Size): { first: Area & { top: number }; later: Area & { top: number } } {
  const top = MARGIN + HEAD + 4 + faceOf(t, paper).height + (socketSide(t) === 'rear' ? 7.5 : 4);
  const under = MARGIN + LATER_HEAD + 3;
  return { first: { top, height: paper.height - top - MARGIN - FOOT, columns: 1 }, later: { top: under, height: paper.height - under - MARGIN - FOOT, columns: 1 } };
}

type Look = 'port' | 'label' | 'plain';
type Cell = { words: string; /** Said after them, smaller. */ small: string; /** A patch of this colour stands before both. */ color: string | null };
const cell = (words = '', small = '', color: string | null = null): Cell => ({ words, small, color });
type Column = {
  /** '' for one that stands under the same heading as the one before it. */
  head: string;
  look: Look;
  /** What it gets in millimetres however little is in it. People write in these by hand. */
  least: number;
  read: (r: ListRow) => Cell;
  /** Only there when something is in it. */
  spare?: boolean;
};

const PORT: Column = { head: 'Port', look: 'port', least: 8, read: (r) => cell(r.port) };
const NOTES: Column = { head: 'Notes', look: 'plain', least: 32, read: (r) => cell(r.note) };
const lead = (head: string, plug: (r: ListRow) => Plug | null): Column[] => [
  { head, look: 'label', least: 16, read: (r) => cell(plug(r)?.label) },
  { head: '', look: 'plain', least: 0, spare: true, read: (r) => cell('', plug(r)?.colour, plug(r)?.color) },
];
const SWITCH: Column[] = [
  PORT,
  { head: 'Label', look: 'label', least: 16, read: (r) => cell(r.front?.label) },
  { head: 'Cable', look: 'plain', least: 20, read: (r) => cell(r.front?.cable, '', r.front?.color) },
  { head: 'Goes to', look: 'plain', least: 30, read: (r) => cell(r.front?.far, !r.front && r.off ? 'Turned off on purpose' : '') },
  { head: 'Through', look: 'plain', least: 0, spare: true, read: (r) => cell(r.front?.through) },
  { head: 'VLAN', look: 'plain', least: 0, spare: true, read: (r) => cell(r.vlan) },
  NOTES,
];
const PANEL: Column[] = [
  PORT,
  ...lead('Front lead', (r) => r.front),
  { head: 'Goes to', look: 'plain', least: 30, read: (r) => cell(r.front?.far) },
  ...lead('Cable behind', (r) => r.back),
  { head: 'Goes to', look: 'plain', least: 30, read: (r) => cell(r.back?.far, r.back?.through && `via ${r.back.through}`) },
  NOTES,
];

/** What is in each column, and how wide that is at a type size of 1. Worked out once, because a list is tried at many sizes. */
export type Cells = { keys: string[]; columns: Column[]; rows: Cell[][]; wide: number[][]; patches: boolean[] };
export function cellsOf(list: PortList, rows: ListRow[]): Cells {
  const every = list.panel ? PANEL : SWITCH;
  const used = every.filter((c) => !c.spare || rows.some((r) => { const x = c.read(r); return x.words || x.small || x.color; }));
  const cells = rows.map((r) => used.map((c) => c.read(r)));
  return { keys: rows.map((r) => r.key), columns: used, rows: cells, wide: used.map((_, k) => cells.map((row) => lineWidth(row[k].words, row[k].small))), patches: used.map((_, k) => cells.some((row) => row[k].color)) };
}

/**
 * How wide each column is, from the least it can do with and what each row wants. Everyone gets what they want if there is room, and the
 * last one the rest. If there isn't, room is taken where it breaks the fewest rows for the most won: one long name is worth going on to
 * another line, and fifty are not.
 */
export function shareOut(columns: { least: number; wants: number[] }[], room: number): number[] {
  const wants = columns.map((c) => c.wants.filter((w) => w > c.least).sort((a, b) => b - a));
  const widths = columns.map((c, k) => wants[k][0] ?? c.least);
  const over = (): number => widths.reduce((a, b) => a + b, 0) - room;
  for (let left = over(); left > 0.001; left = over()) {
    let best = { k: -1, to: 0, worth: 0 };
    columns.forEach(({ least }, k) => {
      // Down to each narrower row in turn, and at last to the least.
      for (let i = wants[k].findIndex((w) => w <= widths[k]), broken = 0; i >= 0 && i < wants[k].length; i++) {
        broken++;
        const to = Math.max(wants[k][i + 1] ?? least, widths[k] - left);
        const worth = (widths[k] - to) / broken;
        if (worth > best.worth) best = { k, to, worth };
      }
    });
    if (best.k < 0) break;
    widths[best.k] = best.to;
  }
  widths[widths.length - 1] += Math.max(0, -over());
  return widths;
}

export type LaidRow = { key: string; cells: { lines: Line[]; color: string | null }[]; lines: number; /** In rows. */ tall: number };
export type Laid = { columns: { head: string; look: Look; width: number; patch: boolean }[]; rows: LaidRow[] };

/** `row` is how tall a row of one line is. Without it, that is as little as this type can do with. */
export function layList({ keys, columns, rows, wide, patches }: Cells, type: number, width: number, row = type * (LEADING + AIR)): Laid {
  const beside = columns.map((_, k) => GUTTER + (patches[k] ? PATCH * type + AFTER_PATCH : 0));
  const headed = columns.map((c, k) => (c.head ? widthOf(c.head) * HEAD_TYPE * PLAIN + GUTTER - (columns[k + 1]?.head === '' ? 6 : 0) : 0));
  const needs = columns.map((c, k) => ({ least: Math.max(c.least, headed[k]), wants: wide[k].map((w) => w * type + beside[k]) }));
  const widths = shareOut(needs, width);
  // Half of what is left over goes between the columns, and the other half to the notes.
  const last = columns.length - 1;
  const ease = Math.min(EASE, (widths[last] - Math.max(needs[last].least, ...needs[last].wants)) / 2 / last);
  if (ease > 0) widths.forEach((_, k) => { widths[k] += k < last ? ease : -ease * last; });
  return {
    columns: columns.map((c, k) => ({ head: c.head, look: c.look, width: widths[k], patch: patches[k] })),
    rows: rows.map((cells, i) => {
      const laid = cells.map((c, k) => ({ lines: linesOf(c.words, c.small, (widths[k] - beside[k] + 0.001) / type), color: c.color }));
      const lines = Math.max(1, ...laid.map((c) => c.lines.length));
      return { key: keys[i], cells: laid, lines, tall: Math.max(1, ((lines * LEADING + AIR) * type) / row) };
    }),
  };
}

/** The tallest rows that need the fewest pages. */
export function layOut(key: string, cells: Cells, paper: Size, first: Area, later: Area): { row: number; pages: Piece[][][]; laid: Laid } {
  const at = (row: number): Laid => layList(cells, typeFor(row), paper.width - 2 * MARGIN, row);
  const { row, pages } = fitPages((row) => { const { rows } = at(row); return [{ key, head: 1, rows: rows.length, foot: 0, tall: (i) => rows[i].tall }]; }, first, later, ROWS);
  return { row, pages, laid: at(row) };
}
