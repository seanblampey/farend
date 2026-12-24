import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { makeRack, makeSite } from '../../shared/make.ts';
import type { Cable, Device, Rack, RackKind } from '../../shared/schema.ts';
import { tightest } from './curve.ts';
import { RING_ROD, hoops, layoutSite, posts, solids, type Layout } from './layout.ts';
import { GEAR, lead, madeUp, put } from './made-up.ts';
import { routeAll, type Route, type Routes } from './route.ts';
import { clamp, distance, dot, grow, mix3, passes, sub, type V3 } from './vec.ts';

const site = demoSite();
const layout = layoutSite(site);
const routes = routeAll(site, layout);
const route = (r: Routes, id: string): Route => { const x = r.byId.get(id); if (!x) throw new Error(`No route for ${id}`); return x; };

/** Points all along a line, close enough together that nothing slips between them. */
function* along(line: V3[]): Generator<V3> {
  for (let i = 0; i + 1 < line.length; i++) {
    const n = Math.max(1, Math.ceil(distance(line[i], line[i + 1]) / 3));
    for (let k = 0; k < n; k++) yield [0, 1, 2].map((a) => line[i][a] + ((line[i + 1][a] - line[i][a]) * k) / n) as V3;
  }
}
function collisions(l: Layout, r: Routes): string[] {
  const things = [
    ...[...l.devices.values()].flatMap((d) => solids(d).map((b) => ({ name: d.device.id, b }))),
    ...l.racks.flatMap(posts).map((b) => ({ name: 'post', b })), ...l.boards.map((b) => ({ name: 'shelf', b: b.box })),
  ];
  const out = new Set<string>();
  for (const x of r.list) {
    // The jacket has thickness, so anything closer than most of its radius is a clash.
    const near = things.map((t) => ({ ...t, b: grow(t.b, [x.thick * 0.35, x.thick * 0.35, x.thick * 0.35]) }));
    x.line.forEach((p, i) => {
      if (p[2] < 1.5) out.add(`${x.cable.id} through the wall`);
      if (p[1] < 1.5) out.add(`${x.cable.id} through the floor`);
      if (i) for (const t of near) if (passes(t.b, x.line[i - 1], p)) out.add(`${x.cable.id} through ${t.name}`);
    });
  }
  return [...out];
}

/** How far the worst cable cuts into the rods of a cable tidy's rings. */
function intoRings(l: Layout, r: Routes): number {
  const rods = [...l.devices.values()].flatMap(hoops).flatMap((h) => h.slice(1).map((q, i): [V3, V3] => [h[i], q]));
  let worst = 0;
  for (const x of r.list) for (const p of along(x.line)) for (const [a, b] of rods) {
    if (Math.abs(p[0] - a[0]) > 12) continue;
    const near = mix3(a, b, clamp(dot(sub(p, a), sub(b, a)) / distance(a, b) ** 2, 0, 1));
    worst = Math.max(worst, x.thick / 2 + RING_ROD - distance(p, near));
  }
  return worst;
}

/** Straps bigger than the cables in them could ever need. They would hang in the air round nothing. */
const baggy = (r: Routes): string[] => r.straps.filter((s) => 2 * Math.max(...s.half) > s.ids.reduce((sum, id) => sum + route(r, id).thick + 5, 0)).map((s) => s.ids.join());
/** Straps round cables that have all but faded away there. */
const floating = (r: Routes): string[] => r.straps.filter((s) => s.ids.some((id) => route(r, id).ends.some((e, i) => !e && distance(route(r, id).line.at(i ? -1 : 0)!, s.at) < 80))).map((s) => s.ids.join());

describe('laying the sample site’s cables', () => {
  it('draws every cable that touches a rack on show, and no others', () => {
    const shown = site.cables.filter((c) => [c.a, c.b].some((e) => e.type === 'port' && layout.devices.has(e.deviceId))).map((c) => c.id).sort();
    expect(routes.list.map((r) => r.cable.id).sort()).toEqual(shown);
    expect(routes.byId.has('desk-front')).toBe(false);
  });
  it('starts and ends at the right jacks, whichever way round the record has them', () => {
    for (const r of routes.list) r.ends.forEach((e, i) => {
      const tip = i ? r.line[r.line.length - 1] : r.line[0];
      if (e) expect(distance(tip, e.port.at)).toBeLessThan(50);
      else if (r.cable.kind === 'power') expect(tip[1], r.cable.id).toBeLessThan(Math.min(...r.ends.map((x) => x?.port.at[1] ?? Infinity)));
      else expect(tip[1], r.cable.id).toBeGreaterThan(layout.box.max[1] + 150);
    });
    expect(route(routes, 'run-a-17').ends[0]?.port.key).toBe('panel-a/p-17/back');
  });
  it('never goes through equipment, posts, the wall or the floor', () => expect(collisions(layout, routes)).toEqual([]));
  it('runs through the rings of the cable tidies, not through the rods they are bent from', () => {
    expect([...layout.devices.values()].flatMap(hoops).length).toBeGreaterThan(5);
    // A soft jacket gives a little where another cable lies on top of it.
    expect(intoRings(layout, routes)).toBeLessThan(1);
  });
  it('never kinks', () => { for (const r of routes.list) expect(tightest(r.line), r.cable.id).toBeGreaterThan(8); });
  it('keeps bundled cables out of each other', () => {
    const up = routes.list.filter((r) => r.cable.id.startsWith('run-a')).map((r) => r.line.find((p) => p[1] > layout.racks[0].top - 40)!);
    for (let i = 0; i < up.length; i++) for (let k = i + 1; k < up.length; k++) expect(Math.hypot(up[i][0] - up[k][0], up[i][2] - up[k][2])).toBeGreaterThan(4);
  });
  it('is the same every time', () => {
    const again = routeAll(demoSite(), layoutSite(demoSite()));
    expect(again.list.map((r) => r.line)).toEqual(routes.list.map((r) => r.line));
    expect(again.straps).toEqual(routes.straps);
  });
  it('keeps short leads short, and takes long ones round the side', () => {
    expect(route(routes, 'lead-core-17').length).toBeLessThan(420);
    const widest = Math.max(...route(routes, 'core-firewall').line.map((p) => Math.abs(p[0] - layout.racks[0].x)));
    expect(widest).toBeGreaterThan(layout.racks[0].half + 20);
  });
  it('ties bundles with straps that go right round them', () => {
    expect(routes.straps.length).toBeGreaterThan(4);
    for (const s of routes.straps) { expect(s.ids.length).toBeGreaterThan(1); expect(s.half[0]).toBeGreaterThan(2); expect(s.half[1]).toBeLessThan(60); }
    expect(baggy(routes)).toEqual([]);
    expect(floating(routes)).toEqual([]);
  });
});

type Laid = { l: Layout; r: Routes; line: (id: string) => V3[] };
const lay = (racks: Partial<Rack>[], devices: Device[], cables: Cable[]): Laid => {
  const s = makeSite({ name: 'Laid', templates: GEAR, racks: racks.map((r, order) => makeRack({ id: `r${order}`, name: `Rack ${order}`, order, ...r })), devices, cables });
  const l = layoutSite(s);
  const r = routeAll(s, l);
  return { l, r, line: (id) => route(r, id).line };
};
const top = (line: V3[]): number => Math.max(...line.map((p) => p[1]));

describe('taking cables from one rack to the next', () => {
  /** A frame, a small cabinet, and shelves with a lot of room above the one that is used. */
  const across = (cable: Cable): Laid => lay(
    [{ kind: 'open', units: 20 }, { kind: 'wall', units: 9, depth: 300 }, { kind: 'shelf', units: 20, depth: 300 }],
    [put('a', 'switch-24', 'r0', 14), put('b', 'switch-24', 'r1', 9), put('c', 'switch-8', 'r2', 5)], [cable],
  );
  it('lays them on top of what is there, not in the empty air above a shelf', () => {
    const { l, line } = across(lead('x', 'a/lan-3', 'c/lan-2'));
    const cabinet = l.rack.get('r1')!.top;
    expect(l.rack.get('r2')!.top).toBeGreaterThan(cabinet + 150);
    expect(top(line('x'))).toBeGreaterThan(cabinet);
    expect(top(line('x'))).toBeLessThan(cabinet + 60);
  });
  it('takes the same way there as back', () => {
    const [there, back] = [lead('x', 'a/lan-3', 'b/lan-2'), lead('x', 'b/lan-2', 'a/lan-3')].map((c) => [...along(across(c).line('x'))]);
    const apart = there.map((p) => Math.min(...back.map((q) => distance(p, q))));
    expect(Math.max(...apart)).toBeLessThan(45);
  });
  it('goes right up beside a taller rack before it sets off across', () => {
    const { l, line } = lay([{ kind: 'floor', units: 12 }, { kind: 'floor', units: 30 }], [put('a', 'switch-24', 'r0', 10), put('b', 'switch-24', 'r1', 28)], [lead('x', 'a/lan-23', 'b/lan-1')]);
    const [low, tall] = l.racks;
    // Nowhere between the two racks is it part way up.
    const between = [...along(line('x'))].filter((p) => p[0] > low.box.max[0] + 30 && p[0] < tall.box.min[0] - 10);
    expect(between.length).toBeGreaterThan(10);
    expect(Math.min(...between.map((p) => p[1]))).toBeGreaterThan(tall.top - 30);
  });
});

describe('a cable of no known type', () => {
  it('is laid and plugged in like the usual one for its sockets', () => {
    for (const [from, to, usual] of [['a/lan-3', 'b/lan-2', 'cat6'], ['a/sfp-1', 'b/sfp-1', 'dac'], ['a/sfp-2', 'c/lan-4', 'fiber-multi'], ['a/power-1', null, 'power']] as const) {
      const laid = (kind: Cable['kind']) => {
        const { r } = lay([{ kind: 'open', units: 20 }], [put('a', 'switch-24', 'r0', 14), put('b', 'switch-24', 'r0', 9), put('c', 'panel-fibre', 'r0', 12)], [lead('x', from, to, kind)]);
        const { line, thick, ends, by } = route(r, 'x');
        return { line, thick, plugs: ends.map((e) => e?.plug), by };
      };
      expect(laid('unknown'), usual).toEqual(laid(usual));
    }
  });
});

describe('power', () => {
  it('leaves a cabinet on the wall straight down through its floor', () => {
    const { l, line } = lay([{ kind: 'wall', units: 12, depth: 450 }], [put('a', 'switch-24', 'r0', 9)], [lead('x', 'a/power-1', null, 'power')]);
    expect(top(line('x'))).toBeLessThan(l.devices.get('a')!.box.max[1] + 20);
    const end = line('x').at(-1)![1];
    expect(end).toBeLessThan(l.racks[0].bottom - 150);
    expect(end).toBeGreaterThan(l.racks[0].bottom - 300);
  });
  it('goes along the floor to the wall from a rack that stands on it', () => {
    const { l, line } = lay([{ kind: 'floor', units: 12 }], [put('a', 'switch-24', 'r0', 9)], [lead('x', 'a/power-1', null, 'power')]);
    const end = line('x').at(-1)!;
    expect(end[1]).toBeLessThan(40);
    expect(end[2]).toBeLessThan(l.racks[0].back);
  });
});

describe('small gear on a shelf', () => {
  const shelf: Partial<Rack> = { kind: 'shelf', units: 12, depth: 300 };
  it('lets cables pass behind whatever reaches furthest back', () => {
    // The tower stands on the shelf below, between the other two, and is more than twice as deep.
    const { l, r, line } = lay([shelf], [put('a', 'switch-5', 'r0', 4, 10), put('b', 'tower', 'r0', 2, 140), put('c', 'switch-5', 'r0', 4, 340)], [lead('x', 'a/lan-3', 'c/lan-3')]);
    expect(collisions(l, r)).toEqual([]);
    const tower = l.devices.get('b')!.box;
    const behind = [...along(line('x'))].filter((p) => p[0] > tower.min[0] && p[0] < tower.max[0]);
    expect(behind.length).toBeGreaterThan(20);
    for (const p of behind) expect(p[2]).toBeLessThan(tower.min[2]);
  });
  it('joins neighbours straight behind the shelf, not by way of its end', () => {
    const { r } = lay([shelf], [put('a', 'switch-5', 'r0', 4, 160), put('b', 'switch-5', 'r0', 4, 280)], [lead('x', 'a/lan-3', 'b/lan-3')]);
    expect(route(r, 'x').length).toBeLessThan(330);
  });
  it('comes round the end of the shelf, not through it', () => {
    const { l, r, line } = lay([shelf], [put('a', 'switch-5', 'r0', 4, 10), put('b', 'router', 'r0', 4, 200)], [lead('x', 'a/lan-3', 'b/lan-2')]);
    expect(collisions(l, r)).toEqual([]);
    expect(Math.min(...line('x').map((p) => p[0]))).toBeLessThan(l.boards.find((b) => b.y > 400)!.from);
  });
});

describe('inside a cabinet', () => {
  it('goes round gear on the back rails, not in through the brush panel in front of it', () => {
    const plates = Array.from({ length: 16 }, (_, n) => put(`plate-${n}`, 'blank', 'r0', 9 + n));
    const devices = [...plates, put('a', 'panel-24', 'r0', 8), put('brush', 'brush', 'r0', 7), put('b', 'switch-24', 'r0', 7, 0, 'rear')];
    const { l, r } = lay([{ kind: 'floor', units: 24, depth: 800 }], devices, [lead('x', 'a/lan-3', 'b/lan-4'), lead('y', 'a/lan-20', 'b/power-1')]);
    expect(collisions(l, r)).toEqual([]);
  });
  it('spreads a thick bundle behind a panel out sideways, clear of the deep gear right above it', () => {
    const devices = [put('panel', 'panel-24', 'r0', 4), put('server', 'server', 'r0', 5)];
    const { l, r } = lay([{ kind: 'floor', units: 12, depth: 800 }], devices, Array.from({ length: 24 }, (_, n) => lead(`run-${n}`, `panel/lan-${n + 1}/back`, null, 'cat6a')));
    expect(collisions(l, r)).toEqual([]);
    for (const x of r.list) expect(tightest(x.line), x.cable.id).toBeGreaterThan(x.thick);
  });
});

describe('laying cables on all kinds of racks', () => {
  const mixes: RackKind[][] = [['floor'], ['wall'], ['open'], ['shelf'], ['floor', 'wall', 'open'], ['shelf', 'floor'], ['floor', 'floor', 'floor']];
  for (const [i, kinds] of mixes.entries()) it(`finds a clear way for everything: ${kinds.join(', ')}`, () => {
    for (let n = 0; n < 8; n++) {
      const s = madeUp(`site ${i} ${n}`, kinds);
      const l = layoutSite(s);
      const all = routeAll(s, l);
      expect(all.list.length).toBe(s.cables.length);
      for (const r of all.list) for (const p of r.line) for (const v of p) expect(Number.isFinite(v)).toBe(true);
      expect(collisions(l, all), `site ${i} ${n}`).toEqual([]);
      expect(intoRings(l, all), `site ${i} ${n}`).toBeLessThan(1.5);
      expect(baggy(all)).toEqual([]);
      expect(floating(all)).toEqual([]);
      // Bent much tighter than its own thickness, a cable looks broken.
      for (const r of all.list) expect(tightest(r.line) / r.thick, `site ${i} ${n} ${r.cable.id}`).toBeGreaterThan(0.8);
    }
  });
});
