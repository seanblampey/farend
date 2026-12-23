import { expect, test } from 'vitest';
import { sightOf } from './sight.ts';

const room = { w: 1000, h: 600 };

test('stays the same while the map only moves a little', () => {
  const first = sightOf({ x: 0, y: 0, k: 1 }, room, null);
  expect(sightOf({ x: 120, y: -80, k: 1 }, room, first)).toBe(first);
  expect(sightOf({ x: 120, y: -80, k: 1.01 }, room, first)).toBe(first);
});

test('looks again before the edge of what was drawn comes on screen', () => {
  const first = sightOf({ x: 0, y: 0, k: 1 }, room, null);
  const next = sightOf({ x: -450, y: 0, k: 1 }, room, first);
  expect(next).not.toBe(first);
  expect(next.seen.x).toBe(450 - 500);
});

test('names get bigger on the map as it gets smaller, but only while they are shown', () => {
  expect(sightOf({ x: 0, y: 0, k: 1 }, room, null).type).toBe(1);
  expect(sightOf({ x: 0, y: 0, k: 0.75 }, room, null).type * 13.5 * 0.75).toBeGreaterThanOrEqual(11.5);
  expect(sightOf({ x: 0, y: 0, k: 0.5 }, room, null).type).toBe(1);
});

test('draws less of the map after zooming a long way in', () => {
  const out = sightOf({ x: 0, y: 0, k: 0.2 }, room, null);
  const close = sightOf({ x: 0, y: 0, k: 1 }, room, out);
  expect(close.seen.w).toBeLessThan(out.seen.w / 2);
});
