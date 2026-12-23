import { describe, expect, it } from 'vitest';
import { demoLive } from '../../../../shared/demo/live.ts';
import { demoSite } from '../../../../shared/demo/site.ts';
import { faceplate } from '../../../../shared/faceplate.ts';
import { lookup, templateOf } from '../../../../shared/lookup.ts';
import { EMPTY_NOTE } from '../../../../shared/make.ts';
import type { PortNote, Site } from '../../../../shared/schema.ts';
import { cropAround, noteChanges, vlansOn } from './port-facts.ts';

describe('what changed on a port', () => {
  const was = { label: 'AP', vlan: 'Staff', note: 'Above the bar', off: false };
  it('is nothing when nothing is different', () => {
    expect(noteChanges(was, was, '17')).toEqual({});
    expect(noteChanges(undefined, EMPTY_NOTE, '17')).toEqual({});
  });
  it('is only the parts that differ, without stray spaces', () => {
    expect(noteChanges(was, { ...was, label: ' Bar AP ' }, '17')).toEqual({ label: 'Bar AP' });
    expect(noteChanges(was, { ...was, off: true, vlan: '' }, '17')).toEqual({ off: true, vlan: '' });
    expect(noteChanges(undefined, { ...EMPTY_NOTE, note: '  \n' }, '17')).toEqual({});
  });
  it('doesn’t keep the number that is printed on the port anyway', () => {
    expect(noteChanges(undefined, { ...EMPTY_NOTE, label: '17' }, '17')).toEqual({});
    expect(noteChanges(was, { ...was, label: '17' }, '17')).toEqual({ label: '' });
  });
});

it('offers each VLAN once, in number order', () => {
  const site = demoSite();
  const here = vlansOn(site, demoLive('2026-12-23T06:00:00.000Z'));
  expect(here.length).toBe(new Set(here).size);
  const on = (...vlans: string[]): Record<string, PortNote> => Object.fromEntries(vlans.map((vlan, i) => [`lan-${i}`, { ...EMPTY_NOTE, vlan }]));
  const named: Site = { ...site, devices: site.devices.map((d, i) => ({ ...d, ports: i === 0 ? on('100 Guests', '20 Staff', '20 Staff') : {} })) };
  expect(vlansOn(named, { ...demoLive('2026-12-23T06:00:00.000Z'), switches: [] })).toEqual(['20 Staff', '100 Guests']);
});

describe('the part of the face to show', () => {
  const l = lookup(demoSite());
  const boxesOn = (id: string) => { const t = templateOf(demoSite(), l.device.get(id)!); return { t, all: faceplate(t).front }; };
  const inside = (b: { x: number; y: number; w: number; h: number }, c: { x: number; y: number; w: number; h: number }) => b.x >= c.x && b.y >= c.y && b.x + b.w <= c.x + c.w && b.y + b.h <= c.y + c.h;
  it('always holds the whole jack', () => {
    for (const d of l.device.values()) { const { t, all } = boxesOn(d.id); for (const b of all) expect(inside(b, cropAround(b, t)), `${d.name} ${b.id}`).toBe(true); }
  });
  it('puts the jack in the middle, and stops at the ends', () => {
    const { t, all } = boxesOn('core');
    const at = (id: string) => { const b = all.find((x) => x.id === id)!; const c = cropAround(b, t); return (b.x + b.w / 2 - c.x) / c.w; };
    expect(at('lan-25')).toBeCloseTo(0.5, 1);
    expect(cropAround(all[0], t).x).toBeGreaterThanOrEqual(-1);
    expect(cropAround(all.at(-1)!, t).x + cropAround(all.at(-1)!, t).w).toBeLessThanOrEqual(t.width + 1);
  });
  it('centres small gear', () => {
    const c = cropAround({ x: 40, y: 10, w: 13, h: 11 }, { width: 100, height: 30 });
    expect(c.x + c.w / 2).toBe(50);
    expect(c.h).toBe(32);
  });
});
