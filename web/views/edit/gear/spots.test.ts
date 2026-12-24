import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { LIBRARY } from '../../../../shared/library/index.ts';
import { lookup, unitsHigh } from '../../../../shared/lookup.ts';
import { makeDevice, makeRack, makeSite } from '../../../../shared/make.ts';
import { applyOps } from '../../../../shared/ops.ts';
import type { Device, Site, Template } from '../../../../shared/schema.ts';
import { cornerOf, drawingOf } from './SlimRack.tsx';
import { bestSpot, besideWords, fitsAround, inRackPlace, spotAfter, spotAt, spotsIn, stepSpot, whyNowhere } from './spots.ts';

const type = (id: string): Template => LIBRARY.find((t) => t.id === id) as Template;
const site = demoSite();
const units = (rackId: string, id: string): number[] => spotsIn(site, rackId, type(id)).map((x) => x.u);
const add = (s: Site, t: Template, d: Partial<Device>): Site => applyOps(s, [{ op: 'template.put', template: t }, { op: 'device.add', device: makeDevice({ name: 'New', kind: t.kind, templateId: t.id, place: { type: 'room', roomId: null, spot: '' }, ...d }) }]).site;

describe('places in a rack', () => {
  it('offers only empty units, top to bottom', () => {
    expect(units('rack-main', 'gen-switch-24')).toEqual([18, 15, 10, 9, 8, 7, 6, 5]);
    expect(units('rack-pack', 'gen-switch-24')).toEqual([6, 5, 4, 3]);
  });
  it('offers tall gear only gaps that are tall enough', () => {
    expect(units('rack-main', 'gen-ups-2u')).toEqual([9, 8, 7, 6, 5]);
  });
  it('never offers a place that would be refused', () => {
    for (const t of LIBRARY) for (const rack of site.racks) for (const side of ['front', 'rear'] as const) {
      for (const x of spotsIn(site, rack.id, t, side)) expect(() => add(site, t, { place: inRackPlace(rack.id, x, side) }), `${t.id} in ${rack.id} at ${x.u}/${x.offset}`).not.toThrow();
    }
  });
  it('gives the back of the rack its own places', () => {
    expect(spotsIn(site, 'rack-main', type('gen-pdu-1u'), 'rear')).toHaveLength(24);
  });
  it('does not count a device as being in its own way', () => {
    expect(spotsIn(site, 'rack-main', type('gen-switch-48-poe'), 'front', 'core').map((x) => x.u)).toContain(22);
    expect(units('rack-main', 'gen-switch-48-poe')).not.toContain(22);
  });
});

describe('small gear', () => {
  const smart = type('gen-iot'); // 80 mm wide
  it('is measured from the left as you stand in front of it, so from the other side it is as far from the right', () => {
    const rack = makeRack({ id: 'k', name: 'Rack', kind: 'open', units: 6 });
    const inside = drawingOf(rack).inside;
    const near = cornerOf(rack, smart, { u: 2, offset: 30 });
    expect(near.x).toBe(30);
    expect(cornerOf(rack, smart, { u: 2, offset: 30 }, false)).toEqual({ x: inside - 30 - smart.width, y: near.y });
  });
  it('goes in the gaps on a shelf, clear of what is already there', () => {
    const shelf = spotsIn(site, 'rack-main', smart).filter((x) => !x.bare);
    expect(shelf.map((x) => x.u)).toEqual([16]);
    expect(shelf[0].offset).toBeGreaterThanOrEqual(380);
  });
  it('can have an empty unit when a shelf goes in with it', () => {
    const spots = spotsIn(site, 'rack-main', type('gen-switch-5'));
    expect(spots.every((x) => x.bare)).toBe(true);
    expect(spots.map((x) => x.u)).toEqual([18, 15, 10, 9, 8, 7, 6, 5]);
  });
  it('needs no shelf in a set of shelves, and fills each one from the left', () => {
    const rack = makeRack({ id: 'k', name: 'Cupboard shelves', kind: 'shelf', units: 3 });
    let s = makeSite({ name: 'Hall', racks: [rack] });
    const t = type('gen-switch-5');
    const offsets: number[] = [];
    for (let i = 0; i < 4; i++) {
      const spot = bestSpot(spotsIn(s, 'k', t), t);
      expect(spot).toMatchObject({ u: 3, bare: false });
      offsets.push(spot?.offset ?? -1);
      s = add(s, t, { place: inRackPlace('k', spot as { u: number; offset: number }, 'front') });
    }
    expect(offsets).toEqual([24, 136, 248, 360]);
    expect(bestSpot(spotsIn(s, 'k', t), t)?.u).toBe(2);
  });
});

describe('where to start', () => {
  it('puts heavy gear low and everything else high', () => {
    expect(bestSpot(spotsIn(site, 'rack-main', type('gen-ups-2u')), type('gen-ups-2u'))?.u).toBe(5);
    expect(bestSpot(spotsIn(site, 'rack-main', type('gen-switch-24')), type('gen-switch-24'))?.u).toBe(18);
  });
  it('uses the unit someone picked, or the closest place to it', () => {
    const t = type('gen-switch-24');
    expect(bestSpot(spotsIn(site, 'rack-main', t), t, 8)?.u).toBe(8);
    const ups = type('gen-ups-2u');
    expect(bestSpot(spotsIn(site, 'rack-main', ups), ups, 10)?.u).toBe(9);
    expect(bestSpot(spotsIn(site, 'rack-main', ups), ups, 15)?.u).toBe(9);
    expect(bestSpot([], t, 8)).toBeNull();
  });
  it('knows what fits around a unit', () => {
    const at = (u: number) => inRackPlace('rack-main', { u, offset: 0 }, 'front');
    expect(fitsAround(site, at(15), type('gen-switch-24'))).toBe(true);
    expect(fitsAround(site, at(15), type('gen-ups-2u'))).toBe(false);
    expect(fitsAround(site, at(10), type('gen-ups-2u'))).toBe(true);
    expect(fitsAround(site, at(10), type('gen-tv'))).toBe(false);
  });
});

describe('adding several in a row', () => {
  it('goes down the rack', () => {
    const t = type('gen-switch-24');
    expect(spotAfter(spotsIn(site, 'rack-main', t), t, { u: 10, offset: 0 })?.u).toBe(9);
    expect(spotAfter(spotsIn(site, 'rack-main', t), t, { u: 15, offset: 0 })?.u).toBe(15);
    const ups = type('gen-ups-2u');
    const one = add(site, ups, { place: inRackPlace('rack-main', { u: 9, offset: 0 }, 'front') });
    expect(spotAfter(spotsIn(one, 'rack-main', ups), ups, { u: 9, offset: 0 })?.u).toBe(7);
  });
  it('fills up a shelf before starting on the next one', () => {
    const t = type('gen-switch-5');
    const s = add(site, type('gen-shelf-1u') ?? (LIBRARY.find((x) => x.kind === 'shelf') as Template), { name: 'Shelf', place: inRackPlace('rack-main', { u: 8, offset: 0 }, 'front') });
    const one = add(s, t, { place: inRackPlace('rack-main', { u: 8, offset: 24 }, 'front') });
    expect(spotAfter(spotsIn(one, 'rack-main', t), t, { u: 8, offset: 24 })).toMatchObject({ u: 8, offset: 136, bare: false });
  });
});

describe('moving around the places', () => {
  const t = type('gen-switch-24');
  const spots = spotsIn(site, 'rack-main', t);
  it('steps over units that are taken', () => {
    expect(stepSpot(spots, { u: 18, offset: 0 }, 1)?.u).toBe(15);
    expect(stepSpot(spots, { u: 15, offset: 0 }, -1)?.u).toBe(18);
    expect(stepSpot(spots, { u: 18, offset: 0 }, -1)).toBeNull();
    expect(stepSpot(spots, { u: 22, offset: 0 }, 1)?.u).toBe(18);
  });
  it('finds the place under the mouse', () => {
    expect(spotAt(spots, t, 7, 200)?.u).toBe(7);
    expect(spotAt(spots, t, 17, 200)).toBeNull();
    const ups = type('gen-ups-2u');
    expect(spotAt(spotsIn(site, 'rack-main', ups), ups, 10, 200)?.u).toBe(9);
  });
});

describe('saying where it is', () => {
  const words = (u: number, id = 'gen-switch-24', offset = 0) => besideWords(site, inRackPlace('rack-main', { u, offset }, 'front'), type(id));
  it('names what is above and below', () => {
    expect(words(15)).toBe('between a shelf and Camera recorder');
    expect(words(10)).toBe('just under Backup storage');
    expect(words(5)).toBe('just above Power strip');
    expect(words(7)).toBe('');
  });
  it('names what small gear is beside', () => expect(words(16, 'gen-iot', 392)).toBe('right of 4G backup modem'));
});

describe('when there is nowhere', () => {
  it('says what is wrong with each rack', () => {
    const small = makeSite({ name: 'x', racks: [makeRack({ id: 'k', name: 'Hall cabinet', inches: 10, units: 4 }), makeRack({ id: 'one', name: 'Tiny rack', units: 1 })] });
    const rack = (id: string) => lookup(small).rack.get(id)!;
    expect(whyNowhere(small, rack('k'), type('gen-switch-24'), 'front')).toBe('It is 48 cm wide, and Hall cabinet only has room for 25 cm.');
    expect(whyNowhere(small, rack('one'), type('gen-ups-2u'), 'front')).toBe('It needs 2 units, and Tiny rack only has 1.');
    expect(whyNowhere(site, lookup(site).rack.get('rack-main')!, type('gen-switch-24'), 'front')).toBe('');
    expect(unitsHigh(type('gen-storage'))).toBe(4);
    expect(whyNowhere(site, lookup(site).rack.get('rack-main')!, { ...type('gen-ups-2u'), units: 7 }, 'front')).toBe('Main rack doesn’t have 7 units free in a row.');
  });
});
