// How the lists on a rack sheet fit on paper: how wide each column is, and which words go on to another line.
import { once } from '../../../../shared/live/remember.ts';
import type { Rack } from '../../../../shared/schema.ts';
import { widthOf, wrap } from '../labels/fit.ts';
import { fitPages, type Block, type Piece } from '../print/flow.ts';
import { AFTER_PATCH, GUTTER, LEADING, PATCH, SMALL, linesOf, lineWidth, type Line } from '../print/lines.ts';
import type { Size } from '../print/paper.ts';
import type { GearList, PortRow } from './gear.ts';
import { WIDTHS, planRack, type RackPlan } from './plan.ts';

/** Rows are as tall as they can be without needing another page. The last one is about as small as print on a wall can go. */
const ROWS = [5.2, 4.9, 4.6, 4.3, 4, 3.8, 3.6];
const COMFORTABLE = 4.3;
/** The title of a list, in rows. The name of what it is about can need more than one line too. */
export const HEAD_ROWS = 1.35;
const HEAD_TYPE = 1.12;
export const typeFor = (row: number): number => Math.min(2.9, row * 0.66);
/** How many rows tall something with this many lines is. */
const tallness = (lines: number, row: number, type = typeFor(row)): number => 1 + ((lines - 1) * LEADING * type) / row;

export type LaidRow = { port: string[]; label: string[]; /** Where a port goes, then what it passes through on the way. */ far: Line[]; lines: number };
/** Columns in millimetres. One that is 0 wide has nothing in it anywhere in the list, so it is left out. */
export type Laid = { columns: { port: number; label: number; colour: number; far: number }; rows: LaidRow[] };

const viaOf = (r: PortRow): string => [r.via, r.viaPort].filter(Boolean).join(' ');
/** How wide everything in a list is at a type size of 1. The same list is tried in many widths. */
const widthsOf = once((rows: PortRow[]) => rows.map((r) => ({
  port: widthOf(r.port), label: widthOf(r.label), colour: widthOf(r.colour), far: lineWidth(r.far, viaOf(r)),
})));

/** Columns are only as wide as what is in them, so that where each port goes gets the rest. */
export function layRows(rows: PortRow[], type: number, width: number): Laid {
  const wide = widthsOf(rows);
  const widest = (all: number[]): number => Math.max(0, ...all) * type;
  const column = (needs: number, least: number, most: number): number => Math.min(most, Math.max(least, Math.ceil(needs * type + GUTTER)));
  const port = column(Math.max(0, ...wide.map((x) => x.port)), 6, 20);
  const colour = rows.some((r) => r.color) ? Math.ceil(type * PATCH + AFTER_PATCH + widest(wide.map((x) => x.colour)) * SMALL + GUTTER) : 0;
  const withLabels = (label: number): Laid => {
    const far = width - port - label - colour;
    return {
      columns: { port, label, colour, far },
      rows: rows.map((r, i) => {
        const cells = {
          port: wrap(r.port, (port - GUTTER) / type), label: wrap(r.label, (label - GUTTER) / type),
          far: wide[i].far <= far / type ? [{ words: r.far, small: viaOf(r) }] : linesOf(r.far, viaOf(r), far / type),
        };
        return { ...cells, lines: Math.max(1, cells.port.length, cells.label.length, cells.far.length) };
      }),
    };
  };
  // Every label fits on one line if there is room. When that pushes other words on to a second line, breaking the longest labels may save more than it costs.
  const widths = [...new Set(rows.flatMap((r, i) => (r.label ? [column(wide[i].label, 10, 28)] : [])))].sort((a, b) => b - a);
  let best = withLabels(widths[0] ?? 0);
  let least = linesIn(best);
  for (const label of widths.slice(1, 7)) {
    if (least === rows.length) break;
    const other = withLabels(label);
    if (linesIn(other) < least) { best = other; least = linesIn(other); }
  }
  return best;
}
const linesIn = (laid: Laid): number => laid.rows.reduce((n, r) => n + r.lines, 0);
/** How tall row `i` of a list is, in rows. */
export const rowsTall = (laid: Laid, i: number, row: number): number => tallness(laid.rows[i].lines, row);

/** 'Unit 22, 10.20.0.2', or that the list began somewhere else. */
export const besideName = (g: GearList, continued: boolean): string => (continued ? 'continued' : [g.where, g.ip].filter(Boolean).join(', '));
/** The name of what a list is about, and how many rows tall that makes its title. The wider letters of a title are at most 1.17 times as wide as these. */
export function titleOf(g: GearList, row: number, width: number): { lines: string[]; tall: number } {
  const size = typeFor(row) * HEAD_TYPE;
  const lines = wrap(g.name, (width - 2 - widthOf(besideName(g, false)) * size * SMALL) / (size * 1.17));
  return { lines, tall: HEAD_ROWS + ((Math.max(1, lines.length) - 1) * LEADING * size) / row };
}

export const footText = (g: GearList): string => (!g.rows.length ? 'Nothing written down yet' : [g.free && `Free: ${g.free}`, g.unsaid && `Outlets not written down: ${g.unsaid}`].filter(Boolean).join('. '));
/** The last line of a list, as a share of the type size, and how tall each line of it is, as a share of a row. */
export const FOOT_TYPE = 0.92;
export const FOOT_ROW = 0.86;
export const footLines = (g: GearList, row: number, width: number): string[] => wrap(footText(g), width / (typeFor(row) * FOOT_TYPE));

/** How long each list is at one row height, for working out which column it goes in. The columns of a later page can be wider than those beside the rack. */
export const blocksOf = (gear: GearList[], { first, later }: Pick<RackPlan, 'first' | 'later'>) => (row: number): Block[] => gear.map((g) => {
  const narrow = Math.min(first.width, later.width);
  const laid = [first, later].map((area) => layRows(g.rows, typeFor(row), area.width));
  return {
    key: g.id, head: titleOf(g, row, narrow).tall, rows: g.rows.length, foot: footLines(g, row, narrow).length * FOOT_ROW,
    tall: (i, column) => rowsTall(laid[column < first.columns ? 0 : 1], i, row),
  };
});

/** The biggest picture of the rack that doesn't cost a page or squeeze the lists. */
export function layOut(rack: Rack, gear: GearList[], paper: Size, names: number): { plan: RackPlan; row: number; pages: Piece[][][] } {
  const tries = WIDTHS.map((widest) => {
    const plan = planRack(rack, paper, widest, names);
    return { plan, ...fitPages(blocksOf(gear, plan), plan.first, plan.later, ROWS) };
  });
  const fewest = Math.min(...tries.map((t) => t.pages.length));
  const best = tries.filter((t) => t.pages.length === fewest);
  const tallest = Math.max(...best.map((t) => t.row));
  return best.find((t) => t.row >= Math.min(COMFORTABLE, tallest)) ?? best[0];
}
