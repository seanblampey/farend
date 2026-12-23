import { describe, expect, it } from 'vitest';
import { lastHere, lastHereInFull } from './last-here.ts';

const at = (month: number, day: number, hour: number, minute = 0, year = 2026): string => new Date(year, month - 1, day, hour, minute).toISOString();
const now = Date.parse(at(12, 23, 16, 30)); // a Wednesday afternoon

describe('when someone was last here', () => {
  it('says so when they never have been', () => {
    expect(lastHere(null, now)).toBe('Not yet');
    expect(lastHere('', now)).toBe('Not yet');
  });
  it('gets less exact the longer ago it was', () => {
    expect(lastHere(at(12, 23, 16, 30), now)).toBe('Just now');
    expect(lastHere(at(12, 23, 16, 18), now)).toBe('12 minutes ago');
    expect(lastHere(at(12, 23, 9, 5), now)).toBe('Today at 9:05 am');
    expect(lastHere(at(12, 22, 16, 12), now)).toBe('Yesterday at 4:12 pm');
    expect(lastHere(at(12, 21, 16, 12), now)).toBe('Monday at 4:12 pm');
    expect(lastHere(at(5, 3, 10), now)).toBe('3 May');
    expect(lastHere(at(5, 3, 10, 0, 2025), now)).toBe('3 May 2025');
  });
  it('says it as a phrase where there is no column to name it, without splitting a date over two lines', () => {
    expect(lastHereInFull(null, now)).toBe('Hasn’t signed in yet');
    expect(lastHereInFull(at(12, 23, 16, 18), now)).toBe('Last here 12\u00a0minutes ago');
    expect(lastHereInFull(at(12, 22, 16, 12), now)).toBe('Last here yesterday at 4:12\u00a0pm');
    expect(lastHereInFull(at(5, 3, 10, 0, 2025), now)).toBe('Last here on 3\u00a0May 2025');
  });
});
