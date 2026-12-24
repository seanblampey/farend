import { describe, expect, it } from 'vitest';
import { canOpen } from './json.ts';

describe('whether some JSON would fit in memory', () => {
  it('turns away what is small to send and enormous to open', () => {
    for (const crumb of ['{},', '[],', '0,', '{"9":1},']) expect([crumb, canOpen(Buffer.from(`[${crumb.repeat(5_100_000)}0]`))]).toEqual([crumb, false]);
    expect(canOpen(Buffer.from('['.repeat(5_100_000)))).toBe(false);
  });

  it('takes whatever is a megabyte or less, and big things made of ordinary words', () => {
    expect(canOpen(Buffer.from(`[${'{},'.repeat(340_000)}0]`))).toBe(true);
    expect(canOpen(Buffer.from(JSON.stringify(Array.from({ length: 100_000 }, (_, i) => ({ mac: '00:00:5e:00:53:01', name: `Thing number ${i}`, notes: 'One, two, three, four, five, six, seven, and [so] {on}.', port: i })))))).toBe(true);
  });
});
