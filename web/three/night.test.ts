import { describe, expect, it } from 'vitest';
import { edgeLight } from './night.ts';

describe('lit edges', () => {
  it('are at full strength up close, fainter as the racks get smaller, and never gone', () => {
    const sizes = [0.02, 0.2, 0.35, 0.5, 2, 10].map(edgeLight);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(sizes.at(-1)).toBe(1);
    expect(sizes[0]).toBeGreaterThan(0.2);
    // A phone against a desktop.
    expect(sizes[1]).toBeLessThan(sizes[3] / 2);
  });
});
