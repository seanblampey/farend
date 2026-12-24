// Daylight, made of a few beams: a soft window up and to the left, and the glow of a pale room all round.
// Pure sums; lighting.ts turns them into shadows on the graphics card.
import type { RoomLook } from './palette.ts';
import { corners, cross, dot, mix, smooth, unit, type Box, type V3 } from './vec.ts';

/** `way` points at where the light comes from. `light` is for a surface facing straight at it. */
export type Beam = { way: V3; light: V3; window: boolean };

/** Left of the camera, about 42 degrees up. */
export const WINDOW: V3 = unit([-0.34, 0.68, 0.72]);
const FRONT: V3 = [0, 0, 1];
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** How bright the room looks in a direction: ceiling brighter than floor. */
const roomGlow = (d: V3): number => mix(0.34, 1, smooth(-0.5, 0.95, d[1]));
/** The lowest direction the room itself glows from. */
const LOWEST = -0.45;

/** Points spread evenly over a soft-edged window. */
function windowBeams(count: number, spread: number): V3[] {
  const side = unit(cross([0, 1, 0], WINDOW));
  const up = cross(WINDOW, side);
  return Array.from({ length: count }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / count) * spread;
    const a = i * GOLDEN + 0.6;
    const [x, y] = [Math.cos(a) * r * 1.25, Math.sin(a) * r];
    return unit([WINDOW[0] + side[0] * x + up[0] * y, WINDOW[1] + side[1] * x + up[1] * y, WINDOW[2] + side[2] * x + up[2] * y]);
  });
}
/** Directions spread evenly over everything above `lowest`. */
function domeBeams(count: number, lowest: number): V3[] {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - ((i + 0.5) / count) * (1 - lowest);
    const r = Math.sqrt(1 - y * y);
    const a = i * GOLDEN + 1.1;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
}

/** Moves a beam inside the patch of window or room it stands for, `size` across. `n` 0 is the middle, and the rest spread evenly over the patch. */
function shift(way: V3, size: number, n: number): V3 {
  if (!n) return way;
  const side = unit(cross(Math.abs(way[1]) > 0.98 ? [0, 0, -1] : [0, 1, 0], way));
  const up = cross(way, side);
  const [x, y] = [0.7548777, 0.5698403].map((k) => (((n * k + 0.5) % 1) - 0.5) * size);
  return unit([way[0] + side[0] * x + up[0] * y, way[1] + side[1] * x + up[1] * y, way[2] + side[2] * x + up[2] * y]);
}

/**
 * The beams for a room, balanced so that something white facing the room is lit by exactly `window` plus `dome`.
 * `spread` is how wide the window looks from the rack: wider makes softer shadows, and needs more beams.
 * `turns` says how often each beam has been moved. Averaging pictures lit from many slightly different places makes shadows truly soft.
 */
export function beamsFor(look: Pick<RoomLook, 'window' | 'dome'>, count: { window: number; dome: number }, spread = 0.21, turns: readonly number[] = []): Beam[] {
  const share = (ways: V3[], strength: number[], total: readonly number[], window: boolean): Beam[] => {
    const facing = ways.reduce((s, d, i) => s + Math.max(0, dot(d, FRONT)) * strength[i], 0);
    return ways.map((way, i) => ({ way, window, light: [0, 1, 2].map((c) => (total[c] * strength[i]) / facing) as V3 }));
  };
  const [pane, patch] = [Math.sqrt((Math.PI * 1.25 * spread * spread) / count.window), Math.sqrt((2 * Math.PI * (1 - LOWEST)) / count.dome)];
  const w = windowBeams(count.window, spread).map((way, i) => shift(way, pane, turns[i] ?? 0));
  const d = domeBeams(count.dome, LOWEST).map((way, i) => shift(way, patch, turns[count.window + i] ?? 0));
  return [...share(w, w.map(() => 1), look.window, true), ...share(d, d.map(roomGlow), look.dome, false)];
}

/** How a beam sees the scene: directions across, up and along it, and how far the scene reaches each way. */
export type BeamFit = { right: V3; up: V3; way: V3; min: V3; max: V3 };
export function fitBeam(way: V3, scene: Box): BeamFit {
  const right = unit(cross(Math.abs(way[1]) > 0.98 ? [0, 0, -1] : [0, 1, 0], way));
  const up = cross(way, right);
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of corners(scene)) [right, up, way].forEach((axis, i) => {
    const v = dot(p, axis);
    min[i] = Math.min(min[i], v); max[i] = Math.max(max[i], v);
  });
  return { right, up, way, min, max };
}

export type Tile = { x: number; y: number; size: number };
/** Packs one square picture per beam into a single sheet: big squares for the window, half-size ones for the room's glow. */
export function packTiles(beams: Pick<Beam, 'window'>[], size: number): { tiles: Tile[]; width: number; height: number } {
  const big = beams.filter((b) => b.window).length;
  const small = beams.length - big;
  const across = Math.max(2, Math.ceil(Math.sqrt(big + small / 4)));
  const bigRows = Math.ceil(big / across);
  let [b, s] = [0, 0];
  const spareBig = bigRows * across - big; // empty big squares hold four small ones each
  const half = size / 2;
  const tiles = beams.map((beam): Tile => {
    if (beam.window) { const i = b++; return { x: (i % across) * size, y: Math.floor(i / across) * size, size }; }
    const i = s++;
    if (i < spareBig * 4) {
      const cell = big + Math.floor(i / 4);
      return { x: (cell % across) * size + (i % 2) * half, y: Math.floor(cell / across) * size + (Math.floor(i / 2) % 2) * half, size: half };
    }
    const j = i - spareBig * 4;
    return { x: (j % (across * 2)) * half, y: bigRows * size + Math.floor(j / (across * 2)) * half, size: half };
  });
  return { tiles, width: across * size, height: Math.max(...tiles.map((t) => t.y + t.size)) };
}
