import { describe, expect, it } from 'vitest';
import { ago, dayName, timeOfDay } from './time.ts';

const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min);
const now = at(2026, 12, 23, 16, 30).getTime();
const say = (d: Date) => ago(d.toISOString(), now);

describe('times in words', () => {
  it('counts minutes for the first hour, then gives the time', () => {
    expect(say(new Date(now - 10_000))).toBe('just now');
    expect(say(new Date(now + 60_000))).toBe('just now');
    expect(say(new Date(now - 60_000))).toBe('1 minute ago');
    expect(say(new Date(now - 4 * 60_000))).toBe('4 minutes ago');
    expect(say(at(2026, 12, 23, 9, 5))).toBe('at 9:05 am');
  });
  it('names the day by the calendar, not by 24 hours', () => {
    expect(say(at(2026, 12, 22, 23, 50))).toBe('yesterday at 11:50 pm');
    expect(say(at(2026, 12, 21, 16, 12))).toBe('on Monday at 4:12 pm');
  });
  it('gives the date for anything older, with the year only when it differs', () => {
    expect(say(at(2026, 5, 3, 8))).toBe('on 3 May');
    expect(say(at(2025, 5, 3, 8))).toBe('on 3 May 2025');
  });
  it('is quiet about nonsense', () => { expect(ago('', now)).toBe(''); });
  it('has headings for lists', () => {
    expect(dayName(at(2026, 12, 23, 1).toISOString(), now)).toBe('Today');
    expect(dayName(at(2026, 12, 22, 23).toISOString(), now)).toBe('Yesterday');
    expect(dayName(at(2026, 12, 21, 9).toISOString(), now)).toBe('Monday 21 December');
  });
  it('writes times with a plain space', () => { expect(timeOfDay(at(2026, 1, 1, 16, 12).toISOString())).toBe('4:12 pm'); });
});
