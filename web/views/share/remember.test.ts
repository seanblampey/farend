import { describe, expect, test } from 'vitest';
import { fileName } from './files/save.ts';
import { STOCK } from './labels/stock.ts';
import { dayOf, onItsSide, usualPaper } from './print/paper.ts';
import { LabelHabits, NOTHING_PRINTED, PrintedLabels, keep, recall } from './remember.ts';

/** Storage that lives in a variable, or that refuses everything. */
const store = (full = false): Storage => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('full'); kept.set(k, v); } } as unknown as Storage;
};
const habits: LabelHabits = { wording: 'own', look: 'flag', whatFor: true, stock: 'l7160', own: STOCK[0].grid, tape: 12, pieceLength: null, startAt: 5, nudge: { x: 0.5, y: -1 } };

describe('what this browser remembers', () => {
  test('comes back as it was', () => { const s = store(); keep(s, 'a', habits); expect(recall(s, 'a', LabelHabits, { ...habits, startAt: 1 })).toEqual(habits); });
  test('is dropped when it is broken or from another version', () => {
    const s = store();
    s.setItem('a', '{oops');
    s.setItem('b', JSON.stringify({ ...habits, startAt: -4 }));
    for (const k of ['a', 'b', 'missing']) expect(recall(s, k, LabelHabits, habits)).toBe(habits);
  });
  test('is simply forgotten when storage is full or switched off', () => {
    expect(() => { keep(store(true), 'a', habits); keep(null, 'a', habits); }).not.toThrow();
    expect(recall(null, 'a', PrintedLabels, NOTHING_PRINTED)).toBe(NOTHING_PRINTED);
  });
});

describe('paper', () => {
  test('is A4 except where people buy Letter', () => {
    expect(usualPaper(['en-AU', 'en-US'])).toBe('a4');
    expect(usualPaper(['en-US'])).toBe('letter');
    expect(usualPaper(['fr-CA'])).toBe('letter');
    expect(usualPaper(['en'])).toBe('a4');
    expect(usualPaper([])).toBe('a4');
    expect(usualPaper(['es', 'es-MX'])).toBe('letter');
  });
  test('turns on its side, and says the day in full', () => {
    expect(onItsSide({ width: 210, height: 297 })).toEqual({ width: 297, height: 210 });
    expect(dayOf(new Date(2026, 11, 23))).toBe('23 December 2026');
  });
});

test('files get names any computer can keep', () => {
  expect(fileName('Saltbush Brewing', '-cables.csv')).toBe('saltbush-brewing-cables.csv');
  expect(fileName('Café “Zoë” / 2nd floor', '.farend.json')).toBe('cafe-zoe-2nd-floor.farend.json');
  expect(fileName('北京', '-devices.csv')).toBe('site-devices.csv');
  expect(fileName('x'.repeat(200), '.csv').length).toBeLessThan(70);
});
