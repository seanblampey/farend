import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { whereIs } from '../../shared/lookup.ts';
import { makeCable, makeDevice, makeRack, makeSite, placeEnd, portEnd } from '../../shared/make.ts';
import { applyOps } from '../../shared/ops.ts';
import type { Device, Op, Rack, Site } from '../../shared/schema.ts';
import { GENERIC } from '../../shared/library/generic.ts';
import { RackDrawing } from './RackDrawing.tsx';
import { inView, sideWith } from './side.ts';

const jack = (deviceId: string, portId: string) => ({ deviceId, portId });

describe('the drawing turns over', () => {
  const site = demoSite();
  test('for a jack on the other side', () => {
    expect(sideWith(site, jack('core', 'in-1'), 'front')).toBe('rear');
    expect(sideWith(site, jack('core', 'lan-17'), 'rear')).toBe('front');
  });
  test('but stays put for one that can be seen already', () => {
    expect(sideWith(site, jack('core', 'lan-17'), 'front')).toBe('front');
    expect(sideWith(site, jack('core', 'in-1'), 'rear')).toBe('rear');
    for (const side of ['front', 'rear'] as const) expect(sideWith(site, jack('panel-a', 'p-17'), side)).toBe(side); // a panel's jacks show on both
  });
  test('or that is nowhere to be seen', () => {
    expect(sideWith(site, jack('core', 'lan-900'), 'rear')).toBe('rear');
    expect(sideWith(site, jack('gone', 'lan-1'), 'front')).toBe('front');
    expect(sideWith(site, jack('till-1', 'lan-1'), 'rear')).toBe('rear'); // not in a rack
  });
});

/** A small rack with gear bolted to either side of it. */
function rackWith(gear: (Partial<Device> & Pick<Device, 'name' | 'place'>)[], kind: Rack['kind'] = 'floor', more: Op[] = []): Site {
  const templates = ['gen-switch-24', 'gen-panel-24', 'gen-pdu-1u', 'gen-switch-8', 'gen-shelf-1u'].map((id) => GENERIC.find((t) => t.id === id) ?? (() => { throw new Error(`No ${id}`); })());
  return applyOps(makeSite({ id: 's', name: 'S' }), [
    ...templates.map((template): Op => ({ op: 'template.put', template })), { op: 'rack.add', rack: makeRack({ id: 'r', name: 'Rack', kind, units: 12 }) },
    ...gear.map((d): Op => ({ op: 'device.add', device: makeDevice({ kind: 'switch', templateId: 'gen-switch-24', ...d }) })), ...more,
  ]).site;
}
const at = (u: number, side: 'front' | 'rear', offset = 0): Device['place'] => ({ type: 'rack', rackId: 'r', u, side, offset });
const seen = (site: Site, side: 'front' | 'rear'): string[] => inView(site, 'r', side).map((x) => `${x.d.id} ${x.face}`);
const drawn = (site: Site, side: 'front' | 'rear'): string => renderToStaticMarkup(createElement(RackDrawing, { site, rackId: 'r', side, names: { px: 620, rem: 16 }, onPick: () => {} }));
/** How far across the inside of the rack something is drawn, in millimetres. */
const across = (site: Site, side: 'front' | 'rear', name: string): number => {
  const [, x] = new RegExp(`<g transform="translate\\(([\\d.]+) [^>]*aria-label="${name}[",]`).exec(drawn(site, side)) ?? [];
  return Number(x) - 22;
};

describe('gear bolted to the back of a rack', () => {
  const site = rackWith([
    { id: 'sw', name: 'Switch in front', place: at(5, 'front') }, { id: 'strip', name: 'Strip behind', kind: 'pdu', templateId: 'gen-pdu-1u', place: at(5, 'rear') },
    { id: 'alone', name: 'Backwards switch', place: at(3, 'rear') },
  ]);
  test('is hidden by whatever is in front of it, and shows its back where nothing is', () => {
    expect(seen(site, 'front')).toEqual(['alone rear', 'sw front']);
    expect(seen(site, 'rear')).toEqual(['strip front', 'alone front']);
    expect(drawn(site, 'front')).not.toContain('Strip behind');
    expect(drawn(site, 'rear')).not.toContain('Switch in front');
    expect(sideWith(site, jack('alone', 'lan-3'), 'front')).toBe('rear');
  });
  test('says so wherever it says where it is', () => {
    expect(site.devices.map((d) => whereIs(site, d))).toEqual(['Rack, unit 5', 'Rack, unit 5 at the back', 'Rack, unit 3 at the back']);
  });
  test('faces the room like everything else when the rack is a set of shelves', () => {
    const shelves = rackWith([{ id: 'box', name: 'Box', templateId: 'gen-switch-8', place: at(3, 'rear', 40) }], 'shelf');
    expect([seen(shelves, 'front'), seen(shelves, 'rear')]).toEqual([['box front'], ['box rear']]);
    expect(whereIs(shelves, shelves.devices[0])).toBe('Rack, unit 3');
    expect(across(shelves, 'front', 'Box')).toBe(40);
  });
  test('is still seen when what is nearer covers only part of it', () => {
    const tall = rackWith([{ id: 'two', name: 'Two high', templateId: 'gen-switch-24', place: at(5, 'rear') }, { id: 'small', name: 'Small', templateId: 'gen-switch-8', place: at(5, 'front') }]);
    expect(seen(tall, 'front')).toEqual(['two rear', 'small front']); // the nearer one is drawn over the top
  });
  test('is measured from the left as you stand in front of it, like in 3D', () => {
    const small = rackWith([{ id: 'a', name: 'Near', templateId: 'gen-switch-8', place: at(5, 'front', 40) }, { id: 'b', name: 'Far', templateId: 'gen-switch-8', place: at(3, 'rear', 40) }]);
    const inside = 482.6 - small.templates['gen-switch-8'].width;
    expect([across(small, 'front', 'Near'), across(small, 'rear', 'Far')]).toEqual([40, 40]);
    for (const x of [across(small, 'rear', 'Near'), across(small, 'front', 'Far')]) expect(x).toBeCloseTo(inside - 40);
  });
  test('shows a lead of a colour nobody has said as plugged in, not as an empty jack', () => {
    const plugged = (color: string | null): number => (drawn(rackWith([{ id: 'sw', name: 'Switch', place: at(5, 'front') }], 'floor', [{ op: 'cable.add', cable: makeCable({ a: portEnd('sw', 'lan-1'), b: placeEnd('Desk'), color }) }]), 'front').match(/class="[^"]*plug/g) ?? []).length;
    expect([plugged('#c8322b'), plugged(null)]).toEqual([1, 1]);
  });
  test('shows the lead in the front of a panel to whoever is in front of the panel', () => {
    const panel = rackWith([{ id: 'p', name: 'Panel', kind: 'patch-panel', templateId: 'gen-panel-24', place: at(5, 'rear') }], 'floor', [
      { op: 'cable.add', cable: makeCable({ id: 'lead', a: portEnd('p', 'p-1'), b: placeEnd('Desk'), color: '#c8322b' }) }, { op: 'cable.add', cable: makeCable({ id: 'wall', a: portEnd('p', 'p-1', 'back'), b: placeEnd('Wall'), color: '#2563c9' }) },
    ]);
    expect(drawn(panel, 'rear')).toContain('#c8322b');
    expect(drawn(panel, 'rear')).not.toContain('#2563c9');
    expect(drawn(panel, 'front')).toContain('#2563c9');
    expect(drawn(panel, 'front')).not.toContain('#c8322b');
  });
});
