import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { campus, chain, jumble, loops, twoWays, unplugged } from './plan/made-up.ts';
import { planMap } from './plan/plan.ts';
import { wiringOf } from './plan/wiring.ts';
import { readingOrder, step, type Way } from './walk.ts';

const site = demoSite();
const w = wiringOf(site);
const plan = planMap(site, { by: 'cable', shape: 'wide' });
const go = (from: string, ...ways: Way[]): string => ways.reduce((id, way) => step(w, plan, id, way), from);

describe('walking the sample with the arrow keys', () => {
  it('starts where the internet comes in and follows it out', () => {
    const start = go('nothing', 'home');
    expect(w.things.get(start)?.kind).toBe('internet');
    expect(go(start, 'right')).toBe('nbn');
    expect(go(start, 'right', 'right')).toBe('firewall');
    expect(go(start, 'right', 'right', 'right')).toBe('core');
  });
  it('goes back the same way', () => {
    expect(go('till-2', 'left')).toBe('core');
    expect(go('till-2', 'left', 'left', 'left')).toBe('nbn');
    expect(w.things.get(go('nbn', 'left'))?.kind).toBe('internet');
    expect(go(go('nbn', 'left'), 'left')).toBe(go('nbn', 'left'));
  });
  it('goes down a list and up again', () => {
    expect(go('till-1', 'down')).toBe('till-2');
    expect(go('till-1', 'down', 'down', 'down')).toBe('menu-screen');
    expect(go('till-3', 'up')).toBe('till-2');
  });
  it('goes through the computer behind a desk phone on the way down', () => {
    expect(go('phone-front', 'down')).toBe('pc-front');
    expect(go('phone-front', 'down', 'down')).toBe('phone-manager');
    expect(go('phone-front', 'right')).toBe('pc-front');
    expect(go('pc-front', 'left')).toBe('phone-front');
  });
  it('goes on into the next list from the bottom of one', () => expect(go('ups', 'down')).toBe('till-1'));
  it('ends with what has no way to the internet', () => expect(go('core', 'end')).toBe('pack-ups'));
});

describe('nothing is out of reach', () => {
  const sites = [site, campus(6, 9), chain(12, 2), loops(), twoWays(), unplugged(), jumble(5, 40, 60), jumble(11, 30, 80)];
  it('reads out every thing exactly once', () => {
    for (const one of sites) for (const by of ['cable', 'room'] as const) {
      const order = readingOrder(wiringOf(one), planMap(one, { by, shape: 'wide' }));
      expect([...order].sort()).toEqual([...wiringOf(one).things.keys()].sort());
    }
  });
  it('can walk to every thing from the start', () => {
    for (const one of sites) {
      const wires = wiringOf(one);
      const at = planMap(one, { by: 'cable', shape: 'wide' });
      const seen = new Set([step(wires, at, '', 'home')]);
      for (const id of seen) for (const way of ['left', 'right', 'up', 'down', 'end'] as const) seen.add(step(wires, at, id, way));
      expect(seen.size).toBe(wires.things.size);
    }
  });
});
