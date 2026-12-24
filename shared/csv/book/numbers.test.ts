import { describe, expect, it } from 'vitest';
import { builtIn, lookOf, plainNumber, seen } from './numbers.ts';

describe('numbers the way people see them', () => {
  it.each([
    [7, '7'], [0.1 + 0.2, '0.3'], [2.5, '2.5'], [-3, '-3'], [0, '0'], [123456789012, '123456789012'], [1234567890123456, '1234567890123456'], [1.23456789012346e20, '123456789012346000000'], [1e21, '1000000000000000000000'], [-1.5e21, '-1500000000000000000000'],
    [0.0000001, '0.0000001'], [0.00000012345, '0.00000012345'], [1 / 3, '0.333333333333333'], [1e300, '1e+300'], [Number.NaN, ''], [Infinity, ''], [35.1 * 3, '105.3'], [9007199254740993, '9007199254740990'],
  ])('%d is %s', (n, words) => expect(plainNumber(n)).toBe(words));
  it.each([
    [12, '00000', '00012'], [12, '"SW-"000', 'SW-012'], [12, '\\S\\W0', 'SW12'], [7, '0.00', '7.00'], [12.3456789, '0.00', '12.35'], [1234.5, '#,##0.00', '1234.50'], [1234, '#,##0', '1234'], [2.5, '0.0##', '2.5'], [0.125, '0.0%', '12.5%'], [5551234, '000-0000', '555-1234'],
    [4155551234, '(000) 000-0000', '(415) 555-1234'], [123456789012345, 'General', '123456789012345'], [1.5e14, '0.00E+00', '150000000000000'], [12, '@', '12'], [-4, '0;[Red]-0', '-4'], [3, '0" m"', '3 m'], [0.5, '#.00', '0.50'], [0, '#', '0'], [1.5, '# ?/?', '1.5'], [12, '[>=100]0;0.0', '12'], [1234, '[$$-409]#,##0.00', '1234.00'], [12, '_-* 0_-', '12'],
  ])('%d shown as %s is %s', (n, code, words) => expect(seen(n, lookOf(code), false)).toBe(words));
  it.each([
    [46145, 'dd/mm/yyyy', '3 May 2026'], [46145, 'yyyy\\-mm\\-dd', '3 May 2026'], [46145.5, 'd/m/yy h:mm', '3 May 2026 12:00'], [46145, 'd/m/yy h:mm', '3 May 2026'], [46145, '[$-C09]dddd, d mmmm yyyy;@', '3 May 2026'], [46054, 'd-mmm', '1-Feb'], [46054, 'dd\\-mmm', '1-Feb'], [17533, 'mmm-yy', 'Jan-48'], [0.604166666666667, 'h:mm AM/PM', '14:30'],
    [0.999999999, 'h:mm', '0:00'], [1, 'd/m/yyyy', '1 Jan 1900'], [61, 'd/m/yyyy', '1 Mar 1900'], [-5, 'd/m/yyyy', '-5'], [9_999_999, 'd/m/yyyy', '9999999'], [46145, '"Rack "0', 'Rack 46145'], [46145, '0 "days"', '46145 days'],
  ])('%d shown as %s is %s', (n, code, words) => expect(seen(n, lookOf(code), false)).toBe(words));
  it('knows the formats that a workbook doesn’t spell out, and years that start in 1904', () => {
    expect([14, 15, 16, 17, 20, 22, 0, 1, 2, 9, 49].map((id) => seen(46054, builtIn(id), false))).toEqual(['1 Feb 2026', '1 Feb 2026', '1-Feb', 'Feb-26', '0:00', '1 Feb 2026', '46054', '46054', '46054.00', '4605400%', '46054']);
    expect(seen(44683, builtIn(14), true)).toBe('3 May 2026');
  });
  it('is not held up by an endless format', () => {
    const start = performance.now();
    for (const code of ['"'.repeat(1e6), '0'.repeat(1e6), '";'.repeat(5e5), '['.repeat(1e6), '\\'.repeat(1e6)]) seen(12, lookOf(code), false);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
