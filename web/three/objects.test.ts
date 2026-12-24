import { describe, expect, it } from 'vitest';
import { Objects } from './objects.ts';

/** Runs the easing for this many seconds, and says whether anything was still changing at the end. */
function run(o: Objects, seconds: number): boolean {
  let busy = false;
  for (let t = 0; t < seconds; t += 1 / 60) busy = o.step(1 / 60);
  return busy;
}

describe('how things look', () => {
  it('eases into grey and then stops, even when told the same thing again', () => {
    const o = new Objects();
    const n = o.id('device:a');
    o.set(n, 'quiet', 0.8);
    expect(o.get(n, 'quiet')).toBe(0);
    o.step(1 / 60);
    expect(o.get(n, 'quiet')).toBeGreaterThan(0);
    expect(o.get(n, 'quiet')).toBeLessThan(0.8);
    expect(run(o, 1.5)).toBe(false);
    expect(o.get(n, 'quiet')).toBeCloseTo(0.8);
    // A picture that never stops changing never settles and never lets the graphics card rest.
    o.set(n, 'quiet', 0.8);
    expect(o.step(1 / 60)).toBe(false);
  });
  it('changes marks and places at once, and anything at once when asked', () => {
    const o = new Objects();
    const n = o.id('device:a');
    o.set(n, 'mark', 2); o.set(n, 'x', 12.5); o.set(n, 'quiet', 1, true);
    expect([o.get(n, 'mark'), o.get(n, 'x'), o.get(n, 'quiet')]).toEqual([2, 12.5, 1]);
    expect(o.step(1 / 60)).toBe(false);
  });
  it('gives each thing its own number and keeps what it knows as it grows', () => {
    const o = new Objects();
    const first = o.id('cable:1');
    o.set(first, 'length', 400);
    const all = new Set(Array.from({ length: 900 }, (_, i) => o.id(`cable:${i + 1}`)));
    expect(all.size).toBe(900);
    expect(all.has(0)).toBe(false);
    expect(o.id('cable:1')).toBe(first);
    expect(o.get(first, 'length')).toBe(400);
    expect(o.get(o.id('cable:900'), 'night')).toBe(1);
  });
});
