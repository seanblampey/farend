import { describe, expect, it } from 'vitest';
import { box, inside, passes, seeded, type V3 } from './vec.ts';

describe('whether a straight piece goes through a box', () => {
  const b = box([0, 0, 0], [10, 4, 2]);
  it('says so for one that goes in, goes through, or lies inside', () => {
    expect(passes(b, [5, 2, 9], [5, 2, 1])).toBe(true);
    expect(passes(b, [-9, 2, 1], [30, 2, 1])).toBe(true);
    expect(passes(b, [4, 1, 1], [6, 3, 1])).toBe(true);
    // Cutting a corner.
    expect(passes(b, [-1, 3, 1], [2, 6, 1])).toBe(true);
  });
  it('says no for one that stops short, goes past, or misses the corner', () => {
    expect(passes(b, [5, 2, 9], [5, 2, 3])).toBe(false);
    expect(passes(b, [-9, 5, 1], [30, 5, 1])).toBe(false);
    expect(passes(b, [-3, 3, 1], [2, 8, 1])).toBe(false);
  });
  it('agrees with looking at every point along it', () => {
    const r = seeded('pieces');
    const any = (): V3 => [r() * 24 - 7, r() * 14 - 5, r() * 10 - 4];
    let through = 0;
    for (let i = 0; i < 3000; i++) {
      const [p, q] = [any(), any()];
      const steps = Array.from({ length: 401 }, (_, k): V3 => [0, 1, 2].map((a) => p[a] + ((q[a] - p[a]) * k) / 400) as V3);
      // Points a hair either side of the skin are let off, because the steps can jump over a corner.
      const deep = steps.some((s) => inside(box([0.1, 0.1, 0.1], [9.9, 3.9, 1.9]), s));
      const near = steps.some((s) => inside(box([-0.1, -0.1, -0.1], [10.1, 4.1, 2.1]), s));
      if (deep) { expect(passes(b, p, q)).toBe(true); through++; }
      if (!near) expect(passes(b, p, q)).toBe(false);
    }
    expect(through).toBeGreaterThan(300);
  });
});
