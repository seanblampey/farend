// What the drawing has to know about where the map is on screen. It changes now and then, not on every frame, so React only draws when it does.
import type { Box } from '../plan/flat.ts';
import { holds, inSight, levelAt, type Level, type Size, type View } from './view.ts';

export type Sight = {
  level: Level;
  /** Roughly how far in it is, in steps, for fitting words that keep their size. */
  k: number;
  /** How much bigger names are than usual, so they stay readable a little further out. */
  type: number;
  /** The part of the map worth drawing: what is on screen and some way past it. */
  seen: Box;
};

const STEP = Math.log(1.06);
const LEAST_PX = 11.5;
const NAME_PX = 13.5;

/** How far in the drawing takes it to be, so that it isn't drawn again for every notch of the wheel. */
export const stepped = (k: number): number => Math.exp(Math.round(Math.log(k) / STEP) * STEP);

/** Gives back `was` itself when nothing has changed enough to matter. */
export function sightOf(v: View, room: Size, was: Sight | null): Sight {
  const level = levelAt(v.k);
  const k = stepped(v.k);
  const type = level === 'near' ? Math.max(1, Math.ceil((LEAST_PX / (NAME_PX * v.k)) * 50 - 0.01) / 50) : 1;
  const close = was !== null && was.seen.w * v.k < room.w * 3.4 && holds(was.seen, inSight(v, room, 0.08));
  const seen = close ? was.seen : inSight(v, room, 0.5);
  if (was && was.level === level && Math.abs(was.k - k) < 1e-9 && was.type === type && was.seen === seen) return was;
  return { level, k, type, seen };
}
