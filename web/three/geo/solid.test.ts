import { describe, expect, it } from 'vitest';
import type { Rect } from '../../draw/faces.ts';
import { insideOut } from './inside-out.ts';
import { Solid, cutHoles } from './solid.ts';

const area = (r: Rect) => (r.x1 - r.x0) * (r.y1 - r.y0);
const total = (rs: Rect[]) => rs.reduce((s, r) => s + area(r), 0);

describe('cutting holes', () => {
  const plate = { x0: 0, y0: 0, x1: 100, y1: 40 };
  const holes = [{ x0: 10, y0: 10, x1: 20, y1: 20 }, { x0: 30, y0: 10, x1: 40, y1: 20 }, { x0: 30, y0: 25, x1: 40, y1: 35 }];
  it('leaves exactly the plate minus the holes', () => {
    const left = cutHoles(plate, holes);
    expect(total(left)).toBeCloseTo(area(plate) - total(holes));
    for (const r of left) for (const h of holes) expect(r.x1 <= h.x0 || r.x0 >= h.x1 || r.y1 <= h.y0 || r.y0 >= h.y1).toBe(true);
  });
  it('ignores holes outside the plate and copes with ones over the edge', () => {
    expect(total(cutHoles(plate, [{ x0: 200, y0: 0, x1: 210, y1: 10 }]))).toBeCloseTo(4000);
    expect(total(cutHoles(plate, [{ x0: 90, y0: -5, x1: 120, y1: 45 }]))).toBeCloseTo(3600);
  });
});

describe('shapes', () => {
  it('are never inside out', () => {
    expect(insideOut(new Solid().box([0, 0, 0], [30, 20, 10], { bevel: 1 }).geometry())).toBe(0);
    expect(insideOut(new Solid().from([5, 5, 5], -1).box([0, 0, 0], [30, 20, 10], { bevel: 1, skip: ['front'] }).geometry())).toBe(0);
    expect(insideOut(new Solid().sheet({ x0: 0, y0: 0, x1: 9, y1: 9 }, 2, -1, [{ x0: 2, y0: 2, x1: 4, y1: 4 }]).geometry())).toBe(0);
    expect(insideOut(new Solid().well({ x0: 0, y0: 0, x1: 9, y1: 9 }, 0, -5).geometry())).toBe(0);
    expect(insideOut(new Solid().loft([{ z: 0, w: 10, h: 6, square: 6 }, { z: 5, w: 10, h: 6, square: 4 }, { z: 9, w: 5, h: 5 }], 12, { start: true, end: true }).geometry())).toBe(0);
    expect(insideOut(new Solid().bar([[0, 0, 0], [0, 10, 0], [10, 15, 0], [20, 10, 4]], 2).geometry())).toBe(0);
    expect(insideOut(new Solid().bar([[0, 0, 0], [0, 10, 0], [10, 10, 0], [10, 0, 0]], 1, 6, true).geometry())).toBe(0);
  });
  it('stay the right way round with rounded corners, with and without holes', () => {
    const r = { x0: -40, y0: 0, x1: 40, y1: 30 };
    for (const turn of [1, -1] as const) {
      expect(insideOut(new Solid().from([3, 4, 5], turn).roundBox(r, -100, 2, { radius: 4, bevel: 1 }).geometry())).toBe(0);
      expect(insideOut(new Solid().from([3, 4, 5], turn).roundBox(r, -100, 2, { radius: 4, bevel: 1, front: [{ x0: -10, y0: 8, x1: 10, y1: 20 }], back: false }).geometry())).toBe(0);
    }
    expect(insideOut(new Solid().roundBox(r, 0, 0.3, { radius: 1, bevel: 0 }).geometry())).toBe(0);
    expect(insideOut(new Solid().shaft([[-5, -3], [5, -3], [5, 3], [2, 3], [2, 5], [-2, 5], [-2, 3], [-5, 3]], 0, -8, [{ x0: -5, y0: -3, x1: 5, y1: 3 }]).geometry())).toBe(0);
  });
  it('carry the number of the thing they belong to', () => {
    const g = new Solid().of(7).box([0, 0, 0], [1, 1, 1]).of(9).sheet({ x0: 0, y0: 0, x1: 1, y1: 1 }, 0).geometry();
    const ids = [...(g.getAttribute('aObj').array as Float32Array)];
    expect(new Set(ids)).toEqual(new Set([7, 9]));
  });
});
