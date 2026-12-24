import { describe, expect, it } from 'vitest';
import { CABLE_KINDS, DEVICE_KINDS, JACKETS, aKind, colourWord, fileName, isUsualJacket, jacketName, jacketOf, leadWords, midSentence, paintOf } from './words.ts';

describe('the colour of a lead', () => {
  it('has a name when leads are sold in it, whichever way its code is written', () => {
    for (const { name, hex } of JACKETS) expect([isUsualJacket(hex.toUpperCase()), jacketName(hex.toUpperCase())]).toEqual([true, name]);
  });
  it('has the everyday word when it is a shade from another system, and still counts as one of its own', () => {
    expect([isUsualJacket('#4caf50'), jacketName('#4CAF50'), jacketOf('#4caf50').hex]).toEqual([false, 'Green', '#2e9b57']);
    expect([leadWords('cat6', '#4caf50'), leadWords('power', '#111111')]).toEqual(['Green Cat 6', 'Black power lead']);
  });
  it('isn’t made up when nobody has said, and nor is the type', () => {
    expect([leadWords('unknown', null), leadWords('unknown', '#2563c9'), leadWords('cat6', null), leadWords('power', null)]).toEqual(['Cable', 'Blue cable', 'Cat 6', 'Power lead']);
    expect([isUsualJacket(null), jacketName(null), CABLE_KINDS.unknown, colourWord(null), colourWord('#2563c9')]).toEqual([false, 'Not written down', 'Not written down', '', 'Blue']);
  });
  it('is drawn as itself, or as something no lead is sold in when nobody has said', () => {
    expect(paintOf('#2563c9')).toBe('#2563c9');
    expect(paintOf(null)).toMatch(/^#[0-9a-f]{6}$/);
    expect(isUsualJacket(paintOf(null))).toBe(false);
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
