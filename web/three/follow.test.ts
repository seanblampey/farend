import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { lookup } from '../../shared/lookup.ts';
import { makeCable, portEnd } from '../../shared/make.ts';
import type { Cable } from '../../shared/schema.ts';
import { networkMap } from '../../shared/trace.ts';
import { fromInternet, walkRun } from './follow.ts';

const site = demoSite();
const cable = (id: string): Cable => lookup(site).cable.get(id)!;
const hundred = (): number => 100;

describe('following a run', () => {
  it('goes from the switch through the patch panel and on to the wall', () => {
    const w = walkRun([cable('lead-core-17'), cable('run-a-17')], (id) => (id === 'lead-core-17' ? 300 : 900));
    const [lead, run] = [w.cables.get('lead-core-17')!, w.cables.get('run-a-17')!];
    expect(lead.start).toBe(0);
    expect(run.start).toBeGreaterThan(300);
    expect(w.total).toBe(run.start + 900);
    // The switch is where it starts, and the panel is reached when the lead ends.
    expect(w.devices.get('core')).toBe(0);
    expect(w.devices.get('panel-a')).toBe(300);
  });
  it('knows which way along each cable it is going', () => {
    const [a, b, c] = [['one', 'two'], ['three', 'two'], ['three', 'four']].map(([p, q], i) => makeCable({ id: `c${i}`, a: portEnd(p, 'x'), b: portEnd(q, 'y') }));
    const w = walkRun([a, b, c], hundred);
    expect([a, b, c].map((x) => w.cables.get(x.id)!.way)).toEqual([1, -1, 1]);
    expect(w.devices.get('four')).toBe(w.total);
  });
  it('starts from the open end even when the first cable was recorded the other way round', () => {
    const first = makeCable({ id: 'first', a: portEnd('panel', '1'), b: portEnd('phone', '1') });
    const second = makeCable({ id: 'second', a: portEnd('panel', '1', 'back'), b: { type: 'place', text: 'Desk' } });
    const w = walkRun([first, second], hundred);
    expect(w.cables.get('first')).toEqual({ start: 0, length: 100, way: -1 });
    expect(w.devices.get('phone')).toBe(0);
  });
  it('runs branches side by side from where they split', () => {
    const list = ['a', 'b', 'c'].map((n) => makeCable({ id: n, a: portEnd('switch', n), b: portEnd(`till-${n}`, '1') }));
    const w = walkRun([makeCable({ id: 'up', a: portEnd('router', '1'), b: portEnd('switch', '9') }), ...list], hundred);
    expect(new Set(list.map((c) => w.cables.get(c.id)!.start)).size).toBe(1);
    expect(w.total).toBe(w.cables.get('a')!.start + 100);
  });
  it('copes with cables that have nothing to do with each other, and with none at all', () => {
    const w = walkRun([cable('lead-core-1'), cable('lead-pack-switch-1')], hundred);
    expect(w.cables.size).toBe(2);
    expect(walkRun([], hundred).total).toBe(0);
  });
});

describe('how far a cable is from the internet', () => {
  const { flow } = networkMap(site);
  const far = fromInternet(site.cables, flow, hundred);
  it('has an answer for every cable that carries the internet', () => {
    expect([...far.keys()].sort()).toEqual([...flow.keys()].sort());
    for (const v of far.values()) expect(Number.isFinite(v)).toBe(true);
  });
  it('gets further away at every step from the street to the taproom', () => {
    const steps = ['nbn-street', 'firewall-nbn', 'core-firewall', 'lead-core-17', 'run-a-17'];
    const d = steps.map((id) => far.get(id)!);
    expect(d[0]).toBe(0);
    for (let i = 1; i < d.length; i++) expect(d[i], steps[i]).toBeGreaterThan(d[i - 1] + 99);
  });
});
