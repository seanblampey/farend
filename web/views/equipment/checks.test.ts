import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../../shared/library/index.ts';
import { makeGroup, makeTemplate } from '../../../shared/make.ts';
import type { Template } from '../../../shared/schema.ts';
import { callIt, problems, stillEmpty, type Problem } from './checks.ts';
import { place, setGroup, startFrom, withCount } from './draft.ts';

const lib = (id: string): Template => LIBRARY.find((t) => t.id === id)!;
const t = { ...startFrom(lib('gen-switch-24')), model: 'Mine' };
const one = (list: Problem[]): Problem => { expect(list.map((p) => p.words)).toHaveLength(1); return list[0]; };

it('has nothing to say about the plain types people start from, and stops nothing in the library', () => {
  for (const x of LIBRARY) {
    const said = problems(x);
    expect(said.filter((p) => p.stops), x.id).toEqual([]);
    if (x.id.startsWith('gen-')) expect(said.map((p) => p.words), x.id).toEqual([]);
  }
});

describe('what the schema refuses', () => {
  it('can tell a box nobody has filled in from one with something wrong in it', () => {
    const quiet = (bad: Template) => problems(bad).filter((p) => p.stops).map((p) => stillEmpty(bad, p));
    expect(quiet({ ...t, model: ' ' })).toEqual([true]);
    expect(quiet({ ...t, depth: NaN, width: 5 })).toEqual([false, true]);
    expect(quiet(setGroup(t, 'lan', { count: NaN, start: -1 }))).toEqual([true, false]);
    expect(problems(setGroup(t, 'sfp', { x: 0 })).map((p) => stillEmpty(t, p))).not.toContain(true);
  });

  it('blames the right group when they are listed in a different order from how they sit', () => {
    const past = setGroup(place(t, 'sfp', 30), 'sfp', { count: 200 });
    expect(problems(past).filter((p) => p.stops).map((p) => p.group)).toEqual(['sfp']);
  });

  it('is said in plain words beside the right control', () => {
    const say = (bad: Template) => problems(bad).filter((p) => p.stops).map((p) => `${p.group ?? ''} ${p.field}: ${p.words}`);
    expect(say({ ...t, model: '  ' })).toEqual([' model: Give it a name']);
    expect(say({ ...t, model: 'x'.repeat(121) })).toEqual([' model: Keep the name to 120 letters']);
    expect(say({ ...t, width: 5, height: NaN, depth: 9000 })).toEqual([' width: Make it 10 mm or more', ' height: Type a number', ' depth: Make it 1,400 mm or less']);
    expect(say({ ...t, units: 1.5 })).toEqual([' units: Whole numbers only']);
    expect(say(setGroup(t, 'lan', { count: 200, start: 1.5, x: -4 }))).toEqual(['lan count: Make it 96 or less', 'lan start: Whole numbers only', 'lan x: Make it 0 mm or more']);
    expect(say(setGroup(t, 'sfp', { prefix: 'A very long word ', labels: ['Far too long to print', 'Also far too long to print'] }))).toEqual(['sfp prefix: Keep this to 12 letters', 'sfp labels: Keep each name to 16 letters, so it fits beside a port']);
    for (const source of ['somewhere', 'javascript:alert(1)', 'ftp://example.com/x']) expect(say({ ...t, source })).toEqual([' source: Paste the whole web address, starting with https://']);
    expect(say({ ...t, source: ' https://example.com/switch ' })).toEqual([]);
  });

  it('names the control when it is said away from it', () => {
    expect(problems(setGroup(t, 'lan', { count: 0 }))[0].aloud).toBe('How many for port 1: make it 1 or more');
    expect(problems({ ...t, model: '' })[0].aloud).toBe('Name: give it a name');
  });
});

describe('ports in the wrong place', () => {
  it('says which ports overlap and by how much, and moves them clear in one press', () => {
    const bad = place(t, 'sfp', 230);
    const p = one(problems(bad));
    expect(p).toMatchObject({ group: 'sfp', field: 'x', stops: false });
    expect(p.words).toMatch(/^Overlaps ports 1 to 24 by \d+ mm$/);
    expect(p.aloud).toMatch(/^SFP 1 to 4 overlap ports 1 to 24 by \d+ mm$/);
    expect(problems(p.fix!.to(bad))).toEqual([]);
  });

  it('blames the group in hand', () => {
    const bad = place(t, 'sfp', 230);
    expect(one(problems(bad, 'lan')).group).toBe('lan');
    expect(one(problems(bad, 'sfp')).group).toBe('sfp');
  });

  it('notices ports past the edge and on the ears', () => {
    const off = place(t, 'sfp', 470);
    const p = one(problems(off));
    expect(p.words).toBe('Runs 46 mm off the right edge');
    expect(problems(p.fix!.to(off))).toEqual([]);
    expect(one(problems(place(t, 'lan', 4))).words).toBe('Sits on the ear that bolts to the rack');
    expect(one(problems(place(t, 'sfp', 410))).words).toBe('Sits on the ear that bolts to the rack');
  });

  it('notices more ports than the case has room for, and offers more rows when that would do it', () => {
    const wide = setGroup(t, 'lan', { rows: 1 });
    expect(problems(wide)).toEqual([]);
    const packed = setGroup(withCount(t, 'lan', 48), 'lan', { rows: 1 });
    const p = one(problems(packed));
    expect(p.words).toMatch(/^The ports on the front need \d+ mm, and the case has room for 435 mm\. More rows would do it$/);
    expect(p.fix!.words).toBe('Use 2 rows');
    expect(problems(p.fix!.to(packed))).toEqual([]);
    const small = { ...lib('gen-switch-8'), groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 24 })] };
    expect(one(problems(small)).words).toContain('Use fewer ports or a wider case');
  });

  it('notices rows that are too tall for it', () => {
    const low = setGroup(lib('gen-switch-8'), 'lan', { rows: 2, count: 8 });
    const p = one(problems(low));
    expect(p.words).toBe('2 rows need 29 mm, and the case is 27 mm high');
    expect(p.fix!.words).toBe('Use one row');
    expect(problems(p.fix!.to(low))).toEqual([]);
  });
});

describe('names on ports', () => {
  it('notices two ports with the same name, and carries the numbers on', () => {
    const twice = { ...t, groups: [...t.groups, makeGroup({ id: 'more', kind: 'rj45', count: 4, face: 'rear' })] };
    const p = one(problems(twice));
    expect(p).toMatchObject({ group: 'more', field: 'start', words: 'Another port is called 1 too' });
    expect(p.fix!.words).toBe('Start at 25');
    expect(problems(p.fix!.to(twice))).toEqual([]);
    expect(one(problems(setGroup(t, 'sfp', { labels: ['WAN', 'wan'] }))).words).toBe('Two of these are called wan');
  });

  it('mentions names there are no ports for', () => {
    expect(one(problems(setGroup(t, 'sfp', { labels: ['A', 'B', 'C', 'D', 'E'] }))).words).toBe('The last name isn’t used, because there are only 4 ports');
  });
});

it('calls a group what is printed on it', () => {
  const g = (p: Partial<Parameters<typeof makeGroup>[0]>) => callIt(makeGroup({ id: 'g', kind: 'rj45', count: 4, ...p }));
  expect(g({})).toBe('ports 1 to 4');
  expect(g({ count: 1 })).toBe('port 1');
  expect(g({ count: 2 })).toBe('ports 1 and 2');
  expect(g({ prefix: 'SFP+ ', kind: 'sfp' })).toBe('SFP+ 1 to 4');
  expect(g({ kind: 'outlet', count: 8 })).toBe('outlets 1 to 8');
  expect(g({ labels: ['WAN', 'DMZ', 'Office', 'Shop'] })).toBe('WAN, DMZ and 2 more');
  expect(makeTemplate({ id: 'x', maker: '', model: 'x', kind: 'other' }).groups).toEqual([]);
});

it('lets sockets stand above one another, and brings back one that is past the bottom', () => {
  const stacked = {
    ...startFrom(lib('gen-switch-16')), model: 'Mine', groups: [
      makeGroup({ id: 'con', kind: 'console', count: 1, labels: ['Console'], x: 40, y: 3 }), makeGroup({ id: 'usb', kind: 'usb', count: 1, labels: ['USB'], x: 40, y: 24 })],
  };
  expect(problems(stacked)).toEqual([]);
  const low = setGroup(stacked, 'usb', { y: 41 });
  const p = one(problems(low));
  expect(p).toMatchObject({ group: 'usb', field: 'y', stops: false, words: 'Runs 3 mm off the bottom edge' });
  expect(problems(p.fix!.to(low))).toEqual([]);
});
