import { describe, expect, it } from 'vitest';
import { length, liven, loop, rounder, soften, thin, tightest, walk } from './curve.ts';
import { distance, dot, sub, unit, type V3 } from './vec.ts';

const corner: V3[] = [[0, 0, 0], [0, 0, 40], [0, -120, 40], [200, -120, 40]];

describe('the line of a cable', () => {
  it('keeps both ends and leaves its plug the way the plug points', () => {
    const line = soften(corner, 26);
    expect(distance(line[0], corner[0])).toBeLessThan(1e-4);
    expect(distance(line[line.length - 1], corner[3])).toBeLessThan(1e-4);
    expect(unit(sub(line[1], line[0]))[2]).toBeGreaterThan(0.999);
    expect(unit(sub(line[line.length - 1], line[line.length - 2]))[0]).toBeGreaterThan(0.999);
  });
  it('bends about as tightly as it is told to, and no more', () => {
    for (const spread of [20, 26, 32]) expect(tightest(soften(corner, spread))).toBeGreaterThan(spread * 0.8);
    // Even with only a short way out of the plug it never kinks.
    expect(tightest(soften([[0, 0, 0], [0, 0, 20], [0, -60, 20], [0, -60, 0]], 26))).toBeGreaterThan(14);
  });
  it('swings no more than a hair outside its corners, and leaves straight parts alone', () => {
    for (const p of soften(corner, 26)) { expect(p[0]).toBeGreaterThan(-3); expect(p[1]).toBeGreaterThan(-123); expect(p[2]).toBeLessThan(43); }
    for (const p of soften([[0, 0, 0], [0, 300, 0]], 26)) { expect(Math.abs(p[0])).toBeLessThan(1e-6); expect(Math.abs(p[2])).toBeLessThan(1e-6); }
  });
  it('is the same every time for the same cable, and different for the next one', () => {
    const line = soften(corner, 26);
    expect(liven(line, 'lead-1', 3)).toEqual(liven(line, 'lead-1', 3));
    expect(liven(line, 'lead-1', 3)).not.toEqual(liven(line, 'lead-2', 3));
    expect(liven(line, 'lead-1', 3)[0]).toEqual(line[0]);
  });
  it('can be drawn with fewer points without moving', () => {
    const line = soften([[0, 0, 0], [0, 900, 0], [300, 900, 0]], 20);
    const few = thin(line);
    expect(few.length).toBeLessThan(line.length / 3);
    expect(Math.abs(length(few) - length(line))).toBeLessThan(1);
  });
  it('stays round in a tight bend, however closely you look', () => {
    const R = 14;
    const arc = Array.from({ length: 11 }, (_, i): V3 => [Math.cos(i * 0.31) * R, Math.sin(i * 0.31) * R, 0]);
    const line = rounder(arc);
    expect(line.length).toBeGreaterThan(18);
    for (let i = 1; i < line.length; i++) {
      const middle = [0, 1, 2].map((k) => (line[i][k] + line[i - 1][k]) / 2);
      expect(R - Math.hypot(...middle), `piece ${i}`).toBeLessThan(0.1);
      expect(R - Math.hypot(...line[i]), `point ${i}`).toBeLessThan(0.1);
    }
    expect([line[0], line[line.length - 1]]).toEqual([arc[0], arc[10]]);
    const gentle = arc.map((p) => p.map((v) => v * 20) as V3).slice(0, 3).map((p, i): V3 => [i * 40, p[1] * 0.001, 0]);
    expect(rounder(gentle)).toEqual(gentle);
  });
  it('measures a bend the same however finely the line is drawn', () => {
    const line = soften(corner, 14);
    for (const fine of [rounder(line), rounder(line, 0.05), thin(rounder(line), 0.04, 90, 0.05)]) expect(Math.abs(tightest(fine) / tightest(line) - 1)).toBeLessThan(0.06);
  });
  it('has no corners that show, even in the tightest bends and after it is thinned out', () => {
    for (const R of [7, 9, 14, 26, 60]) {
      const steps = Math.max(2, Math.round((R * Math.PI) / 2 / 4));
      const bend = Array.from({ length: steps + 1 }, (_, i): V3 => { const a = ((i / steps) * Math.PI) / 2; return [R * Math.sin(a), R * (1 - Math.cos(a)), 0]; });
      const ten = Array.from({ length: 10 }, (_, i) => (i + 1) * 4);
      const line = thin(rounder([...ten.map((d): V3 => [d - 44, 0, 0]), ...bend, ...ten.map((d): V3 => [R, R + d, 0])]), 0.04, 90, 0.05);
      const turns = line.slice(1, -1).map((p, i) => (Math.acos(Math.min(1, dot(unit(sub(p, line[i])), unit(sub(line[i + 2], p))))) * 180) / Math.PI);
      expect(Math.max(...turns), `radius ${R}`).toBeLessThan(8);
      for (const p of line) if (p[0] >= 0 && p[1] <= R) expect(Math.abs(R - Math.hypot(p[0], p[1] - R)), `radius ${R}`).toBeLessThan(0.25);
      expect(line.length, `radius ${R}`).toBeLessThan(40);
    }
  });
  it('swings out in a round loop between neighbouring jacks, as far as there is room for', () => {
    // Side by side and one above the other, facing the room, and facing a wall that is close or very close behind.
    for (const [from, out] of [[634, 1], [120, -1], [48, -1], [31, -1]]) for (const to of [[14, 0], [0, 13.5], [36, 0]]) {
      const [a, b]: V3[] = [[30, 1254, from], [30 + to[0], 1254 + to[1], from]];
      for (const aside of [false, true]) {
        const line = loop(a, b, out, aside);
        const name = `${from} ${to.join()} ${aside}`;
        expect(distance(line[0], a) + distance(line.at(-1)!, b), name).toBeLessThan(1e-3);
        expect(tightest(line), name).toBeGreaterThan(from < 40 ? 7 : 11);
        for (const p of line) { expect(p[2], name).toBeGreaterThan(7); expect(p[2], name).toBeLessThan(from + (out > 0 ? 70 : 1)); }
      }
    }
  });
  it('walks evenly', () => {
    const w = walk([[0, 0, 0], [100, 0, 0], [100, 50, 0]], 10);
    expect(w).toHaveLength(16);
    for (let i = 1; i < 10; i++) expect(distance(w[i - 1], w[i])).toBeCloseTo(10, 6);
  });
});
