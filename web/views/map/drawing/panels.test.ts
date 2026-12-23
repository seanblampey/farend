import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { campus } from '../plan/made-up.ts';
import type { PlacedThing } from '../plan/flat.ts';
import { planMap } from '../plan/plan.ts';
import { wiringOf } from '../plan/wiring.ts';
import { farOf, globeLine, globeSize, lampSize, panelName, smallBox, whereItComesIn } from './panels.ts';

const site = campus(12, 20);
const w = wiringOf(site);
const [byCable, byRoom] = [planMap(site, { by: 'cable', shape: 'wide' }), planMap(site, { by: 'room', shape: 'wide' })];

describe('panels', () => {
  it('hold everything under a switch, by cable', () => {
    const { hubs, inside, plates } = farOf(byCable);
    expect(hubs).toHaveLength(12);
    expect(inside.get('t-3-1')).toBe('sw-3');
    expect(inside.get('sw-3')).toBe('sw-3');
    expect([...plates]).toEqual(expect.arrayContaining(['box', 'router', 'core']));
  });
  it('hold everything in a room, by room', () => {
    const { hubs, plates, groups } = farOf(byRoom);
    expect(hubs).toHaveLength(13);
    expect(plates.size).toBe(0);
    expect(groups).toHaveLength(0);
    expect([...whereItComesIn(byRoom)]).toEqual(['comms']);
  });
  it('are called after their switch or their room', () => {
    expect(panelName(byCable, w, 'sw-3')).toBe('sw-3');
    expect(panelName(byRoom, w, 'comms')).toBe('Comms room');
    expect(panelName(byRoom, w, 'nowhere')).toBe('');
  });
  it('that stand one above the other are the same width', () => {
    const columns = new Map<number, Set<number>>();
    for (const h of farOf(byCable).hubs) columns.set(h.x, (columns.get(h.x) ?? new Set()).add(h.w));
    for (const widths of columns.values()) expect(widths.size).toBe(1);
  });
  it('show the gear in a room only where there is space for it, which is on a phone', () => {
    expect(farOf(byRoom).showsGear).toBe(false);
    expect(farOf(byCable).showsGear).toBe(false);
    expect(farOf(planMap(site, { by: 'room', shape: 'tall' })).showsGear).toBe(true);
    expect(farOf(planMap(site, { by: 'cable', shape: 'tall' })).showsGear).toBe(false);
  });
});

describe('small things', () => {
  it('never close up: a light is always shorter than its row', () => {
    for (const k of [0.7, 0.36, 0.2, 0.15]) expect(lampSize(27, k).h).toBeLessThan(27);
  });
  it('have a globe that stays clear of what is under it on a phone', () => {
    const at = { x: 0, y: 0, w: 200, h: 40 };
    expect(globeSize(at, 0.7)).toBe(9.5);
    expect(globeSize(at, 0.2)).toBeLessThan(7);
    expect(globeSize({ ...at, h: 54 }, 0.2)).toBe(9.5);
  });
  it('take up the space they are drawn in', () => {
    const sample = planMap(demoSite(), { by: 'cable', shape: 'tall' });
    const of = (id: string): PlacedThing => sample.things.get(id) as PlacedThing;
    expect(smallBox(of('core'), 0.3)).toMatchObject({ x: of('core').x, w: of('core').w });
    const lamp = smallBox(of('till-2'), 0.3);
    expect(lamp.y + lamp.h / 2).toBeCloseTo(of('till-2').y + of('till-2').h / 2);
    const globe = smallBox(of('internet.nbn-street'), 0.3);
    expect(globe.y + globe.h / 2).toBeCloseTo(globeLine(of('internet.nbn-street')));
  });
});
