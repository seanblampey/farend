import { describe, expect, it } from 'vitest';
import { daysAgo, moment, timeOrDay, whenItWas } from './when.ts';

const at = (y: number, m: number, d: number, h = 12, min = 0): string => new Date(y, m - 1, d, h, min).toISOString(); // written in the reader's own time zone
const now = at(2026, 12, 23, 16, 30);

describe('times in words', () => {
  it('gives the time for today', () => {
    expect([at(2026, 12, 23, 14, 14), at(2026, 12, 23, 0, 5), at(2026, 12, 23, 12, 0), at(2026, 12, 23, 9, 7)].map((t) => timeOrDay(t, now))).toEqual(['2:14 pm', '12:05 am', '12:00 pm', '9:07 am']);
    expect(timeOrDay(at(2026, 12, 23, 16, 31), now)).toBe('4:31 pm'); // a clock running a little ahead
  });
  it('gives the day by the calendar, however few hours ago it was', () => {
    expect(timeOrDay(at(2026, 12, 22, 23, 59), at(2026, 12, 23, 0, 1))).toBe('yesterday');
    expect(timeOrDay(at(2026, 12, 21), now)).toBe('Monday');
    expect(timeOrDay(at(2026, 12, 17), now)).toBe('Thursday');
  });
  it('gives the date after a week, with the year only when it differs', () => {
    expect(timeOrDay(at(2026, 12, 16), now)).toBe('16 December');
    expect(timeOrDay(at(2025, 12, 30), now)).toBe('30 December 2025');
  });
  it('says when something happened', () => {
    expect([at(2026, 12, 23, 14, 14), at(2026, 12, 22), at(2026, 12, 21), at(2026, 12, 3)].map((t) => whenItWas(t, now))).toEqual(['at 2:14 pm', 'yesterday', 'on Monday', 'on 3 December']);
  });
  it('can say exactly when, for text that is read later', () => { expect(moment(at(2026, 12, 23, 12, 14))).toBe('Wednesday 23 December at 12:14 pm'); });
  it('counts days by midnights', () => { expect([at(2026, 12, 23, 0, 0), at(2026, 12, 22, 23, 59), at(2026, 12, 1)].map((t) => daysAgo(t, now))).toEqual([0, 1, 22]); });
  it('is quiet about nonsense', () => { expect([timeOrDay('', now), whenItWas('', now), moment('soon')]).toEqual(['', '', '']); });
});
