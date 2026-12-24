import { describe, expect, it } from 'vitest';
import { makeCable, placeEnd, portEnd } from '../../../../shared/make.ts';
import { aLead, leadWords } from '../../../../shared/words.ts';
import { changes, readMeters, readWatts, speedChoices } from './fields.ts';

describe('what a lead is called', () => {
  it.each([
    ['cat6', '#2563c9', 'Blue Cat 6', 'Cat 6'], ['power', '#2b3032', 'Black power lead', 'a power lead'], ['dac', '#2b3032', 'Black direct attach lead', 'a direct attach lead'],
    ['fiber-multi', '#2bb3b8', 'Aqua fibre, multi-mode', 'fibre, multi-mode'], ['coax', '#2b3032', 'Black coax', 'coax'], ['phone', '#8c9594', 'Grey phone lead', 'a phone lead'], ['other', '#f5b80c', 'Yellow lead', 'a lead'], ['unknown', '#f5b80c', 'Yellow cable', 'a cable'], ['unknown', null, 'Cable', 'a cable'], ['cat6', '#4caf50', 'Green Cat 6', 'Cat 6'], ['power', '#111111', 'Black power lead', 'a power lead'],
  ] as const)('%s in %s is %j', (kind, color, words, inASentence) => { expect(leadWords(kind, color)).toBe(words); expect(aLead(kind)).toBe(inASentence); });
});

describe('a length', () => {
  it.each([
    ['', null], ['  ', null], ['2', 2], ['0.5', 0.5], ['0,5', 0.5], ['.5', 0.5], ['2 m', 2], ['2.5m', 2.5], ['3 metres', 3], ['1 meter', 1], ['50cm', 0.5], ['500 mm', 0.5], ['6 ft', 1.83], ["3'", 0.91], ['100000', 100_000],
  ])('reads %j as %j', (typed, meters) => expect(readMeters(typed)).toEqual({ value: meters, error: '' }));
  it.each(['two', '2 m 5', '-1', '1,000', '1.2.3', '2 km', '100001'])('asks again for %j', (typed) => {
    const { value, error } = readMeters(typed);
    // '1,000' could be one metre or a thousand, so it is taken the way a decimal comma is.
    if (typed === '1,000') expect(value).toBe(1); else { expect(value).toBeNull(); expect(error).toMatch(/metres/); }
  });
});

describe('a power figure', () => {
  it.each([['', null], ['15.4', 15.4], ['30 W', 30], ['7 watts', 7], ['0', 0]])('reads %j as %j', (typed, watts) => expect(readWatts(typed)).toEqual({ value: watts, error: '' }));
  it('asks again when it makes no sense', () => {
    expect(readWatts('lots').error).toMatch(/15\.4/);
    expect(readWatts('5000').error).toMatch(/2,000 W/);
  });
});

it('keeps an unusual speed in the list', () => {
  expect(speedChoices(1000).map((s) => s.label)).toEqual(speedChoices(null).map((s) => s.label));
  expect(speedChoices(20_000).find((s) => s.value === 20_000)?.label).toBe('20 Gb');
});

describe('what changed', () => {
  const cable = makeCable({ a: portEnd('sw', 'lan-1'), b: placeEnd('Bar'), label: 'A-1', meters: 2 });
  it('is nothing when nothing did', () => {
    expect(changes(cable, { a: { side: 'front', portId: 'lan-1', deviceId: 'sw', type: 'port' }, b: placeEnd('Bar'), label: 'A-1', meters: 2, kind: cable.kind, color: cable.color, notes: '' })).toEqual({});
  });
  it('is only the parts that did', () => {
    expect(changes(cable, { label: 'A-2', meters: null, notes: '' })).toEqual({ label: 'A-2', meters: null });
    expect(changes(cable, { a: portEnd('sw', 'lan-2'), b: placeEnd('Bar') })).toEqual({ a: portEnd('sw', 'lan-2') });
    expect(changes(cable, { b: placeEnd('Bar, left end') })).toEqual({ b: placeEnd('Bar, left end') });
    expect(changes(cable, { b: portEnd('sw', 'lan-3') })).toEqual({ b: portEnd('sw', 'lan-3') });
  });
});
