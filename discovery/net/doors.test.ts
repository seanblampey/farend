import { describe, expect, it } from 'vitest';
import { mayKnock, mayTalk } from './doors.ts';

describe('ports that must be left alone', () => {
  it('never sends a byte to a printer’s print port, because it would print it', () => {
    for (let p = 9100; p <= 9107; p++) expect(mayTalk(p), String(p)).toBe(false);
    expect(mayKnock(9100)).toBe(true); // seeing whether it is open is the most we do
    for (let p = 9101; p <= 9107; p++) expect(mayKnock(p), String(p)).toBe(false);
  });
  it('never touches industrial control ports at all', () => {
    for (const p of [102, 502, 1911, 4840, 9600, 20_000, 44_818, 47_808]) expect([mayKnock(p), mayTalk(p)], String(p)).toEqual([false, false]);
  });
  it('allows everyday ports and refuses numbers that are not ports', () => {
    for (const p of [22, 80, 443, 631, 5353, 8080, 65_535]) expect([mayKnock(p), mayTalk(p)], String(p)).toEqual([true, true]);
    for (const p of [0, -1, 65_536, 1.5, Number.NaN]) expect([mayKnock(p), mayTalk(p)], String(p)).toEqual([false, false]);
  });
});
