import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { makeRack, makeSite } from '../../shared/make.ts';
import { eyeOf, poseFor, project, type Pad, type Pose } from './frame.ts';
import { layoutSite, unitBox } from './layout.ts';
import { GEAR, put } from './made-up.ts';
import { hitBox, pickAt, spotOf, type Aim, type Things } from './pick.ts';
import { routeAll } from './route.ts';
import type { Pick3D, View3D } from './types.ts';
import { add, box, type V3 } from './vec.ts';

const site = demoSite();
const layout = layoutSite(site);
const routes = routeAll(site, layout);
const size = { w: 1440, h: 900 };
const pad: Pad = { top: 0, right: 0, bottom: 0, left: 0 };
const things = (o: Partial<Things> = {}): Things => ({ site, layout, routes: routes.list, glass: false, spaces: false, joining: false, ...o });
const seen = (view: View3D, s = size): Pose => poseFor(view, layout, s, pad)!;
/** What is picked when pointing at a spot in the room. */
function pointAt(p: V3, pose: Pose, o: Partial<Things> = {}, more: Partial<Aim> = {}): Pick3D | null {
  const s = more.size ?? size;
  const at = project(p, pose, s, pad)!;
  return pickAt(things(o), { pose, size: s, pad, x: at.x, y: at.y, touch: false, ...more });
}
const jack = (d: string, p: string, side: 'front' | 'back' = 'front') => layout.ports.get(`${d}/${p}/${side}`)!;
const idOf = (n: number): string => [...layout.ports.values()].find((p) => p.deviceId === 'core' && p.jack.label === String(n))!.portId;

describe('picking', () => {
  it('finds the jack under the pointer, on every row and every face', () => {
    const pose = seen({ type: 'device', deviceId: 'core' });
    let [tried, clear] = [0, 0];
    for (const p of layout.ports.values()) if (p.deviceId === 'core' && p.out === 1) {
      const want = { type: 'port', deviceId: 'core', portId: p.portId, side: 'front' };
      tried++;
      expect(pointAt(p.at, pose, { routes: [] })).toEqual(want);
      // With its lead in, a jack is still what you get unless somebody else's cable hangs right across it.
      const got = pointAt(p.at, pose);
      if (got?.type === 'port') { expect(got).toEqual(want); clear++; } else expect(got?.type).toBe('cable');
    }
    expect(tried).toBeGreaterThan(48);
    expect(clear / tried).toBeGreaterThan(0.7);
    const back = seen({ type: 'back' });
    const behind = jack('panel-a', [...layout.ports.values()].find((p) => p.deviceId === 'panel-a' && p.side === 'back' && p.jack.label === '9')!.portId, 'back');
    const close: Pose = { ...back, target: behind.at, distance: 900 };
    expect(pointAt(add(behind.at, [0, 6, 0]), close)).toEqual({ type: 'port', deviceId: 'panel-a', portId: behind.portId, side: 'back' });
  });
  it('gives small jacks a bigger target, and fingers a bigger one still', () => {
    const whole = seen({ type: 'rack', rackId: 'rack-main' });
    const pose = { ...whole, distance: whole.distance * 0.8 };
    const p = jack('firewall', [...layout.ports.values()].find((x) => x.deviceId === 'firewall' && x.out === 1 && x.jack.kind === 'rj45')!.portId);
    const at = project(p.at, pose, size, pad)!;
    const near = { pose, size, pad, x: at.x, y: at.y + 11 };
    expect(pickAt(things({ routes: [] }), { ...near, touch: true })?.type).toBe('port');
    expect(pickAt(things({ routes: [] }), { ...near, touch: false })?.type).toBe('device');
  });
  it('takes a press just past the edge of a jack for that jack, so nothing is dead between two of them', () => {
    const laptop = { size: { w: 1280, h: 746 }, pad: { top: 64, right: 416, bottom: 114, left: 24 } };
    const pose = poseFor({ type: 'jacks', deviceId: 'core' }, layout, laptop.size, laptop.pad)!;
    const face = [...layout.ports.values()].filter((p) => p.deviceId === 'core' && p.out === 1 && p.jack.kind === 'rj45').map((p) => ({ p, at: project(p.at, pose, laptop.size, laptop.pad)! }));
    const missed: string[] = [];
    let tried = 0;
    for (const joining of [true, false]) for (const touch of [false, true]) for (const a of face) for (const b of face) {
      if (a === b || Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) > 26) continue;
      tried++;
      const got = pickAt(things({ routes: [], joining }), { pose, ...laptop, x: (a.at.x + b.at.x) / 2, y: (a.at.y + b.at.y) / 2, touch });
      if (got?.type !== 'port' || ![a.p.portId, b.p.portId].includes(got.portId)) missed.push(`${a.p.portId} and ${b.p.portId}`);
    }
    expect(tried).toBeGreaterThan(400);
    expect(missed.length, missed.slice(0, 6).join(', ')).toBe(0);
  });
  it('picks the equipment, not its jacks, from across the room', () => {
    const phone = { w: 390, h: 760 };
    const pose = seen({ type: 'home' }, phone);
    const at = add(jack('core', idOf(40)).at, [0, 0, 2]);
    expect(pointAt(at, pose, { routes: [] }, { size: phone, touch: true })).toEqual({ type: 'device', deviceId: 'core' });
  });
  it('picks small gear off the shelf it stands on, and a brush panel in the middle of its bristles', () => {
    const rack = makeRack({ id: 'r', name: 'Rack', kind: 'floor', units: 9, depth: 600 });
    const devices = [put('tray', 'shelf', 'r', 3), put('box', 'switch-8', 'r', 3, 40), put('panel', 'brush', 'r', 6), put('behind', 'switch-24', 'r', 6, 0, 'rear')];
    const made = makeSite({ name: 'Test', racks: [rack], templates: GEAR, devices });
    const l = layoutSite(made);
    const at = (id: string, over: number, up: number): V3 => { const d = l.devices.get(id)!; return [d.at[0] + over * d.width, d.at[1] + up, d.at[2] + d.proud]; };
    for (const type of ['front', 'home'] as const) {
      const pose = poseFor({ type }, l, size, pad)!;
      const found = (p: V3): Pick3D | null => pointAt(p, pose, { site: made, layout: l, routes: [] });
      for (const over of [-0.4, 0, 0.4]) {
        expect(found(at('box', over, 24)), type).toMatchObject({ deviceId: 'box' });
        expect(found(at('panel', over, 22)), type).toMatchObject({ deviceId: 'panel' });
        expect(found(at('tray', over, 5)), type).toMatchObject({ deviceId: 'tray' });
      }
    }
  });
  it('is forgiving about cables', () => {
    const pose = seen({ type: 'rack', rackId: 'rack-main' });
    const eye = eyeOf(pose);
    let [tried, hit] = [0, 0];
    for (const r of routes.list) {
      const mid = spotOf({ type: 'cable', cableId: r.cable.id }, layout, routes.byId)!;
      if (mid[2] < layout.racks[0].z + 20 || Math.abs(mid[0] - eye[0]) > 5000) continue;
      const at = project(mid, pose, size, pad)!;
      tried++;
      // Two pixels off the edge still counts, unless another cable is closer.
      const got = pickAt(things({ routes: [r] }), { pose, size, pad, x: at.x + 2, y: at.y + 2, touch: false });
      if (got?.type === 'cable' && got.cableId === r.cable.id) hit++;
    }
    expect(tried).toBeGreaterThan(20);
    expect(hit / tried).toBeGreaterThan(0.75);
  });
  it('does not pick through solid equipment while the lights are on, and does through glass', () => {
    const pose = seen({ type: 'home' });
    // The back of the server, seen from the front.
    const rear = [...layout.ports.values()].find((p) => p.deviceId === 'server' && p.out === -1)!;
    expect(pointAt(rear.at, pose)?.type).not.toBe('cable');
    const cable = routes.list.find((r) => r.ends.some((e) => e?.port.deviceId === 'panel-a' && e.port.side === 'back'))!;
    const found = (glass: boolean): number => cable.line.filter((p) => { const got = pointAt(p, pose, { routes: [cable], glass }); return got?.type === 'cable' && got.cableId === cable.cable.id; }).length;
    expect(found(true)).toBeGreaterThan(cable.line.length * 0.4);
    expect(found(false)).toBeLessThan(found(true) * 0.6);
  });
  it('offers empty units only when asked', () => {
    const pose = seen({ type: 'front' });
    const b = unitBox(layout.rack.get('rack-main')!, 7);
    const mid: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2]];
    expect(pointAt(mid, pose, { routes: [], spaces: true })).toEqual({ type: 'space', rackId: 'rack-main', u: 7 });
    expect(pointAt(mid, pose, { routes: [] })).toEqual({ type: 'rack', rackId: 'rack-main' });
  });
  it('finds nothing on the bare wall', () => {
    const pose = seen({ type: 'home' });
    expect(pickAt(things(), { pose, size, pad, x: 4, y: 4, touch: true })).toBeNull();
  });
  it('knows where everything it can pick is', () => {
    const id = idOf(17);
    expect(spotOf({ type: 'port', deviceId: 'core', portId: id, side: 'front' }, layout, routes.byId)).toEqual(jack('core', id).at);
    expect(spotOf({ type: 'device', deviceId: 'gone' }, layout, routes.byId)).toBeNull();
    for (const r of routes.list) expect(spotOf({ type: 'cable', cableId: r.cable.id }, layout, routes.byId)).not.toBeNull();
  });
});

describe('a ray and a box', () => {
  const b = box([0, 0, 0], [10, 10, 10]);
  it('hits, misses and starts inside', () => {
    expect(hitBox({ from: [5, 5, 30], way: [0, 0, -1] }, b)).toBe(20);
    expect(hitBox({ from: [5, 15, 30], way: [0, 0, -1] }, b)).toBeNull();
    expect(hitBox({ from: [5, 5, 5], way: [0, 0, -1] }, b)).toBe(0);
    expect(hitBox({ from: [5, 5, -30], way: [0, 0, -1] }, b)).toBeNull();
  });
});
