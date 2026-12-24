import { describe, expect, it } from 'vitest';
import { fitPages, flow, paginate, runsOf, type Block } from './flow.ts';

const list = (key: string, rows: number, foot = 0): Block => ({ key, head: 1, rows, foot });
const said = (columns: ReturnType<typeof flow>): string[][] => columns.map((c) => c.map((p) => `${p.key} ${p.from}-${p.to}${p.continued ? ' again' : ''}${p.foot ? '' : ' more'}`));

describe('flow', () => {
  it('stacks short lists in one column', () => {
    expect(said(flow([list('a', 3), list('b', 4)], () => 20))).toEqual([['a 0-3', 'b 0-4']]);
  });
  it('carries a long list on into the next column, under its title again', () => {
    expect(said(flow([list('a', 24)], () => 11))).toEqual([['a 0-10 more'], ['a 10-20 again more'], ['a 20-24 again']]);
  });
  it('never leaves a title or a single row on its own', () => {
    // Five rows left: the title and four rows would fit, but that would leave one row by itself in the next column.
    expect(said(flow([list('a', 4), list('b', 5)], () => 10.7))).toEqual([['a 0-4', 'b 0-3 more'], ['b 3-5 again']]);
    // Room for the title and one row is not enough to start.
    expect(said(flow([list('a', 4), list('b', 5)], () => 7.7))).toEqual([['a 0-4'], ['b 0-5']]);
  });
  it('keeps the last line with the end of its list', () => {
    expect(said(flow([list('a', 9, 1)], () => 10))).toEqual([['a 0-7 more'], ['a 7-9 again']]);
    expect(said(flow([list('a', 8, 1)], () => 10))).toEqual([['a 0-8']]);
  });
  it('shows every row exactly once whatever the heights', () => {
    for (let height = 4; height < 40; height += 1.3) {
      const blocks = [list('a', 52, 2), list('b', 1), list('c', 0, 1), list('d', 24, 1), list('e', 3)];
      const columns = flow(blocks, (i) => (i < 2 ? height : height + 3));
      for (const b of blocks) {
        const pieces = columns.flat().filter((p) => p.key === b.key);
        expect(pieces.length).toBeGreaterThan(0);
        expect(pieces.flatMap((p) => Array.from({ length: p.to - p.from }, (_, i) => p.from + i))).toEqual(Array.from({ length: b.rows }, (_, i) => i));
        expect(pieces.filter((p) => p.foot)).toHaveLength(1);
        expect(pieces.at(-1)?.foot).toBe(true);
      }
    }
  });
});

describe('rows that need more than one line', () => {
  /** Row i is `heights[i]` rows tall. */
  const uneven = (key: string, heights: number[], foot = 0): Block => ({ key, head: 1, rows: heights.length, foot, tall: (i) => heights[i] });
  it('take the room they need', () => {
    expect(said(flow([uneven('a', [1, 1.6, 1, 1.6, 1, 1])], () => 6.2))).toEqual([['a 0-4 more'], ['a 4-6 again']]);
    expect(said(flow([uneven('a', [1, 1, 1, 1, 1, 1])], () => 6.2))).toEqual([['a 0-4 more'], ['a 4-6 again']]); // two stay together
    expect(said(flow([uneven('a', [1.6, 1.6, 1.6, 1.6, 1, 1])], () => 6.2))).toEqual([['a 0-3 more'], ['a 3-6 again']]);
  });
  it('can be shorter in the wider columns of a later page', () => {
    const b: Block = { key: 'a', head: 1, rows: 8, foot: 0, tall: (_, column) => (column === 0 ? 2 : 1) };
    expect(said(flow([b], () => 7))).toEqual([['a 0-3 more'], ['a 3-8 again']]);
  });
  it('never run over the end of a column, and every one of them shows once', () => {
    for (let seed = 1; seed < 60; seed++) {
      let n = seed * 7919;
      const dice = () => (n = (n * 48271) % 2147483647) / 2147483647;
      const heights = [30, 1, 12, 5].map((rows) => Array.from({ length: rows }, () => 1 + Math.floor(dice() * 3) * 0.64));
      const blocks = heights.map((h, i) => uneven(`${i}`, h, dice() < 0.5 ? 0.86 : 0));
      const height = 8 + dice() * 20;
      const columns = flow(blocks, () => height);
      for (const c of columns) {
        const used = c.reduce((sum, p, i) => sum + (i ? 0.7 : 0) + 1 + heights[Number(p.key)].slice(p.from, p.to).reduce((a, x) => a + x, 0) + (p.foot ? blocks[Number(p.key)].foot : 0), 0);
        expect(used, `seed ${seed}`).toBeLessThanOrEqual(height + 0.01);
      }
      for (const b of blocks) expect(columns.flat().filter((p) => p.key === b.key).flatMap((p) => Array.from({ length: p.to - p.from }, (_, i) => p.from + i))).toEqual(Array.from({ length: b.rows }, (_, i) => i));
    }
  });
});

describe('pages', () => {
  it('gives the first page fewer columns', () => {
    expect(paginate([1, 2, 3, 4, 5, 6, 7], 2, 4)).toEqual([[1, 2], [3, 4, 5, 6], [7]]);
    expect(paginate([1], 2, 4)).toEqual([[1]]);
  });
  it('uses the tallest rows that keep to the fewest pages', () => {
    const area = { height: 100, columns: 2 };
    expect(fitPages(() => [list('a', 30)], area, area, [5, 4, 3]).row).toBe(5);
    const tight = fitPages(() => [list('a', 45)], area, area, [5, 4, 3]);
    expect(tight.row).toBe(4);
    expect(tight.pages).toHaveLength(1);
    // Too long for one page at any height, so there is nothing to gain from squeezing.
    expect(fitPages(() => [list('a', 70)], area, area, [5, 4, 3]).row).toBe(5);
  });
});

describe('runsOf', () => {
  it('runs numbers together', () => {
    expect(runsOf(['4', '7', '8', '15', '16', '17', '18'])).toBe('4, 7, 8, 15 to 18');
    expect(runsOf(['SFP+ 1', 'SFP+ 2', 'SFP+ 3'])).toBe('SFP+ 1 to SFP+ 3');
    expect(runsOf(['WAN', 'DMZ', '1', '2'])).toBe('WAN, DMZ, 1, 2');
    expect(runsOf([])).toBe('');
  });
});
