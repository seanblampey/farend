// Gear with more than one line to the internet. The map goes by the same main one as the cards and lists, whichever was written down first.
import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { portLight } from '../../../shared/light.ts';
import { cord, device, live, siteOf } from '../../../shared/live/test-kit.ts';
import type { Cable, Site } from '../../../shared/schema.ts';
import { networkMap, pathToInternet } from '../../../shared/trace.ts';
import { wayBack, whatStops } from './follow.ts';
import { faults } from './plan/check.ts';
import { jumble, loops, threeIn, threeWays, twoWays } from './plan/made-up.ts';
import { planMap } from './plan/plan.ts';
import { wiringOf, type Lead, type Thing } from './plan/wiring.ts';
import { lightOf } from './tell.ts';
import { readingOrder, step } from './walk.ts';

const GEAR = [device('fw', 'firewall'), device('sw', 'switch'), device('pc', 'computer'), device('box', 'modem'), device('ups', 'ups')];
const INSIDE = [cord('fw/lan-1', 'sw/lan-24'), cord('sw/lan-1', 'pc/lan-1')];
const FIBRE = cord('fw/wan-1', 'Internet: fibre', { id: 'fibre' });
const MOBILE = cord('fw/wan-2', 'Internet: 4G', { id: '4g' });
const BOX = [cord('box/fiber-1', 'Internet: fibre', { id: 'fibre' }), cord('box/data-1', 'fw/wan-1', { id: 'box' })];
const siteWith = (...cables: Cable[]): Site => siteOf(GEAR, { cables: [...cables, ...INSIDE] });

const leadOn = (site: Site, cable: string): Lead => [...wiringOf(site).leads.values()].find((k) => k.cables.includes(cable)) as Lead;
const back = (site: Site, id: string): string[] => wayBack(wiringOf(site), { type: 'thing', id }).things.map((x) => wiringOf(site).things.get(x)?.name ?? '');

describe('two lines', () => {
  const orders: [string, Site][] = [['the main one', siteWith(FIBRE, MOBILE)], ['the backup', siteWith(MOBILE, FIBRE)]];
  for (const [first, site] of orders) it(`go by the same one with ${first} written down first`, () => {
    expect(back(site, 'pc')).toEqual(['pc', 'sw', 'fw', 'Internet: fibre']);
    expect([leadOn(site, 'fibre').role, leadOn(site, '4g').role]).toEqual(['feed', 'spare']);
    expect(whatStops(site, wiringOf(site), { type: 'lead', id: leadOn(site, 'fibre').id }).words).toMatch(/nothing loses the internet. There is another way out.$/);
  });
  it('go by the box in front of the main port, not by the backup that comes straight in', () => {
    for (const site of [siteWith(...BOX, MOBILE), siteWith(MOBILE, ...BOX)]) {
      expect(back(site, 'pc')).toEqual(['pc', 'sw', 'fw', 'box', 'Internet: fibre']);
      expect([leadOn(site, 'fibre').role, leadOn(site, 'box').role, leadOn(site, '4g').role]).toEqual(['feed', 'feed', 'spare']);
      expect(wayBack(wiringOf(site), { type: 'lead', id: leadOn(site, 'box').id })).toEqual(wayBack(wiringOf(site), { type: 'thing', id: 'fw' }));
    }
  });
  it('each show their own light where they come in', () => {
    const site = siteWith(FIBRE, MOBILE);
    const marker = (cable: string): Thing => wiringOf(site).things.get(leadOn(site, cable).from.thing) as Thing;
    for (const [cable, port] of [['fibre', 'wan-1'], ['4g', 'wan-2']]) expect(lightOf(site, live({}), wiringOf(site), marker(cable)), cable).toEqual(portLight(site, live({}), 'fw', port));
  });
});

it('goes back to the internet the way everything else in Farend does, in whatever order the cables were written down', () => {
  let several = 0;
  for (const made of [demoSite(), loops(), twoWays(), threeWays(), threeIn(), ...Array.from({ length: 60 }, (_, i) => jumble(i + 1, 6 + (i % 9) * 7, 8 + (i % 7) * 11))]) for (const cables of [made.cables, [...made.cables].reverse()]) {
    const site = { ...made, cables };
    const w = wiringOf(site);
    for (const t of w.things.values()) {
      const path = t.device && pathToInternet(site, t.id);
      if (!path || !path.stops.length) continue;
      const { things, leads } = wayBack(w, { type: 'thing', id: t.id });
      expect(things.slice(0, -1), t.id).toEqual(path.stops.map((x) => x.deviceId));
      expect(w.things.get(things.at(-1) as string)).toMatchObject({ kind: 'internet', name: path.service });
      expect(new Set(leads.flatMap((id) => (w.leads.get(id) as Lead).cables))).toEqual(new Set(path.cables));
      if (networkMap(site).lines.get(path.stops.at(-1)?.deviceId as string)?.[1]) several++;
    }
  }
  expect(several).toBeGreaterThan(50);
});

describe('the drawing', () => {
  const CONSOLE = { kind: 'console' } as const;
  const sites: [string, Site][] = [
    ['two lines', siteWith(MOBILE, FIBRE)], ['a box in front and a backup straight in', siteWith(MOBILE, ...BOX)],
    ['a modem on a console lead', siteWith(FIBRE, cord('sw/lan-9', 'Internet: dial-in', { id: 'dial-in', ...CONSOLE }), cord('sw/lan-10', 'Desk in the office', { id: 'desk', ...CONSOLE }))],
  ];
  for (const [name, site] of sites) it(`has everything on it, within reach of the arrow keys, with ${name}`, () => {
    const w = wiringOf(site);
    for (const by of ['cable', 'room'] as const) for (const shape of ['wide', 'tall'] as const) expect(faults(planMap(site, { by, shape }), w)).toEqual([]);
    const plan = planMap(site, { by: 'cable', shape: 'wide' });
    expect([...readingOrder(w, plan)].sort()).toEqual([...w.things.keys()].sort());
    const seen = new Set([step(w, plan, '', 'home')]);
    for (const id of seen) for (const way of ['left', 'right', 'up', 'down', 'end'] as const) seen.add(step(w, plan, id, way));
    expect(seen.size).toBe(w.things.size);
  });
  it('leaves out console leads, which are no part of the network', () => {
    const w = wiringOf(sites[2][1]);
    expect([...w.things.values()].map((t) => t.name)).not.toContain('Desk in the office');
    expect([...w.leads.values()].flatMap((k) => k.cables)).not.toContain('dial-in');
  });
});
