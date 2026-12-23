// Where the map is on screen. A point on the map lands on screen at `point * k + (x, y)`.
import type { Box } from '../plan/flat.ts';

export type View = { x: number; y: number; k: number };
export type Size = { w: number; h: number };
/** A map. A tall one is a long strip, for a phone. */
export type MapSize = Size & { shape?: 'wide' | 'tall' };
/** The edges of the screen that something else sits on: the bar, the side panel, the sheet on a phone. */
export type Pad = { top: number; right: number; bottom: number; left: number };

/**
 * How much there is to see. near: every thing by name. mid: a room and a count in place of each list.
 * far: a switch and a count in place of everything under it. Further out there is less on the map, never smaller words.
 */
export type Level = 'near' | 'mid' | 'far';
export const NEAR = 0.69;
export const MID = 0.36;
export const levelAt = (k: number): Level => (k >= NEAR ? 'near' : k >= MID ? 'mid' : 'far');

export const CLOSEST = 2.4;
const between = (lo: number, n: number, hi: number): number => Math.max(lo, Math.min(hi, n));

const free = (room: Size, pad: Pad): Size => ({ w: Math.max(80, room.w - pad.left - pad.right), h: Math.max(80, room.h - pad.top - pad.bottom) });
const scaleToFit = (box: Size, room: Size, pad: Pad): number => { const f = free(room, pad); return Math.min(f.w / Math.max(1, box.w), f.h / Math.max(1, box.h)); };

/** Puts the middle of a box in the middle of what is free of panels. */
export function centred(box: Box, k: number, room: Size, pad: Pad): View {
  const f = free(room, pad);
  return { k, x: pad.left + f.w / 2 - (box.x + box.w / 2) * k, y: pad.top + f.h / 2 - (box.y + box.h / 2) * k };
}

/** The least a long strip shrinks to: any smaller and nothing on it can be read. */
const LEAST_TALL = 0.1;
/** Far out, names stand to the right of a strip. It moves over by half of this to leave them room. */
const NAMES = 180;
/** The whole map at once, never bigger than `most`. A strip too long for that starts from its top. */
export function fitView(map: MapSize, room: Size, pad: Pad, most = 1): View {
  const fits = Math.min(most, scaleToFit(map, room, pad));
  const box = { x: 0, y: 0, w: map.w, h: map.h };
  if (map.shape !== 'tall') return centred(box, fits, room, pad);
  const k = Math.max(LEAST_TALL, fits);
  const v = centred(box, k, room, pad);
  return { k, x: levelAt(k) === 'far' ? Math.max(pad.left, v.x - NAMES / 2) : v.x, y: k > fits ? pad.top : v.y };
}

/** A map up to this much too big for the screen starts readable, with a little of it out of sight. */
const NEARLY_FITS = 0.5;
/** The least to start at on a phone, where every thing has to be big enough for a thumb as well. */
const IN_HAND = 0.79;
/** Where to start. On a phone that is the corner where the internet comes in, at a size a person can read. */
export function firstView(map: MapSize, room: Size, pad: Pad, phone: boolean): View {
  const fits = scaleToFit(map, room, pad);
  const small = map.w * map.h < 420_000;
  if (!phone && fits >= NEAR) return fitView(map, room, pad, small ? 1.15 : 1);
  if (!phone && fits < NEARLY_FITS) return fitView(map, room, pad);
  const k = phone ? between(IN_HAND, (room.w - pad.left - pad.right) / map.w, 1.06) : NEAR + 0.02;
  const middle = centred({ x: 0, y: 0, w: map.w, h: map.h }, k, room, pad);
  return { k, x: map.w * k <= free(room, pad).w ? middle.x : pad.left, y: map.h * k <= free(room, pad).h ? middle.y : pad.top };
}

/** Left round something that lies over the map. */
const ROUND = 12;
/** The map seen this way, lowered only as far as it takes to get everything in `marks` out from under `over`, which is somewhere on the screen. */
export function clearOf(over: Box, marks: Box[], pad: Pad, see: (pad: Pad) => View): View {
  const lowest = over.y + over.h + ROUND;
  for (let top = pad.top; top < lowest; top += ROUND) {
    const v = see({ ...pad, top });
    const under = { x: (over.x - ROUND - v.x) / v.k, y: (over.y - ROUND - v.y) / v.k, w: (over.w + 2 * ROUND) / v.k, h: (over.h + 2 * ROUND) / v.k };
    if (!marks.some((m) => touches(under, m))) return v;
  }
  return see({ ...pad, top: lowest });
}

/** How far out it is worth going: a little past seeing it all. */
export const furthest = (map: MapSize, room: Size, pad: Pad): number => Math.min(0.7, Math.max(map.shape === 'tall' ? LEAST_TALL : 0, scaleToFit(map, room, pad) * 0.8));

/** Zooms while the point under the pointer stays put. */
export function zoomAt(v: View, k: number, px: number, py: number): View {
  const by = k / v.k;
  return { k, x: px - (px - v.x) * by, y: py - (py - v.y) * by };
}

/** Left between what is brought into sight and the edge of the free part of the screen. */
const AIR = 16;
/** The least movement that brings a box into the free part of the screen. Nothing moves for a box that is all there already. */
export function showing(v: View, box: Box, room: Size, pad: Pad): View {
  const one = (at: number, size: number, from: number, to: number, shift: number): number => {
    const [a, b] = [at * v.k + shift, (at + size) * v.k + shift];
    if (a >= from - 0.5 && b <= to + 0.5) return shift;
    const spare = to - from - (b - a);
    if (spare < 0) return shift + from + AIR - a; // too big to fit: line up its start
    const air = Math.min(AIR, spare / 2);
    return a < from ? shift + from + air - a : shift + to - air - b;
  };
  return { k: v.k, x: one(box.x, box.w, pad.left, room.w - pad.right, v.x), y: one(box.y, box.h, pad.top, room.h - pad.bottom, v.y) };
}

/** How close to come to something that was chosen from further out. */
const CLOSE = 0.96;
/**
 * Brings the first of these boxes that can be read whole into sight, going a little further out if that is what it takes, but never
 * further than `least`. The last one is shown whatever its size. When it is all in sight already nothing moves.
 */
export function bringIn(v: View, boxes: Box[], room: Size, pad: Pad, least = NEAR): View {
  const reading = v.k >= NEAR;
  const from = reading ? v.k : CLOSE;
  const f = free(room, pad);
  const inFree = { x: (pad.left - v.x) / v.k, y: (pad.top - v.y) / v.k, w: f.w / v.k, h: f.h / v.k };
  for (const [i, b] of boxes.entries()) {
    if (reading && holds(inFree, b)) return v;
    const k = Math.min(from, (f.w - 2 * AIR) / Math.max(1, b.w), (f.h - 2 * AIR) / Math.max(1, b.h));
    if (k < least && i < boxes.length - 1) continue;
    const at = Math.max(least, k);
    return reading ? showing(at === v.k ? v : zoomAt(v, at, pad.left + f.w / 2, pad.top + f.h / 2), b, room, pad) : centred(b, at, room, pad);
  }
  return v;
}

/** Stops the map from being dragged right off the screen: a corner of it always stays in sight. */
export function keepIn(v: View, map: Size, room: Size, pad: Pad): View {
  const f = free(room, pad);
  const [mx, my] = [Math.min(160, f.w / 2), Math.min(120, f.h / 2)];
  return { k: v.k, x: between(pad.left + mx - map.w * v.k, v.x, room.w - pad.right - mx), y: between(pad.top + my - map.h * v.k, v.y, room.h - pad.bottom - my) };
}

/** Part of the way from one view to another. Zooming goes straight towards the point both views share. */
export function partWay(a: View, b: View, t: number): View {
  if (Math.abs(a.k - b.k) < 1e-6) return { k: b.k, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  const k = a.k * (b.k / a.k) ** t;
  const s = (k - a.k) / (b.k - a.k);
  return { k, x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
}

/** What part of the map is on screen, with some to spare on every side. */
export function inSight(v: View, room: Size, spare = 0): Box {
  const [sx, sy] = [room.w * spare, room.h * spare];
  return { x: (0 - v.x - sx) / v.k, y: (0 - v.y - sy) / v.k, w: (room.w + 2 * sx) / v.k, h: (room.h + 2 * sy) / v.k };
}
export const holds = (outer: Box, inner: Box): boolean => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
export const touches = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
