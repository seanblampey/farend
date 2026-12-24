import { describe, expect, it } from 'vitest';
import { length, tightest } from './curve.ts';
import { hang } from './hands.ts';
import { distance, type V3 } from './vec.ts';

describe('a cable in the hand', () => {
  const from: V3 = [0, 500, 700];
  const apart: V3[] = [[260, 620, 700], [-420, 300, 700], [900, 1100, 700], [110, 500, 700]];
  /** Neighbours in a row, one above the other in the same switch, and the next unit up or down. */
  const close: V3[] = [[17, 500, 700], [0, 486, 700], [0, 514, 700], [40, 500, 700], [0, 455, 700], [0, 590, 700], [30, 410, 700], [60, 410, 700]];
  const ends = (line: V3[], to: V3): void => {
    expect(distance(line[0], from)).toBeLessThan(0.01);
    expect(distance(line[line.length - 1], to)).toBeLessThan(0.01);
  };

  it('runs from the jack to the pointer, and hangs below both when there is room', () => {
    for (const to of apart) {
      const line = hang(from, 1, to, 0);
      ends(line, to);
      expect(Math.min(...line.map((p) => p[1]))).toBeLessThan(Math.min(from[1], to[1]) - 20);
    }
  });
  it('loops out into the room between jacks that are close together', () => {
    for (const to of close) {
      const line = hang(from, 1, to, 1);
      ends(line, to);
      expect(Math.max(...line.map((p) => p[2]))).toBeGreaterThan(from[2] + 45);
    }
  });
  it('comes straight out of a jack before it bends, whichever way the jack looks', () => {
    for (const out of [1, -1] as const) {
      const line = hang(from, out, [260, 620, 700], out);
      const next = line.find((p) => distance(p, from) > 5)!;
      expect(out * (next[2] - from[2])).toBeGreaterThan(4);
      const before = [...line].reverse().find((p) => distance(p, [260, 620, 700]) > 5)!;
      expect(out * (before[2] - 700)).toBeGreaterThan(4);
    }
  });
  it('never kinks, and never hangs in a great loop however far it is pulled', () => {
    for (const to of [...apart, ...close]) for (const end of [0, 1] as const) {
      const line = hang(from, 1, to, end);
      // The lead is 6 mm thick, so a bend of 5 mm to its middle is still a bend and not a fold.
      expect(tightest(line)).toBeGreaterThan(5);
      expect(length(line)).toBeLessThan(distance(from, to) * 1.6 + 160);
    }
  });
});
