import { describe, expect, it } from 'vitest';
import { faceplate, portsOf } from '../../../shared/faceplate.ts';
import { LIBRARY } from '../../../shared/library/index.ts';
import { makeGroup, makeTemplate } from '../../../shared/make.ts';
import { PortKind, Template } from '../../../shared/schema.ts';
import { isPowerPort } from '../../../shared/words.ts';
import {
  addGroup, copyGroup, drawable, finished, groupOf, leftToRight, moveGroup, namesToText, nextNumber, place, placedByHand, putBack, removeGroup, setGroup, spaceOut, startFrom, textToNames, toNames, toNumbers, unchanged,
  withCount, withForm, withInches, withKind, withSide, withSpeed, withUnits,
} from './draft.ts';
import { spans } from './layout.ts';

const lib = (id: string): Template => LIBRARY.find((t) => t.id === id)!;
const labels = (t: Template, id: string): string[] => [...portsOf(t).values()].filter((p) => p.group.id === id).map((p) => p.label);
const valid = (t: Template) => Template.safeParse({ ...finished(t), model: 'A name' }).success;

describe('starting from something', () => {
  it('makes a new type with its own id that still needs a name and has not been checked', () => {
    const from = lib('ubnt-usw-24-poe');
    const t = startFrom(from);
    expect(t).toMatchObject({ maker: 'Ubiquiti', model: '', source: '', custom: true, kind: 'switch' });
    expect(t.id).not.toBe(from.id);
    expect(t.groups).toEqual(from.groups);
    t.groups[0].count = 3;
    expect(from.groups[0].count).not.toBe(3);
  });
});

describe('the case', () => {
  it('gets taller a rack unit at a time, and keeps its height while the number makes no sense', () => {
    const t = lib('gen-switch-24');
    expect(withUnits(t, 2).height).toBeCloseTo(88.1);
    expect(withUnits(t, NaN)).toMatchObject({ height: t.height });
    expect(withUnits(t, 40)).toMatchObject({ units: 40, height: t.height });
    expect(withInches(t, 10).width).toBe(254);
  });

  it('keeps ports where they are on the body when the ears come off and go back on', () => {
    const t = place(lib('gen-switch-24'), 'sfp', 300);
    const [ear, before] = [faceplate(t).ear, spans(t, 'front')];
    const shelf = withForm(t, 'desktop');
    expect(shelf).toMatchObject({ form: 'desktop', units: 0, width: Math.round(482.6 - 2 * ear) });
    spans(shelf, 'front').forEach((s, i) => expect(s.from).toBeCloseTo(before[i].from - ear, 0));
    const again = withForm(shelf, 'rack');
    expect(again).toMatchObject({ units: 1, width: 482.6, height: t.height });
    spans(again, 'front').forEach((s, i) => expect(Math.abs(s.from - before[i].from)).toBeLessThan(0.6));
    expect(withForm(lib('gen-switch-5'), 'wall')).toMatchObject({ form: 'wall', width: 100, height: 26 });
    expect(withForm(lib('gen-switch-5'), 'rack')).toMatchObject({ units: 1, width: 254 });
  });
});

describe('one group of ports', () => {
  const t = withCount(lib('gen-switch-24'), 'sfp', 2);
  it('follows what a socket is usually called when its sort or speed changes', () => {
    expect(labels(withSpeed(t, 'sfp', 10_000), 'sfp')).toEqual(['SFP+ 1', 'SFP+ 2']);
    expect(labels(withSpeed(t, 'sfp', 25_000), 'sfp')).toEqual(['SFP28 1', 'SFP28 2']);
    const usb = withKind(t, 'sfp', 'usb');
    expect(groupOf(usb, 'sfp')).toMatchObject({ kind: 'usb', speed: null, role: 'lan', poe: 'none', prefix: 'USB ' });
    expect(groupOf(withKind(t, 'lan', 'sfp'), 'lan')).toMatchObject({ role: 'uplink', prefix: 'SFP+ ', speed: 10_000, rows: 2 });
    expect(groupOf(withKind(t, 'lan', 'outlet'), 'lan')).toMatchObject({ role: 'power', prefix: '', speed: null });
  });

  it('leaves names alone once someone has written their own', () => {
    const own = setGroup(t, 'sfp', { prefix: 'Fibre ' });
    expect(labels(withSpeed(own, 'sfp', 10_000), 'sfp')).toEqual(['Fibre 1', 'Fibre 2']);
    expect(labels(withKind(own, 'sfp', 'rj45'), 'sfp')).toEqual(['Fibre 1', 'Fibre 2']);
  });

  it('numbers a name when there is more than one of it, and drops the number again', () => {
    const wan = makeTemplate({ id: 'x', maker: '', model: 'x', kind: 'router', groups: [makeGroup({ id: 'wan', kind: 'rj45', count: 1, labels: ['WAN'] })] });
    const two = withCount(wan, 'wan', 2);
    expect(labels(two, 'wan')).toEqual(['WAN 1', 'WAN 2']);
    expect(labels(withCount(two, 'wan', 1), 'wan')).toEqual(['WAN']);
    expect(labels(withCount(t, 'lan', 3), 'lan')).toEqual(['1', '2', '3']);
  });

  it('turns numbers into names and back', () => {
    const named = toNames(t, 'sfp');
    expect(namesToText(groupOf(named, 'sfp')!)).toBe('SFP 1, SFP 2');
    expect(labels(setGroup(named, 'sfp', { labels: textToNames(' Up to the office ,, WAN,, ') }), 'sfp')).toEqual(['Up to the office', 'SFP 2']);
    expect(labels(toNumbers(named, 'sfp'), 'sfp')).toEqual(['SFP 1', 'SFP 2']);
    expect(textToNames('WAN, , LAN;DMZ\nUSB, ')).toEqual(['WAN', '', 'LAN', 'DMZ', 'USB']);
  });
});

describe('adding, copying and moving groups', () => {
  const t = lib('gen-switch-24');
  it('adds every sort of socket with an id of its own, and something that can be saved', () => {
    let all = t;
    for (const kind of PortKind.options) all = addGroup(all, kind, 'rear').t;
    expect(new Set(all.groups.map((g) => g.id)).size).toBe(all.groups.length);
    expect(valid(all)).toBe(true);
  });

  it('carries on from the last number, at the same speed', () => {
    const more = addGroup(setGroup(t, 'lan', { speed: 2500 }), 'rj45', 'front');
    expect(groupOf(more.t, more.id)).toMatchObject({ start: 25, count: 4, speed: 2500 });
    expect(labels(copyGroup(t, 'lan').t, 'lan2')[0]).toBe('25');
    expect(nextNumber(t, { id: 'new', kind: 'sfp', prefix: 'SFP ' })).toBe(5);
    const con = addGroup(t, 'console', 'front');
    expect(labels(con.t, con.id)).toEqual(['Console']);
    expect(labels(copyGroup(con.t, con.id).t, 'con2')).toEqual(['Console 2']);
  });

  it('finds a clear place for a new group once the others have been placed by hand', () => {
    const pinned = place(t, 'sfp', 420);
    const { t: more, id } = addGroup(pinned, 'console', 'front');
    const [lan, sfp, con] = ['lan', 'sfp', id].map((x) => spans(more, 'front').find((s) => s.g.id === x)!);
    expect(groupOf(more, id)!.x).not.toBeNull();
    expect(spans(more, 'front').map((s) => s.from)).toEqual(spans(more, 'front').map((s) => s.from).sort((a, b) => a - b));
    expect(con.from > lan.to || con.to < lan.from).toBe(true);
    expect(con.from > sfp.to || con.to < sfp.from).toBe(true);
  });

  it('swaps groups with their neighbour on the same side only', () => {
    const server = lib('gen-server-1u');
    expect(moveGroup(server, 'nic', -1)).toBe(server);
    expect(moveGroup(server, 'nic', 1).groups.map((g) => g.id)).toEqual(['usb', 'mgmt', 'nic', 'psu']);
    expect(moveGroup(server, 'psu', 1)).toBe(server);
  });

  it('swaps two that were placed by hand inside the room they share', () => {
    const t = place(lib('gen-server-1u'), 'mgmt', 120);
    const [nic, mgmt] = spans(t, 'rear');
    const swapped = moveGroup(t, 'mgmt', -1);
    const [first, second, ...rest] = spans(swapped, 'rear');
    expect([first.g.id, second.g.id]).toEqual(['mgmt', 'nic']);
    expect(first.from).toBeCloseTo(nic.from, 0);
    expect(second.to).toBeCloseTo(mgmt.to, 0);
    expect(rest.map((s) => Math.round(s.from))).toEqual(spans(t, 'rear').slice(2).map((s) => Math.round(s.from)));
    expect(moveGroup(swapped, 'mgmt', 1).groups.map((g) => g.id)).toEqual(t.groups.map((g) => g.id));
  });

  it('can put back a group that was taken away', () => {
    const [lan] = t.groups;
    const without = removeGroup(t, 'lan');
    expect(without.groups.map((g) => g.id)).toEqual(['sfp', 'in']);
    expect(putBack(without, lan, 0).groups).toEqual(t.groups);
    expect(putBack(t, lan, 0)).toBe(t);
  });
});

describe('placing a group by hand', () => {
  const t = lib('gen-switch-48');
  it('moves only that one, and pins the others where they were drawn', () => {
    const before = spans(t, 'front');
    const moved = place(t, 'lan', 60);
    const after = spans(moved, 'front');
    expect(after[0].from).toBe(60);
    expect(after[1].from).toBeCloseTo(before[1].from, 0);
    expect(placedByHand(moved, 'front')).toBe(true);
    expect(placedByHand(moved, 'rear')).toBe(false);
    expect(spaceOut(moved, 'front').groups).toEqual(t.groups);
  });

  it('lists them left to right again after one is pulled past another, and spaces them out that way', () => {
    const past = place(t, 'sfp', 30);
    expect(past.groups.map((g) => g.id)).toEqual(['lan', 'sfp', 'in']);
    expect(leftToRight(past, 'front').groups.map((g) => g.id)).toEqual(['sfp', 'lan', 'in']);
    expect(spaceOut(past, 'front').groups.map((g) => [g.id, g.x])).toEqual([['sfp', null], ['lan', null], ['in', null]]);
    expect(finished(past).groups.map((g) => g.id)).toEqual(['sfp', 'lan', 'in']);
    expect(leftToRight(t, 'front')).toBe(t);
  });

  it('forgets the place when the group goes round the back', () => {
    const back = withSide(place(t, 'sfp', 400), 'sfp', 'rear');
    expect(groupOf(back, 'sfp')).toMatchObject({ face: 'rear', x: null });
    expect(back.groups.at(-1)!.id).toBe('sfp');
  });
});

describe('while a box is half typed', () => {
  const t = lib('gen-switch-24');
  it('always has something to draw, close to what was there', () => {
    const cleared = setGroup(t, 'lan', { count: NaN });
    expect(groupOf(drawable(cleared, t), 'lan')!.count).toBe(24);
    expect(groupOf(drawable(setGroup(t, 'lan', { count: 500 }), t), 'lan')!.count).toBe(96);
    expect(drawable({ ...t, width: 3, height: NaN, depth: -1 }, t)).toMatchObject({ width: 10, height: t.height, depth: 5 });
    expect(drawable(t)).toBe(t);
  });

  it('survives any rubbish at all', () => {
    const rubbish = [NaN, Infinity, -Infinity, -1, 0, 0.5, 1e9, 13];
    for (const a of rubbish) for (const b of rubbish) {
      const bad: Template = { ...t, units: a, width: b, height: a, depth: b, groups: t.groups.map((g) => ({ ...g, count: a, rows: b, start: a, block: b, x: a, speed: b, prefix: 'x'.repeat(40), labels: Array(200).fill('y'.repeat(40)) })) };
      const d = drawable(bad);
      expect(Template.safeParse({ ...d, model: 'x' }).success, `${a} ${b}`).toBe(true);
      for (const box of faceplate(d).front) expect(Number.isFinite(box.x + box.y + box.w + box.h)).toBe(true);
    }
  });
});

describe('whether there is anything to lose', () => {
  const t = startFrom(lib('gen-switch-24'));
  it('looks at everything but the id, whatever order it was written down in', () => {
    const turned = Object.fromEntries(Object.entries(startFrom(lib('gen-switch-24'))).reverse()) as Template;
    expect(unchanged(turned, t)).toBe(true);
    expect(unchanged({ ...t, model: 'x' }, t)).toBe(false);
    expect(unchanged(setGroup(t, 'sfp', { x: 12 }), t)).toBe(false);
    expect(unchanged(removeGroup(t, 'sfp'), t)).toBe(false);
  });
});

describe('finishing', () => {
  it('drops PoE and purpose when it has become a patch panel, but only then, so changing back loses nothing', () => {
    const t = { ...lib('ubnt-udm-se'), kind: 'patch-panel' as const };
    expect(t.groups.some((g) => g.poe !== 'none') && t.groups.some((g) => g.role === 'wan')).toBe(true);
    const done = finished(t);
    expect(done.groups.every((g) => g.poe === 'none')).toBe(true);
    expect(done.groups.filter((g) => !isPowerPort(g.kind)).every((g) => g.role === 'lan')).toBe(true);
    expect(finished({ ...t, kind: 'router' }).groups.map((g) => [g.poe, g.role])).toEqual(t.groups.map((g) => [g.poe, g.role]));
  });

  it('tidies spaces, names nobody can see, and PoE on sockets that can’t have it', () => {
    const t = setGroup(lib('gen-switch-24'), 'sfp', { labels: ['A', 'B', 'C', 'D', 'E'], poe: 'at' });
    const done = finished({ ...t, maker: ' TP-Link ', model: ' SG1016 ', source: ' https://example.com/x ' });
    expect(done).toMatchObject({ maker: 'TP-Link', model: 'SG1016', source: 'https://example.com/x', custom: true });
    expect(groupOf(done, 'sfp')).toMatchObject({ labels: ['A', 'B', 'C', 'D'], poe: 'none' });
    for (const each of LIBRARY) expect(valid(startFrom(each)), each.id).toBe(true);
  });
});
