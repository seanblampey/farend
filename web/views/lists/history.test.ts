import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import type { Activity } from '../../../shared/schema.ts';
import { PAGE, addNewest, byDay, deed, mentions, namesIn, whoDidIt } from './history.ts';

const now = new Date(2026, 11, 23, 16, 0).getTime();
const at = (days: number, hour = 9): string => new Date(2026, 11, 23 - days, hour).toISOString();
const entry = (id: number, days = 0, who = 'Ada', text = 'Added Till 4'): Activity => ({ id, siteId: 's', at: at(days), who, text, version: id, canUndo: true });

it('puts changes under the day they happened', () => {
  const days = byDay([entry(9), entry(8), entry(7, 1), entry(6, 2), entry(5, 2), entry(1, 30)], now);
  expect(days.map((d) => [d.name, d.entries.length])).toEqual([['Today', 2], ['Yesterday', 1], ['Monday 21 December', 2], ['23 November', 1]]);
});

describe('new changes arriving', () => {
  it('go in front, once each', () => {
    const have = [entry(5), entry(4)];
    expect(addNewest(have, [entry(7), entry(6), entry(5)]).map((a) => a.id)).toEqual([7, 6, 5, 4]);
    expect(addNewest(have, [entry(5), entry(4)])).toBe(have);
    expect(addNewest([], [entry(1)]).map((a) => a.id)).toEqual([1]);
  });
  it('start again when some must have been missed', () => {
    const page = Array.from({ length: PAGE }, (_, i) => entry(200 - i));
    expect(addNewest([entry(5), entry(4)], page)).toEqual(page);
    expect(addNewest([entry(151), entry(4)], page).at(-1)?.id).toBe(4); // these two do meet
  });
});

it('reads as a sentence after a name', () => {
  expect(deed('Added Till 4')).toBe('added Till 4');
  expect(deed('Brought in from a file saved on 2026-12-01')).toBe('brought this site in from a file saved on 1 December 2026');
  expect(deed('')).toBe('');
});

it('lists everyone once', () => {
  expect(whoDidIt([entry(3, 0, 'Sam'), entry(2), entry(1)])).toEqual([{ value: 'Ada', label: 'Ada' }, { value: 'Sam', label: 'Sam' }]);
});

describe('names in a sentence', () => {
  const names = namesIn(demoSite());
  const seen = (text: string) => mentions(text, names).map((x) => (typeof x === 'string' ? x : [x.text, 'id' in x.to ? `${x.to.type}.${x.to.id}` : '']));
  it('are found, longest first', () => {
    expect(seen('added Till 3')).toEqual(['added ', ['Till 3', 'device.till-3']]);
    expect(seen('connected Core switch port 17 to Patch panel A port 17')).toEqual(['connected ', ['Core switch', 'device.core'], ' port 17 to ', ['Patch panel A', 'device.panel-a'], ' port 17']);
    expect(seen('moved Core switch to unit 4 of Main rack')).toEqual(['moved ', ['Core switch', 'device.core'], ' to unit 4 of ', ['Main rack', 'rack.rack-main']]);
  });
  it('are found with a comma or a full stop after them', () => {
    expect(seen('added Till 3, changed 2 devices')).toEqual(['added ', ['Till 3', 'device.till-3'], ', changed 2 devices']);
    expect(seen('unplugged Till 3, Till 2.')).toEqual(['unplugged ', ['Till 3', 'device.till-3'], ', ', ['Till 2', 'device.till-2'], '.']);
  });
  it('are left alone when gone, shared by two things, or only the start of something longer', () => {
    expect(seen('removed Till 9')).toEqual(['removed Till 9']);
    expect(seen('removed Cable tidy')).toEqual(['removed Cable tidy']); // there are three of those
    expect(seen('renamed the site to Saltbush')).toEqual(['renamed the site to Saltbush']);
    expect(mentions('added', names)).toEqual(['added']);
  });
  it('put back together say the same thing', () => {
    for (const text of ['connected Core switch port 17 to Patch panel A port 17', 'moved  Till 1', 'changed Main rack', 'added Till 3, Till 2 and Till 1.', '']) expect(mentions(text, names).map((x) => (typeof x === 'string' ? x : x.text)).join('')).toBe(text);
  });
});
