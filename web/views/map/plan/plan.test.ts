import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { STARTERS, starterSite } from '../../../../shared/starters.ts';
import type { Site } from '../../../../shared/schema.ts';
import { crossingsIn, faults } from './check.ts';
import { bundle, campus, chain, jumble, loops, oneLess, oneMore, star, threeIn, threeWays, twoWays, unplugged } from './made-up.ts';
import { planMap, type Ask, type Plan } from './plan.ts';
import { wiringOf } from './wiring.ts';

const WAYS: Omit<Ask, 'keep'>[] = [{ by: 'cable', shape: 'wide' }, { by: 'cable', shape: 'tall' }, { by: 'room', shape: 'wide' }, { by: 'room', shape: 'tall' }];
const every = (make: () => Site): void => {
  const site = make();
  for (const way of WAYS) expect(faults(planMap(site, way), wiringOf(site)), `${way.by}, ${way.shape}`).toEqual([]);
};

describe('nothing overlaps and every lead arrives', () => {
  it('on the sample site', () => every(demoSite));
  for (const { id } of STARTERS) it(`on the ${id} starter`, () => every(() => starterSite(id, { name: 'A', code: '', address: '' })));
  it('with a thousand things on forty switches', () => every(() => campus(40, 25)));
  it('with a thousand things on one switch', () => every(() => star(1000, 30)));
  it('with one room for each thing', () => every(() => star(90, 90)));
  it('on long chains', () => { every(() => chain(12, 5)); every(() => chain(150, 1)); every(() => chain(1000, 0)); });
  it('with loops and doubled leads', () => every(loops));
  it('with one cable or a whole bundle between the same two things', () => { for (const n of [1, 2, 6, 7, 30]) every(() => bundle(n)); });
  it('with more than one internet connection', () => { for (const make of [twoWays, threeWays, threeIn]) every(make); });
  it('with nothing cabled, or not much', () => every(unplugged));
  for (let seed = 1; seed <= 60; seed++) it(`on jumble ${seed}`, () => every(() => jumble(seed, 6 + (seed % 9) * 7, 8 + (seed % 7) * 11)));
});

describe('keeps leads tidy', () => {
  it('never crosses two of them in a network with no loops', () => {
    for (const site of [demoSite(), campus(12, 20), star(200, 14), chain(20, 3)]) for (const way of WAYS.slice(0, 2)) expect(crossingsIn(planMap(site, way))).toBe(0);
  });
  it('never crosses two of them in the sample, room by room', () => {
    for (const way of WAYS.slice(2)) expect(crossingsIn(planMap(demoSite(), way))).toBe(0);
  });
});

describe('small changes stay small', () => {
  /** The furthest anything moved, across and down. */
  const moved = (was: Plan, now: Plan): [number, number] => {
    const both = [...was.things.values()].flatMap((a) => { const b = now.things.get(a.id); return b ? [[Math.abs(a.x - b.x), Math.abs(a.y - b.y)]] : []; });
    return [Math.max(...both.map((x) => x[0])), Math.max(...both.map((x) => x[1]))];
  };
  const edits: [string, Site, Site][] = [
    ['a camera on the core switch', demoSite(), oneMore(demoSite(), 'core', 'cam-dock')],
    ['one till fewer', demoSite(), oneLess(demoSite(), 'till-3')],
    ['one more thing on a campus', campus(12, 20), oneMore(campus(12, 20), 'sw-3', 't-3-1')],
    ['one thing fewer on a campus', campus(12, 20), oneLess(campus(12, 20), 't-5-7')],
  ];
  for (const [name, before, after] of edits) it(name, () => {
    for (const way of WAYS) {
      const was = planMap(before, way);
      const now = planMap(after, { ...way, keep: was.arrangement });
      expect(faults(now, wiringOf(after))).toEqual([]);
      const [across, down] = moved(was, now);
      expect(across, `${way.by}, ${way.shape}`).toBeLessThanOrEqual(16);
      expect(down, `${way.by}, ${way.shape}`).toBeLessThanOrEqual(60);
    }
  });
  it('and drawing the same site again changes nothing', () => {
    for (const way of WAYS) {
      const was = planMap(demoSite(), way);
      expect(planMap(demoSite(), way)).toEqual(was);
      expect(planMap(demoSite(), { ...way, keep: was.arrangement })).toEqual(was);
    }
  });
});

it('lays out a thousand things faster than anyone would notice', () => {
  const site = campus(40, 25);
  planMap(site, WAYS[0]);
  const from = performance.now();
  for (const way of WAYS) planMap(site, way);
  // Roughly 60 ms each on an ordinary PC, with plenty of room for a slow one.
  expect(performance.now() - from).toBeLessThan(4 * 600);
});
