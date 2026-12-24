// Where everything goes on a rack sheet, in millimetres. The rack stands on the left with a name beside each thing in it, and its ports are
// listed on the right.
import { RACK_UNIT, RACK_WIDTH } from '../../../../shared/make.ts';
import type { Rack } from '../../../../shared/schema.ts';
import { FRAME } from '../../../draw/RackDrawing.tsx';
import type { Area } from '../print/flow.ts';
import type { Size } from '../print/paper.ts';

export type Box = Size & { x: number; y: number };
export type Columns = Area & { x: number; y: number; width: number; gap: number };
export type RackPlan = {
  drawing: Box & { /** Millimetres on paper for each real one. */ scale: number };
  names: Box;
  /** The lists on the first page, then on every page after it. */
  first: Columns;
  later: Columns;
  /** What is left under a small rack, for writing on. */
  spare: Box | null;
};

export const MARGIN = 10;
export const HEAD = 18;
const LATER_HEAD = 9;
const FOOT = 5;
const NAMES = 40;
/** How wide a full-size rack may be drawn, best first. A small cabinet with a few leads in it gets a bigger picture. */
export const WIDTHS = [150, 120, 92];
const NARROWEST_COLUMN = 62;
const COLUMN_GAP = 5;

function columnsIn(x: number, y: number, width: number, height: number): Columns {
  const columns = Math.max(1, Math.floor((width + COLUMN_GAP) / (NARROWEST_COLUMN + COLUMN_GAP)));
  return { x, y, height, columns, gap: COLUMN_GAP, width: (width - (columns - 1) * COLUMN_GAP) / columns };
}

export function planRack(rack: Pick<Rack, 'units' | 'inches'>, paper: Size, widest: number): RackPlan {
  const top = MARGIN + HEAD + 5;
  const height = paper.height - MARGIN - FOOT - top;
  const real = { width: RACK_WIDTH[rack.inches] + 2 * FRAME.side, height: rack.units * RACK_UNIT + 2 * FRAME.end };
  const scale = Math.min(height / real.height, widest / (RACK_WIDTH[19] + 2 * FRAME.side));
  const drawing = { x: MARGIN, y: top, width: real.width * scale, height: real.height * scale, scale };
  const names = { x: MARGIN + drawing.width, y: top, width: NAMES, height: drawing.height };
  const x = names.x + names.width + 6;
  const under = top + drawing.height + 8;
  const left = top + height - under;
  return {
    drawing, names,
    first: columnsIn(x, top, paper.width - MARGIN - x, height),
    later: columnsIn(MARGIN, MARGIN + LATER_HEAD + 4, paper.width - 2 * MARGIN, paper.height - 2 * MARGIN - FOOT - LATER_HEAD - 4),
    spare: left >= 26 ? { x: MARGIN, y: under, width: names.x + names.width - MARGIN, height: left } : null,
  };
}

/** The part of a page to the right of its last list, when nothing is printed there. */
export function besideLists(area: Columns, used: number): Box | null {
  if (used >= area.columns) return null;
  const from = used * (area.width + area.gap);
  return { x: area.x + from, y: area.y, width: area.columns * (area.width + area.gap) - area.gap - from, height: area.height };
}

/** How far down the drawing the middle of something is, from the top of the frame, in the drawing's own millimetres. `u` is the lowest unit it fills. */
export const middleOf = (rack: Pick<Rack, 'units'>, u: number, high: number): number => FRAME.end + (rack.units - u + 1 - high / 2) * RACK_UNIT;
