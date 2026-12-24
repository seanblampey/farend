import { describe, expect, it } from 'vitest';
import { DEVICE_KINDS, JACKETS, aKind, fileName, isUsualJacket, jacketName, leadWords, midSentence } from './words.ts';

describe('the colour of a lead', () => {
  it('has a name when leads are sold in it, whichever way its code is written', () => {
    for (const { name, hex } of JACKETS) expect([isUsualJacket(hex.toUpperCase()), jacketName(hex.toUpperCase())]).toEqual([true, name]);
  });
  it('is left out of a sentence when it has no name', () => {
    expect([isUsualJacket('#123456'), leadWords('cat6', '#123456'), leadWords('power', '#123456')]).toEqual([false, 'Cat 6', 'Power lead']);
    expect(jacketName('#123456')).toBe('Another colour'); // where something has to stand beside its patch of colour
  });
});

describe('a kind of device in the middle of a sentence', () => {
  it('keeps the capitals that belong to its name', () => {
    expect(['Patch panel', 'Desk phones', 'Wi-Fi access point', 'TV or streamer', 'TVs and streamers'].map(midSentence)).toEqual(['patch panel', 'desk phones', 'Wi-Fi access point', 'TV or streamer', 'TVs and streamers']);
  });
  it('has a or an only when there can be two of it', () => {
    expect([aKind('modem'), aKind('switch'), aKind('access-point'), aKind('storage'), aKind('door')]).toEqual(['an internet box', 'a switch', 'a Wi-Fi access point', 'storage', 'door access']);
    for (const k of Object.keys(DEVICE_KINDS) as (keyof typeof DEVICE_KINDS)[]) expect(aKind(k)).not.toMatch(/^an? (storage|door access)$|^a [aeiou]|^an [^aeiou]/i);
  });
});

describe('the name of a file', () => {
  it('is one a person knows and any computer can keep', () => {
    expect(fileName('Saltbush Brewing', '-cables.csv')).toBe('saltbush-brewing-cables.csv');
    expect(fileName('Ubiquiti USW-24-PoE', '.json', 'equipment')).toBe('ubiquiti-usw-24-poe.json');
    expect(fileName('Café “Zoë” / 2nd floor', '.farend.json')).toBe('cafe-zoe-2nd-floor.farend.json');
    expect(fileName('Crème Brûlée №3', '.csv')).toBe('creme-brulee-no3.csv');
  });
  it('can’t climb out of its folder or break out of its quotes', () => {
    expect(['../../etc', '"; x="', '.', 'C:\\Windows\\'].map((n) => fileName(n, '.csv'))).toEqual(['etc.csv', 'x.csv', 'site.csv', 'c-windows.csv']);
  });
  it('falls back on a plain word when no letter of it is left', () => {
    expect([fileName('東京', '-devices.csv'), fileName('机柜', '.json', 'equipment'), fileName('', '.csv')]).toEqual(['site-devices.csv', 'equipment.json', 'site.csv']);
  });
  it('is never too long, and never ends in a dash', () => {
    expect(fileName('x'.repeat(200), '.csv')).toBe(`${'x'.repeat(60)}.csv`);
    expect(fileName(`${'x'.repeat(59)} yard`, '-cables.csv')).toBe(`${'x'.repeat(59)}-cables.csv`);
  });
});
