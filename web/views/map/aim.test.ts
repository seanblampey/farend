import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { around, boxesFor } from './aim.ts';
import { wayBack, whatStops } from './follow.ts';
import { holds } from './move/view.ts';
import type { Box } from './plan/flat.ts';
import { planMap } from './plan/plan.ts';
import { wiringOf } from './plan/wiring.ts';

const site = demoSite();
const w = wiringOf(site);
const plan = planMap(site, { by: 'cable', shape: 'wide' });
const of = (id: string): Box => plan.things.get(id) as Box;

describe('what to bring into sight', () => {
  it('is the whole way back, then the thing with what it is plugged into, then the thing', () => {
    const hit = { type: 'thing', id: 'cam-carpark' } as const;
    const up = w.things.get('cam-carpark')?.up?.id as string;
    const [way, pair, self] = boxesFor(plan, w, hit, wayBack(w, hit));
    for (const id of ['cam-carpark', up, 'firewall', 'nbn']) expect(holds(way, of(id)), id).toBe(true);
    for (const id of ['cam-carpark', up]) expect(holds(pair, of(id)), id).toBe(true);
    expect(holds(pair, of('nbn'))).toBe(false);
    expect(holds(self, of('cam-carpark'))).toBe(true);
    expect(self.h).toBe(of('cam-carpark').h);
  });
  it('is everything that stops, when that is the question', () => {
    const hit = { type: 'thing', id: 'office-switch' } as const;
    const stops = whatStops(site, w, hit);
    const [all] = boxesFor(plan, w, hit, wayBack(w, hit), stops);
    for (const id of [...stops.things, 'office-switch']) expect(holds(all, of(id)), id).toBe(true);
  });
  it('makes do with fewer and fewer of the nearest, when everything it stops is too much for the screen', () => {
    const hit = { type: 'thing', id: 'core' } as const;
    const stops = whatStops(site, w, hit);
    const boxes = boxesFor(plan, w, hit, wayBack(w, hit), stops);
    const held = boxes.map((b) => [...stops.things].filter((id) => holds(b, of(id))).length);
    expect(held[0]).toBe(33);
    expect(held).toEqual([...held].sort((a, b) => b - a));
    expect(new Set(held).size).toBeGreaterThan(5);
    for (const b of boxes) expect(holds(b, of('core'))).toBe(true);
    expect(boxes.at(-1)).toMatchObject({ w: of('core').w, h: of('core').h });
  });
  it('is the way back all the same when nothing else stops', () => {
    const hit = { type: 'thing', id: 'till-2' } as const;
    expect(boxesFor(plan, w, hit, wayBack(w, hit), whatStops(site, w, hit))).toEqual(boxesFor(plan, w, hit, wayBack(w, hit)));
  });
  it('is just the thing for something with no cables', () => {
    const hit = { type: 'thing', id: 'pack-ups' } as const;
    expect(new Set(boxesFor(plan, w, hit, wayBack(w, hit)).map((b) => JSON.stringify(b))).size).toBe(1);
  });
  it('is nothing for nothing', () => { expect(boxesFor(plan, w, null, { things: [], leads: [] })).toEqual([]); expect(around([undefined])).toBeNull(); });
});
