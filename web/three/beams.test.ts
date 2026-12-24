import { describe, expect, it } from 'vitest';
import { beamsFor, fitBeam, packTiles } from './beams.ts';
import { ROOM } from './palette.ts';
import { corners, dot, length, type V3 } from './vec.ts';

const on = (n: V3, beams: ReturnType<typeof beamsFor>): number => beams.reduce((s, b) => s + Math.max(0, dot(n, b.way)) * b.light[1], 0);

describe('daylight', () => {
  const beams = beamsFor(ROOM.light, { window: 10, dome: 14 });
  it('lights a surface facing the room by the amount asked for', () => {
    expect(on([0, 0, 1], beams)).toBeCloseTo(ROOM.light.window[1] + ROOM.light.dome[1], 5);
  });
  it('comes from above and from the left, and leaves nothing pitch black', () => {
    expect(on([0, 1, 0], beams)).toBeGreaterThan(on([0, 0, 1], beams) * 0.95);
    expect(on([-1, 0, 0], beams)).toBeGreaterThan(on([1, 0, 0], beams) * 1.3);
    for (const n of [[1, 0, 0], [0, -1, 0], [0, 0, -1]] as V3[]) expect(on(n, beams)).toBeGreaterThan(0.03);
    for (const b of beams) expect(length(b.way)).toBeCloseTo(1, 5);
  });
});

describe('softening the light while a picture settles', () => {
  const count = { window: 10, dome: 14 };
  const middle = beamsFor(ROOM.light, count);
  const turned = (n: number): ReturnType<typeof beamsFor> => beamsFor(ROOM.light, count, undefined, middle.map(() => n));
  it('moves each beam a little, and never makes the room brighter or darker', () => {
    expect(turned(0)).toEqual(middle);
    for (let n = 1; n < 20; n++) {
      const now = turned(n);
      expect(on([0, 0, 1], now)).toBeCloseTo(ROOM.light.window[1] + ROOM.light.dome[1], 5);
      now.forEach((b, i) => { expect(length(b.way)).toBeCloseTo(1, 5); expect(dot(b.way, middle[i].way)).toBeGreaterThan(b.window ? 0.99 : 0.83); });
    }
  });
  it('spreads evenly round where each beam started', () => {
    const mean: V3 = [0, 0, 0];
    for (let n = 1; n <= 64; n++) turned(n)[0].way.forEach((v, k) => { mean[k] += v / 64; });
    expect(dot(mean, middle[0].way) / length(mean)).toBeGreaterThan(0.9999);
  });
});

describe('shadow pictures', () => {
  it('see the whole scene from every direction', () => {
    const scene = { min: [-700, 0, 0] as V3, max: [700, 1300, 1000] as V3 };
    for (const b of beamsFor(ROOM.light, { window: 6, dome: 8 })) {
      const f = fitBeam(b.way, scene);
      expect(Math.abs(dot(f.right, f.up))).toBeLessThan(1e-9);
      for (const p of corners(scene)) [f.right, f.up, f.way].forEach((axis, i) => {
        expect(dot(p, axis)).toBeGreaterThanOrEqual(f.min[i] - 1e-6);
        expect(dot(p, axis)).toBeLessThanOrEqual(f.max[i] + 1e-6);
      });
    }
  });
  it('fit on one sheet without overlapping', () => {
    for (const count of [{ window: 10, dome: 14 }, { window: 6, dome: 6 }, { window: 1, dome: 0 }]) {
      const { tiles, width, height } = packTiles(beamsFor(ROOM.light, { window: count.window, dome: Math.max(1, count.dome) }), 512);
      tiles.forEach((a, i) => {
        expect(a.x + a.size).toBeLessThanOrEqual(width);
        expect(a.y + a.size).toBeLessThanOrEqual(height);
        for (const b of tiles.slice(i + 1)) expect(a.x + a.size <= b.x || b.x + b.size <= a.x || a.y + a.size <= b.y || b.y + b.size <= a.y).toBe(true);
      });
    }
  });
});
