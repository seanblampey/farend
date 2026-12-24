// Where everything goes on a rack sheet, in millimetres. The rack stands on the left with a name beside each thing in it, and its ports are
// listed on the right.
import { lookup } from '../../../../shared/lookup.ts';
import { RACK_UNIT, RACK_WIDTH } from '../../../../shared/make.ts';
import type { Device, Rack, Site } from '../../../../shared/schema.ts';
import { isRackBit } from '../../../../shared/words.ts';
import { FRAME } from '../../../draw/RackDrawing.tsx';
import { widthOf } from '../labels/fit.ts';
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
/** The names beside the rack: the size of their type, how much wider they are than the letters in `widthOf`, and where they start, past the line that points at the rack. */
export const NAME = { type: 2.85, least: 2.2, stretch: 1.17, from: 6.4 };
/** How wide a full-size rack may be drawn, best first. A small cabinet with a few leads in it gets a bigger picture. */
export const WIDTHS = [150, 120, 92];
const NARROWEST_COLUMN = 62;
const COLUMN_GAP = 5;

function columnsIn(x: number, y: number, width: number, height: number): Columns {
  const columns = Math.max(1, Math.floor((width + COLUMN_GAP) / (NARROWEST_COLUMN + COLUMN_GAP)));
  return { x, y, height, columns, gap: COLUMN_GAP, width: (width - (columns - 1) * COLUMN_GAP) / columns };
}

/** What is worth a name beside the rack. Shelves and blank panels speak for themselves. */
export const namedIn = (site: Site, rackId: string): Device[] => (lookup(site).inRack.get(rackId) ?? []).filter((d) => !isRackBit(d.kind));
/** As much room beside the rack as its longest name needs, within reason. A very full rack has the unit on the same line. */
export function namesFor(site: Site, rack: Pick<Rack, 'id'>): number {
  const named = namedIn(site, rack.id);
  const longest = Math.max(0, ...named.map((d) => widthOf(d.name))) * NAME.type * NAME.stretch;
  return Math.min(48, Math.max(24, Math.ceil(NAME.from + longest + (named.length > 24 ? 5 : 0))));
}

export function planRack(rack: Pick<Rack, 'units' | 'inches'>, paper: Size, widest: number, beside = 40): RackPlan {
  const top = MARGIN + HEAD + 5;
  const height = paper.height - MARGIN - FOOT - top;
  const real = { width: RACK_WIDTH[rack.inches] + 2 * FRAME.side, height: rack.units * RACK_UNIT + 2 * FRAME.end };
  const scale = Math.min(height / real.height, widest / (RACK_WIDTH[19] + 2 * FRAME.side));
  const drawing = { x: MARGIN, y: top, width: real.width * scale, height: real.height * scale, scale };
  const names = { x: MARGIN + drawing.width, y: top, width: beside, height: drawing.height };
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
