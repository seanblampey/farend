import { describe, expect, it } from 'vitest';
import { pushApart, type Strand } from './apart.ts';
import { distance, type V3 } from './vec.ts';

const straight = (a: V3, b: V3, n = 40): V3[] => Array.from({ length: n + 1 }, (_, i) => [0, 1, 2].map((k) => a[k] + ((b[k] - a[k]) * i) / n) as V3);
/** How near two lines come to each other, looked at closely. */
function gap(a: V3[], b: V3[]): number {
  const fine = (l: V3[]): V3[] => l.flatMap((p, i) => (i ? straight(l[i - 1], p, 8) : []));
  const [p, q] = [fine(a), fine(b)];
  let least = Infinity;
  for (const x of p) for (const y of q) least = Math.min(least, distance(x, y));
  return least;
}

describe('pushing cables apart', () => {
  const cross: Strand[] = [{ line: straight([-150, 0, 0], [150, 0, 0]), half: 3 }, { line: straight([0, -150, 0.5], [0, 150, 0.5]), half: 3 }];
  it('makes cables that cross lie over each other', () => {
    expect(gap(cross[0].line, cross[1].line)).toBeLessThan(1);
    const [a, b] = pushApart(cross);
    expect(gap(a, b)).toBeGreaterThan(5.4);
  });
  it('bends them gently rather than putting a dent in them, and leaves the ends where they were', () => {
    const [a] = pushApart(cross);
    expect(a[0]).toEqual(cross[0].line[0]);
    expect(a[a.length - 1]).toEqual(cross[0].line[40]);
    for (let i = 1; i + 1 < a.length; i++) expect(Math.abs(a[i - 1][2] + a[i + 1][2] - 2 * a[i][2])).toBeLessThan(1.6);
  });
  it('sorts out cables that lie in exactly the same place', () => {
    const line = straight([0, 0, 0], [300, 0, 0]);
    const [a, b] = pushApart([{ line, half: 3 }, { line: line.map((p) => [...p] as V3), half: 3 }]);
    expect(distance(a[20], b[20])).toBeGreaterThan(5);
  });
  it('leaves a tidy bundle alone', () => {
    const bundle: Strand[] = [0, 7, 14].map((x) => ({ line: straight([x, 0, 0], [x, 400, 0]), half: 3 }));
    expect(pushApart(bundle)).toEqual(bundle.map((s) => s.line));
  });
  it('bends a cable round something that never moves, which stays exactly where it was', () => {
    const rod: Strand = { line: cross[1].line, half: 2, still: true };
    const [a, b] = pushApart([cross[0], rod]);
    expect(gap(a, rod.line)).toBeGreaterThan(4.6);
    expect(b).toEqual(rod.line);
  });
  it('does the same thing every time', () => expect(pushApart(cross)).toEqual(pushApart(cross)));
});
