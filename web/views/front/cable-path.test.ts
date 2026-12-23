import { describe, expect, it } from 'vitest';
import { atDepth, cablePath } from './cable-path.ts';

const path = cablePath([{ x: 900, y: 0 }, { x: 900, y: 600 }, { x: 40, y: 900 }, { x: 40, y: 2000 }]);

describe('the cable down the front page', () => {
  it('goes through every point it was given', () => {
    for (const [x, y] of [[900, 0], [900, 600], [40, 900], [40, 2000]]) expect(path.steps.some((p) => Math.hypot(p.x - x, p.y - y) < 0.01)).toBe(true);
  });
  it('only ever goes down, so the plug never backs up while scrolling', () => {
    for (let i = 1; i < path.steps.length; i++) expect(path.steps[i].y).toBeGreaterThanOrEqual(path.steps[i - 1].y);
  });
  it('measures straight runs exactly', () => expect(cablePath([{ x: 5, y: 10 }, { x: 5, y: 510 }]).length).toBeCloseTo(500, 5));
  it('finds the plug at any depth', () => {
    expect(atDepth(path, -50)).toMatchObject({ x: 900, y: 0, at: 0 });
    expect(atDepth(path, 9999)).toMatchObject({ x: 40, y: 2000, at: path.length });
    const p = atDepth(path, 750);
    expect(p.y).toBeCloseTo(750, 5);
    expect(p.x).toBeGreaterThan(40);
    expect(p.x).toBeLessThan(900);
  });
  it('has nothing to draw with fewer than two points', () => expect(cablePath([{ x: 1, y: 1 }]).d).toBe(''));
});
