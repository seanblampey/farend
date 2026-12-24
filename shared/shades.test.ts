import { describe, expect, test } from 'vitest';
import { shadeWord } from './shades.ts';
import { JACKETS } from './words.ts';

const words = (list: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(list).map(([name, hex]) => [name, shadeWord(`#${hex}`)]));

describe('the everyday word for a shade', () => {
  test('every colour leads are sold in keeps its own name, and so do shades close to it', () => {
    const near = (hex: string, by: number): string => `#${[1, 3, 5].map((i) => Math.min(255, Math.max(0, Number.parseInt(hex.slice(i, i + 2), 16) + by)).toString(16).padStart(2, '0')).join('')}`;
    for (const { name, hex } of JACKETS) expect([name, ...[0, -12, 12].map((by) => shadeWord(near(hex, by)))]).toEqual([name, name, name, name]);
  });

  test('NetBox has colours of its own, and a person at the rack would call each of them this', () => {
    expect(words({
      'Dark Red': 'aa1409', Red: 'f44336', Pink: 'e91e63', Rose: 'ffe4e1', Fuchsia: 'ff66ff', Purple: '9c27b0', 'Dark Purple': '673ab7', Indigo: '3f51b5', Blue: '2196f3', 'Light Blue': '03a9f4', Cyan: '00bcd4', Teal: '009688', Aqua: '00ffff',
      'Dark Green': '2f6a31', Green: '4caf50', 'Light Green': '8bc34a', Lime: 'cddc39', Yellow: 'ffeb3b', Amber: 'ffc107', Orange: 'ff9800', 'Dark Orange': 'ff5722', Brown: '795548', 'Light Grey': 'c0c0c0', Grey: '9e9e9e', 'Dark Grey': '607d8b', Black: '111111', White: 'ffffff',
    })).toEqual({
      'Dark Red': 'Red', Red: 'Red', Pink: 'Pink', Rose: 'Pink', Fuchsia: 'Pink', Purple: 'Purple', 'Dark Purple': 'Purple', Indigo: 'Blue', Blue: 'Blue', 'Light Blue': 'Blue', Cyan: 'Aqua', Teal: 'Aqua', Aqua: 'Aqua',
      'Dark Green': 'Green', Green: 'Green', 'Light Green': 'Green', Lime: 'Green', Yellow: 'Yellow', Amber: 'Yellow', Orange: 'Orange', 'Dark Orange': 'Orange', Brown: 'Brown', 'Light Grey': 'Grey', Grey: 'Grey', 'Dark Grey': 'Grey', Black: 'Black', White: 'White',
    });
  });

  test('the plain colours of web pages, which people type into spreadsheets', () => {
    expect(words({
      red: 'ff0000', green: '008000', lime: '00ff00', blue: '0000ff', navy: '000080', yellow: 'ffff00', gold: 'ffd700', orange: 'ffa500', chocolate: 'd2691e', saddle: '8b4513', tan: 'd2b48c', purple: '800080', violet: 'ee82ee', pink: 'ffc0cb', hotpink: 'ff69b4',
      teal: '008080', cyan: '00ffff', skyblue: '87ceeb', olive: '808000', beige: 'f5f5dc', ivory: 'fffff0', black: '000000', charcoal: '36454f', gray: '808080', silver: 'c0c0c0', white: 'ffffff', maroon: '800000',
    })).toEqual({
      red: 'Red', green: 'Green', lime: 'Green', blue: 'Blue', navy: 'Blue', yellow: 'Yellow', gold: 'Yellow', orange: 'Orange', chocolate: 'Orange', saddle: 'Brown', tan: 'Brown', purple: 'Purple', violet: 'Pink', pink: 'Pink', hotpink: 'Pink',
      teal: 'Aqua', cyan: 'Aqua', skyblue: 'Aqua', olive: 'Green', beige: 'White', ivory: 'White', black: 'Black', charcoal: 'Grey', gray: 'Grey', silver: 'Grey', white: 'White', maroon: 'Red',
    });
  });

  test('every shade there is has a word, however it is written', () => {
    const known = new Set<string>(JACKETS.map((j) => j.name));
    for (let r = 0; r < 256; r += 17) for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 17) {
      const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      expect(known.has(shadeWord(hex)), hex).toBe(true);
      expect(shadeWord(hex.toUpperCase())).toBe(shadeWord(hex));
    }
  });
});
