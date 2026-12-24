import { describe, expect, it } from 'vitest';
import type { SiteLive } from '../../../../shared/schema.ts';
import { capital } from '../../../../shared/words.ts';
import { everyChoices, everyWords, hasFallenBehind } from './watch.ts';

it('says how often the way people do', () => {
  expect([5, 30, 60, 90, 120, 720, 1440].map(everyWords)).toEqual(['every 5 minutes', 'every 30 minutes', 'every hour', 'every 90 minutes', 'every 2 hours', 'every 12 hours', 'once a day']);
  expect([capital('once a day'), capital('Friday at 4 pm'), capital('')]).toEqual(['Once a day', 'Friday at 4 pm', '']);
});

it('keeps an unusual setting among the choices', () => {
  expect(everyChoices(15)).toEqual([5, 10, 15, 30, 60, 120, 240, 720, 1440]);
  expect(everyChoices(45)).toEqual([5, 10, 15, 30, 45, 60, 120, 240, 720, 1440]);
});

describe('falling behind', () => {
  const now = Date.parse('2026-06-01T12:00:00.000Z');
  const live = (minutesAgo: number, on = true) => ({ watch: { on, every: 15, request: null }, lastScan: { finishedAt: new Date(now - minutesAgo * 60_000).toISOString() } }) as Pick<SiteLive, 'watch' | 'lastScan'>;
  it('is noticed after two missed looks and a bit', () => {
    expect(hasFallenBehind(live(39), now, false)).toBe(false);
    expect(hasFallenBehind(live(41), now, false)).toBe(true);
  });
  it('isn’t a worry while it is off, never looked, or is looking right now', () => {
    expect(hasFallenBehind(live(500, false), now, false)).toBe(false);
    expect(hasFallenBehind({ ...live(500), lastScan: null }, now, false)).toBe(false);
    expect(hasFallenBehind(live(500), now, true)).toBe(false);
  });
});
