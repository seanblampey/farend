import { describe, expect, it } from 'vitest';
import { CABLE_COLUMNS, DEVICE_COLUMNS, cablesToCsv, devicesToCsv, sheetLayout, type Column } from '../../../../../shared/csv.ts';
import { demoSite } from '../../../../../shared/demo/site.ts';
import { CHOICES, COLUMN_WORDS, factWords, nowHold, rowWords, unbroken } from './columns.ts';

const site = demoSite();

describe('the menu over a column', () => {
  it.each([['cables', cablesToCsv(site)], ['devices', devicesToCsv(site)]])('calls each column what Farend’s own list of %s calls it', (about, text) => {
    const layout = sheetLayout(text);
    expect(layout.about).toBe(about);
    expect(layout.headings.length).toBeGreaterThan(14);
    // Give or take a unit in brackets.
    for (const h of layout.headings) expect(h.as && COLUMN_WORDS[h.as]).toBe(COLUMN_WORDS[h.as as Column] === h.heading ? h.heading : h.heading.replace(/ \(.*\)$/, ''));
  });
  it('offers everything a column can be, once', () => {
    const offered = (about: 'cables' | 'devices'): Column[] => CHOICES[about].flatMap((g) => g.columns);
    expect([...offered('cables')].sort()).toEqual([...CABLE_COLUMNS].sort());
    expect([...offered('devices')].sort()).toEqual([...DEVICE_COLUMNS].sort());
  });
  it('never has the same words for two choices', () => {
    for (const groups of Object.values(CHOICES)) {
      const names = groups.flatMap((g) => g.columns).map((c) => COLUMN_WORDS[c]);
      expect(new Set(names).size).toBe(names.length);
    }
  });
});

describe('saying what a column is', () => {
  const none = undefined;
  it('says nothing about the columns nobody has touched', () => {
    expect(nowHold([], 2, 'to.device')).toEqual([none, none, 'to.device']);
    expect(nowHold(['from.device'], 2, 'to.device')).toEqual(['from.device', none, 'to.device']);
  });
  it('moves a choice over when somebody gave it to another column before', () => expect(nowHold(['from.port', 'notes'], 3, 'from.port')).toEqual([none, 'notes', none, 'from.port']));
  it('lets notes be spread over several', () => expect(nowHold(['notes'], 1, 'notes')).toEqual(['notes', 'notes']));
  it('stops using one, and only that one', () => {
    expect(nowHold(['from.device', null], 0, null)).toEqual([null, null]);
    expect(nowHold(['from.device', null], 2, null)).toEqual(['from.device', null, null]);
  });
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
  expect(pieces('Unit 4, not unit 12, on row 9')).toEqual(['Unit\u00a04,', 'not', 'unit\u00a012,', 'on', 'row\u00a09']);
});

it('has words for a fact in the middle of a sentence', () => {
  expect(['ip', 'serial', 'name', 'place'].map((f) => factWords(f as Parameters<typeof factWords>[0]))).toEqual(['IP address', 'serial number', 'name', 'place']);
});
