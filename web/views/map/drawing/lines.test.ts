import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { planMap } from '../plan/plan.ts';
import { wiringOf } from '../plan/wiring.ts';
import { dashesAt, distanceTo, evenDashes, hitAt, leadPath, outside, reachOf, shapesOf } from './lines.ts';

describe('the shape of a lead', () => {
  it('rounds the corners and ends exactly where it should', () => expect(leadPath([[0, 0], [0, 50], [40, 50]], 6)).toBe('M0 0L0 44Q0 50 6 50L40 50'));
  it('keeps tight bends inside their own length', () => expect(leadPath([[0, 0], [0, 4], [40, 4]], 6)).toBe('M0 0L0 2Q0 4 2 4L40 4'));
  it('leaves a straight one alone', () => expect(leadPath([[0, 0], [90, 0]], 6)).toBe('M0 0L90 0'));
  it('knows how far away it is', () => {
    const points: [number, number][] = [[0, 0], [0, 50], [40, 50]];
    expect(distanceTo(points, 10, 20)).toBe(10);
    expect(distanceTo(points, 20, 53)).toBe(3);
    expect(distanceTo(points, 43, 54)).toBe(5);
    expect(reachOf(points)).toEqual({ x: -3, y: -3, w: 46, h: 56 });
  });
});

describe('a broken line', () => {
  const plan = planMap(demoSite(), { by: 'cable', shape: 'wide' });
  it('ends on a whole dash, however long it is', () => {
    for (const k of [0.3, 0.6, 1, 2.4]) for (let long = 40; long < 900; long += 7) {
      const [dash, gap] = dashesAt(plan, k);
      const even = evenDashes([[0, 0], [0, long / 2], [long / 2, long / 2]], [dash, gap]);
      const over = (even - dash) % (dash + gap);
      expect(Math.min(over, dash + gap - over)).toBeCloseTo(0);
      // Stretched or squeezed by no more than half of one dash and its gap over the whole length.
      expect(Math.abs(even - long)).toBeLessThanOrEqual((dash + gap) / 2 + 0.01);
    }
  });
  it('is one dash when there is room for no more', () => expect(evenDashes([[0, 0], [4, 0]], [9, 6])).toBe(9));
});

describe('stopping a lead at the edge of a panel', () => {
  const panel = { x: 20, y: 40, w: 100, h: 60 };
  it('cuts off what is inside', () => expect(outside([[0, 0], [0, 50], [60, 50]], panel)).toEqual([[0, 0], [0, 50], [20, 50]]));
  it('at either end', () => expect(outside([[60, 90], [60, 140], [300, 140]], panel)).toEqual([[60, 100], [60, 140], [300, 140]]));
  it('and leaves alone what never goes in', () => { const points: [number, number][] = [[0, 0], [0, 50], [20, 50]]; expect(outside(points, panel)).toEqual(points); });
});

describe('what is under the pointer', () => {
  const site = demoSite();
  const plan = planMap(site, { by: 'cable', shape: 'wide' });
  const shapes = shapesOf(plan, wiringOf(site));
  it('finds every thing in its middle', () => {
    for (const t of plan.things.values()) expect(hitAt(plan, shapes, t.x + t.w / 2, t.y + t.h / 2, 4)).toEqual({ type: 'thing', id: t.id });
  });
  it('counts the tape in front of a name as part of it', () => {
    const lead = [...wiringOf(site).leads.values()].find((k) => k.to.thing === 'till-2');
    const tape = plan.tapes.find((t) => t.leads.includes(lead?.id ?? ''));
    expect(tape?.text).toBe('2');
    expect(hitAt(plan, shapes, (tape?.x ?? 0) + 3, (tape?.y ?? 0) + 8, 4)).toEqual({ type: 'thing', id: 'till-2' });
  });
  it('finds every lead where it leaves', () => {
    for (const k of plan.leads.values()) {
      const [a, b] = [k.points[0], k.points[1]];
      expect(hitAt(plan, shapes, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 3, false)).toEqual({ type: 'lead', id: k.id });
    }
  });
  it('finds nothing on the bare wall', () => expect(hitAt(plan, shapes, plan.w + 200, plan.h + 200, 6)).toBeNull());
});
