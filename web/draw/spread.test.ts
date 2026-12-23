import { describe, expect, it } from 'vitest';
import { spreadOut } from './spread.ts';

const ys = (at: number[], gap = 10, top = 0, bottom = 100) => spreadOut(at.map((x) => ({ at: x })), gap, top, bottom).map((x) => x.y);

describe('spreadOut', () => {
  it('leaves labels alone when there is room', () => expect(ys([10, 40, 70])).toEqual([10, 40, 70]));
  it('pushes crowded labels apart, in order', () => expect(ys([40, 41, 42])).toEqual([40, 50, 60]));
  it('keeps a crowd at the bottom inside the drawing', () => expect(ys([95, 97, 99])).toEqual([80, 90, 100]));
  it('squeezes evenly when there are too many to fit', () => expect(ys(Array(21).fill(50))).toEqual(Array.from({ length: 21 }, (_, i) => i * 5)));
  it('copes with none and one', () => { expect(ys([])).toEqual([]); expect(ys([50])).toEqual([50]); });
});
