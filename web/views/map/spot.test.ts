import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import type { Site } from '../../../shared/schema.ts';
import { boxOf, furtherOut } from './drawing/signs.ts';
import { stepped } from './move/sight.ts';
import { levelAt, type View } from './move/view.ts';
import type { Box } from './plan/flat.ts';
import { campus } from './plan/made-up.ts';
import { planMap, type Ask, type Plan } from './plan/plan.ts';
import { wiringOf, type Wiring } from './plan/wiring.ts';
import { sameSpot, spotAt } from './spot.ts';

type Shown = { plan: Plan; w: Wiring; light: () => 'off' };
const off = () => 'off' as const;
const show = (site: Site, by: Ask['by'], shape: Ask['shape']): Shown => ({ plan: planMap(site, { by, shape }), w: wiringOf(site), light: off });
const middle = (b: Box, v: View): [number, number] => [(b.x + b.w / 2) * v.k + v.x, (b.y + b.h / 2) * v.k + v.y];
const of = ({ plan }: Shown, id: string): Box => plan.things.get(id) as Box;
/** Where the words are that say this. */
const words = ({ plan, w, light }: Shown, v: View, text: string): [number, number] => {
  const sign = furtherOut(plan, w, levelAt(v.k) === 'far' ? 'far' : 'mid', stepped(v.k), light).signs.find((s) => s.text === text);
  if (!sign) throw new Error(`nothing says ${text}`);
  return middle(boxOf(sign, v.k), v);
};

describe('what the mouse or a finger is on', () => {
  const sample = show(demoSite(), 'cable', 'wide');
  const strip = show(demoSite(), 'cable', 'tall');
  const rooms = show(demoSite(), 'room', 'tall');
  const big = show(campus(12, 20), 'cable', 'wide');
  it('is the thing itself up close', () => {
    const v = { x: 40, y: -30, k: 1.2 };
    for (const id of ['till-2', 'core', 'cam-carpark']) expect(spotAt(sample, v, ...middle(of(sample, id), v), false)).toEqual({ type: 'thing', id });
  });
  it('is a lead when it is close enough to one, and further away counts for a finger', () => {
    const v = { x: 0, y: 0, k: 1 };
    const lead = [...sample.plan.leads.values()].find((k) => sample.w.leads.get(k.id)?.to.thing === 'cam-carpark');
    const [x, y] = lead?.points.at(-2) ?? [0, 0];
    expect(spotAt(sample, v, x - 10, y - 60, true)).toEqual({ type: 'lead', id: lead?.id });
    expect(spotAt(sample, v, x - 10, y - 60, false)).toBeNull();
  });
  it('is a whole list for a finger from further out, where one row is too small to hit', () => {
    const v = { x: 0, y: 0, k: 0.5 };
    const at = middle(of(sample, 'till-2'), v);
    expect(spotAt(sample, v, ...at, true)).toEqual({ type: 'area', id: 'core/room-taproom' });
    expect(spotAt(sample, v, ...at, false)).toEqual({ type: 'thing', id: 'till-2' });
    expect(spotAt(sample, v, ...middle(of(sample, 'core'), v), true)).toEqual({ type: 'thing', id: 'core' });
  });
  it('is a whole panel from far out, and nothing on the bare wall', () => {
    const v = { x: 0, y: 0, k: 0.2 };
    expect(spotAt(big, v, ...middle(of(big, 't-4-3'), v), false)).toEqual({ type: 'area', id: 'sw-4' });
    expect(spotAt(big, v, ...middle(of(big, 'core'), v), false)).toEqual({ type: 'thing', id: 'core' });
    expect(spotAt(big, v, -500, -500, false)).toBeNull();
  });
  it('is whatever the words under it name', () => {
    const v = { x: 12, y: 30, k: 0.19 };
    expect(spotAt(strip, v, ...words(strip, v, 'Firewall'), true)).toEqual({ type: 'thing', id: 'firewall' });
    expect(spotAt(strip, v, ...words(strip, v, 'Office switch'), true)).toEqual({ type: 'area', id: 'office-switch' });
    expect(spotAt(strip, v, ...words(strip, v, 'Taproom'), true)).toEqual({ type: 'area', id: 'core/room-taproom' });
    expect(spotAt(rooms, v, ...words(rooms, v, 'Taproom'), true)).toEqual({ type: 'area', id: 'room-taproom' });
    const mid = { x: 0, y: 0, k: 0.5 };
    expect(spotAt(sample, mid, ...words(sample, mid, 'Taproom'), true)).toEqual({ type: 'area', id: 'core/room-taproom' });
  });
  it('is the gear in a room far out for a mouse, and the whole room for a finger', () => {
    const v = { x: 0, y: 0, k: 0.3 };
    expect(spotAt(rooms, v, ...middle(of(rooms, 'core'), v), false)).toEqual({ type: 'thing', id: 'core' });
    expect(spotAt(rooms, v, ...middle(of(rooms, 'core'), v), true)).toEqual({ type: 'area', id: 'room-comms' });
  });
  it('knows when nothing has changed', () => {
    expect(sameSpot({ type: 'thing', id: 'a' }, { type: 'thing', id: 'a' })).toBe(true);
    expect(sameSpot({ type: 'thing', id: 'a' }, { type: 'lead', id: 'a' })).toBe(false);
    expect(sameSpot(null, { type: 'thing', id: 'a' })).toBe(false);
    expect(sameSpot(null, null)).toBe(true);
  });
});
