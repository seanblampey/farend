import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { lookup, templateOf } from '../../../shared/lookup.ts';
import { FIRST_RACK, makeDevice, makeRack, makeSite } from '../../../shared/make.ts';
import { applyOps } from '../../../shared/ops.ts';
import { GENERIC } from '../../../shared/library/generic.ts';
import type { Device, Site } from '../../../shared/schema.ts';
import { fillRack, goesIn, nowhereToGo, sayFilled, unracked } from './fill.ts';

const NOWHERE = { type: 'room', roomId: null, spot: '' } as const;
const gear = (name: string, templateId: string): Device => {
  const t = GENERIC.find((x) => x.id === templateId)!;
  return makeDevice({ name, kind: t.kind, templateId, place: NOWHERE });
};
const site = (devices: Device[], units = 24): Site => makeSite({
  name: 'Test', racks: [makeRack({ id: 'main', name: 'Main rack', units })], devices,
  templates: Object.fromEntries(devices.map((d) => [d.templateId, GENERIC.find((t) => t.id === d.templateId)!])),
});
/** Names from the top of the rack to the bottom. */
const topDown = (s: Site): string[] => (lookup(s).inRack.get('main') ?? []).filter((d) => d.place.type === 'rack')
  .sort((a, b) => (b.place.type === 'rack' ? b.place.u : 0) - (a.place.type === 'rack' ? a.place.u : 0)).map((d) => d.name);

describe('gear waiting for a rack', () => {
  it('is only what usually goes in one, and has no place yet', () => {
    const s = site([gear('Till', 'gen-till'), gear('Access point', 'gen-ap'), gear('Switch', 'gen-switch-24-poe'), gear('Battery', 'gen-ups-2u'),
      { ...gear('Office switch', 'gen-switch-8-poe'), place: { type: 'room', roomId: null, spot: 'Under the front desk' } }]);
    expect(unracked(s).map((d) => d.name)).toEqual(['Switch', 'Battery']);
  });
  it('is empty once everything has a place', () => { expect(unracked(demoSite())).toEqual([]); });
  it('takes in rack gear that came with only a room, as from a spreadsheet, where that room has a rack', () => {
    const inRoom = (d: Device, roomId: string, spot = ''): Device => ({ ...d, place: { type: 'room', roomId, spot } });
    const s: Site = {
      ...site([
        inRoom(gear('Switch 1', 'gen-switch-24-poe'), 'cupboard'), inRoom(gear('Switch 2', 'gen-switch-24-poe'), 'office'), inRoom(gear('Switch 3', 'gen-switch-24-poe'), 'cupboard', 'On the wall'),
        inRoom(gear('Little switch', 'gen-switch-8-poe'), 'cupboard'), inRoom(gear('Access point', 'gen-ap'), 'cupboard'), gear('Switch 4', 'gen-switch-24-poe'),
      ]),
      rooms: [{ id: 'cupboard', name: 'Comms cupboard' }, { id: 'office', name: 'Office' }],
      racks: [makeRack({ id: 'main', name: 'Main rack', units: 24, roomId: 'cupboard' })],
    };
    expect(unracked(s).map((d) => d.name)).toEqual(['Switch 1', 'Switch 4']);
    expect(unracked({ ...s, racks: [] }).map((d) => d.name)).toEqual(['Switch 4']);
  });
  it('only goes in a rack in the room it is in, when it has one', () => {
    const [here, anywhere] = [{ ...gear('Switch 1', 'gen-switch-24-poe'), place: { type: 'room', roomId: 'cupboard', spot: '' } as const }, gear('Switch 2', 'gen-switch-24-poe')];
    const [inIt, elsewhere] = [makeRack({ name: 'Main rack', roomId: 'cupboard' }), makeRack({ name: 'Second rack', roomId: 'office' })];
    expect(goesIn(inIt, [here, anywhere])).toEqual([here, anywhere]);
    expect(goesIn(elsewhere, [here, anywhere])).toEqual([anywhere]);
  });
  it('starts with the switch that has the most plugged into it', () => {
    const demo = demoSite();
    const loose = { ...demo, devices: demo.devices.map((d) => (d.kind === 'switch' ? { ...d, place: NOWHERE } : d)) };
    expect(unracked(loose)[0].id).toBe('core');
  });
});

describe('filling a rack', () => {
  it('puts the network at the top and heavy things at the bottom', () => {
    const s = site([gear('Server', 'gen-server-1u'), gear('Battery', 'gen-ups-2u'), gear('Switch', 'gen-switch-24-poe'), gear('Panel', 'gen-panel-24')]);
    const { ops, left } = fillRack(s, 'main', unracked(s));
    expect(left).toEqual([]);
    expect(topDown(applyOps(s, ops).site)).toEqual(['Panel', 'Switch', 'Server', 'Battery']);
  });
  it('stands small gear side by side on one shelf', () => {
    const s = site([gear('Internet box', 'gen-modem-fiber'), gear('Router', 'gen-router')]);
    const after = applyOps(s, fillRack(s, 'main', unracked(s)).ops).site;
    expect(after.devices.filter((d) => d.kind === 'shelf')).toHaveLength(1);
    const [a, b] = ['Internet box', 'Router'].map((n) => after.devices.find((d) => d.name === n)!.place);
    expect(a.type === 'rack' && b.type === 'rack' && a.u === b.u && a.offset !== b.offset).toBe(true);
  });
  it('leaves out what does not fit, and fills the rest', () => {
    const s = site([...Array.from({ length: 4 }, (_, i) => gear(`Switch ${i + 1}`, 'gen-switch-24-poe')), gear('Battery', 'gen-ups-2u')], 3);
    const { ops, left } = fillRack(s, 'main', unracked(s));
    expect(left.map((d) => d.name)).toEqual(['Switch 4', 'Battery']);
    expect(topDown(applyOps(s, ops).site)).toEqual(['Switch 1', 'Switch 2', 'Switch 3']);
  });
  describe('that nobody has measured', () => {
    const guessed = (devices: Device[], more: Partial<Site['racks'][number]> = {}): Site => ({ ...site(devices), racks: [makeRack({ id: 'main', ...FIRST_RACK, ...more })] });
    const switches = (n: number): Device[] => Array.from({ length: n }, (_, i) => gear(`Switch ${i + 1}`, 'gen-switch-24-poe'));

    it('keeps the height it started with while everything fits', () => {
      const s = guessed(switches(12));
      const { left, units, ops } = fillRack(s, 'main', unracked(s));
      expect([left, units]).toEqual([[], undefined]);
      expect(applyOps(s, ops).site.racks[0].units).toBe(12);
    });
    it('grows to the next height racks come in, as part of the same change', () => {
      const s = guessed(switches(13));
      const { left, units, ops } = fillRack(s, 'main', unracked(s));
      expect([left, units]).toEqual([[], 15]);
      const { site: after, undo } = applyOps(s, ops);
      expect(after.racks[0]).toMatchObject({ units: 15, kind: 'wall' });
      expect(topDown(after)).toHaveLength(13);
      expect(applyOps(after, undo).site.racks).toEqual(s.racks);
    });
    it('stands on the floor once it is too tall for a wall', () => {
      const s = guessed(switches(23));
      expect(applyOps(s, fillRack(s, 'main', unracked(s)).ops).site.racks[0]).toMatchObject({ units: 24, kind: 'floor', depth: 800 });
    });
    it('fits as much as the tallest rack holds, and says what is left', () => {
      const s = guessed(switches(50));
      const { left, units } = fillRack(s, 'main', unracked(s));
      expect([left.length, units]).toEqual([2, 48]);
    });
    it('stays as it is once somebody has changed its size, or put something in it', () => {
      const measured = guessed(switches(13), { units: 9 });
      expect(fillRack(measured, 'main', unracked(measured))).toMatchObject({ left: { length: 4 } });
      expect(fillRack(measured, 'main', unracked(measured)).units).toBeUndefined();
      const [first, ...rest] = switches(14);
      const used = guessed([{ ...first, place: { type: 'rack', rackId: 'main', u: 12, offset: 0, side: 'front' } }, ...rest]);
      expect(fillRack(used, 'main', unracked(used)).units).toBeUndefined();
      expect(fillRack(used, 'main', unracked(used)).left).toHaveLength(2);
    });
  });
  it('says when none of it can go anywhere', () => {
    const s = site([gear('Switch', 'gen-switch-24-poe'), gear('Battery', 'gen-ups-2u'), gear('Second switch', 'gen-switch-24-poe')], 1);
    expect(nowhereToGo(s, unracked(s))).toBe(false);
    const after = applyOps(s, fillRack(s, 'main', unracked(s)).ops).site;
    expect(unracked(after).map((d) => d.name)).toHaveLength(2);
    expect(nowhereToGo(after, unracked(after))).toBe(true);
    expect(nowhereToGo(after, [])).toBe(false);
    expect(nowhereToGo({ ...after, racks: [...after.racks, makeRack({ id: 'second', name: 'Second rack', units: 2 })] }, unracked(after))).toBe(false);
  });
  it('never moves what is already there', () => {
    const demo = demoSite();
    const loose: Site = { ...demo, devices: demo.devices.map((d) => (['core', 'ups'].includes(d.id) ? { ...d, place: NOWHERE } : d)) };
    const { ops } = fillRack(loose, 'rack-main', unracked(loose));
    const after = applyOps(loose, ops).site;
    for (const d of loose.devices) if (d.place.type === 'rack') expect(lookup(after).device.get(d.id)!.place).toEqual(d.place);
    for (const id of ['core', 'ups']) expect(lookup(after).device.get(id)!.place.type).toBe('rack');
    expect(templateOf(after, lookup(after).device.get('core')!).form).toBe('rack');
  });
  it('says what went in, with the shelves it added for small gear', () => {
    const says = (devices: Device[], units?: number): string => { const s = site(devices, units); const gear = unracked(s); return sayFilled('Main rack', gear, fillRack(s, 'main', gear)); };
    expect(says([gear('Core switch', 'gen-switch-24-poe')])).toBe('Core switch put in Main rack');
    expect(says([gear('Internet box', 'gen-modem-fiber')])).toBe('Internet box and a shelf put in Main rack');
    expect(says([gear('Internet box', 'gen-modem-fiber'), gear('Router', 'gen-router'), gear('Core switch', 'gen-switch-24-poe')])).toBe('3 devices and a shelf put in Main rack');
    expect(says([gear('Core switch', 'gen-switch-24-poe'), gear('Second switch', 'gen-switch-24-poe')], 1)).toBe('Core switch put in Main rack. 1 didn’t fit');
    const guess = { ...site(Array.from({ length: 13 }, (_, i) => gear(`Switch ${i + 1}`, 'gen-switch-24-poe'))), racks: [makeRack({ id: 'main', ...FIRST_RACK })] };
    expect(sayFilled('Main rack', unracked(guess), fillRack(guess, 'main', unracked(guess)))).toBe('13 devices put in Main rack, which is now 15 units tall');
  });
  it('goes back in one step', () => {
    const s = site([gear('Internet box', 'gen-modem-fiber'), gear('Switch', 'gen-switch-24-poe')]);
    const { site: after, undo } = applyOps(s, fillRack(s, 'main', unracked(s)).ops);
    expect(applyOps(after, undo).site.devices).toEqual(s.devices);
  });
});
