import { describe, expect, it } from 'vitest';
import { isMangled } from './mangled.ts';

describe('what Excel does to a .csv file by opening it', () => {
  it.each([
    ['0012', '12'], ['7.10', '7.1'], ['10.0', '10'], ['1234567890123456', '1.23457E+15'], ['1234567890123456', '1234567890123450'], ['123456789012', '1.23457E+11'], ['1e5', '1.00E+05'], ['1e5', '100000'], ['+61', '61'],
    ['1-2', '2-Jan'], ['1-2', '1-Feb'], ['1/2', '2-Jan'], ['1/48', 'Jan-48'], ['3-4-26', '3/04/2026'], ['3-4-26', '4/3/2026'], ['Mar 5', '5-Mar'], ['mar-05', 'Mar-05'], ['true', 'TRUE'],
  ])('knows %s and %s for the same thing', (was, now) => expect(isMangled(was, now)).toBe(true));
  it.each([
    ['12', '0012'], ['12', '13'], ['7.1', '7.10'], ['7.1.66', '7.1.67'], ['', '12'], ['A-12', 'A-012'], ['S-1', 'S-2'], ['1-2', '1-Mar'], ['1/48', 'Jan-49'], ['12', '12'], ['1234567890123456', '1234567890129999'],
    ['1.23457E+15', '1234567890123456'], ['Till 1', 'Till 01'], ['true', 'FALSE'], ['May 1', 'May 2'], ['0', ''], ['9'.repeat(400), '1E+400'],
  ])('knows a real change from %s to %s', (was, now) => expect(isMangled(was, now)).toBe(false));
});
