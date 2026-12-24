// The names beside a flat rack. The drawing is as large as the room it gets, and these keep a size people can read.
import { RACK_UNIT } from '../../shared/make.ts';

/** In pixels, for letters of the usual size: a name, and the line under it. */
const [NAME, MORE] = [13, 12];
/** How far apart lines are, against the size of their letters. */
const LINE = 1.2;
/** Pixels to a millimetre at the very most. Any more, and a small rack would look like a large one. */
const LARGEST = 1.15;

/** All of it in millimetres of the drawing. */
export type Beside = {
  /** How wide the names' side of the drawing is. */
  wide: number;
  name: number;
  /** The letters of the line under each name, or 0 where there is only room for the name. */
  more: number;
  /** The least there is from the middle of one name to the middle of the next. */
  step: number;
};

type Room = {
  /** How wide the whole drawing is on the page, and what a `rem` comes to there. Both in pixels. */
  px: number;
  rem: number;
  /** The rack in millimetres, as wide as it is with its posts and as tall as it is inside. */
  rack: number;
  tall: number;
  /** How many names there are. */
  count: number;
};

export function roomBeside({ px, rem, rack, tall, count }: Room): Beside {
  const letters = rem / 16;
  const column = Math.min(Math.max(px * 0.33, 118 * letters), px * 0.45);
  /** Millimetres to a pixel. */
  const mm = Math.max(rack / (px - column), 1 / LARGEST);
  const each = tall / Math.max(1, count);
  const both = (NAME + MORE) * letters * LINE * mm;
  // Two lines have to fit beside a single unit, or names would drift away from what they belong to.
  const isRoomy = both <= Math.min(RACK_UNIT, each);
  const name = Math.min(NAME * letters * mm, each / LINE);
  return { wide: px * mm - rack, name, more: isRoomy ? MORE * letters * mm : 0, step: isRoomy ? both : name * LINE };
}
