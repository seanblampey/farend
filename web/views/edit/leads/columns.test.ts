import { describe, expect, it } from 'vitest';
import { cablesToCsv, sheetLayout } from '../../../../shared/csv.ts';
import { demoSite } from '../../../../shared/demo/site.ts';
import { COLUMN_WORDS, rowWords, unbroken } from './columns.ts';

it('calls each column what Farend’s own sheet calls it', () => {
  const { headings } = sheetLayout(cablesToCsv(demoSite()));
  expect(headings).toHaveLength(16);
  // Give or take a unit in brackets.
  for (const h of headings) expect(h.as && COLUMN_WORDS[h.as]).toBe(h.heading.replace(/ \(.*\)$/, ''));
});

describe('what a row says', () => {
  const { row } = sheetLayout('From device,From port,To device\nCore switch,17,"Taproom ""big"" TV"\n,,\nA very long name for a switch in a cupboard,12,Another very long name for a thing on a wall');
  it('goes by the number in the spreadsheet', () => expect(rowWords(row(2))).toBe('Core switch, 17, Taproom "big" TV'));
  it('is short, and empty for an empty row', () => {
    expect(rowWords(row(4)).length).toBeLessThanOrEqual(70);
    expect(rowWords(row(4))).toMatch(/…$/);
    expect(rowWords(row(3))).toBe('');
    expect(rowWords(row(99))).toBe('');
  });
});

it('keeps a number with its word when a line has to break', () => {
  const pieces = (words: string): string[] => unbroken(words).split(' ');
  expect(pieces('3 cables and 1 device will be added')).toEqual(['3\u00a0cables', 'and', '1\u00a0device', 'will', 'be', 'added']);
  expect(pieces('It goes to Patch panel A port 17.').at(-1)).toBe('port\u00a017.');
});
