import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { makeRack, makeSite } from '../../shared/make.ts';
import type { Site } from '../../shared/schema.ts';
import { angles, type Clutter } from './angle.ts';
import { FLAG } from './flags.ts';
import { axes, poseFor, project, usualAngle, type Angle } from './frame.ts';
import { layoutSite, type PortSpot } from './layout.ts';
import { GEAR, lead, madeUp, put } from './made-up.ts';
import { pickAt } from './pick.ts';
import { routeAll, type Route } from './route.ts';
import { add, mul, type V3 } from './vec.ts';

const pad = { top: 0, right: 0, bottom: 0, left: 0 };
const clutterOf = (site: Site): Clutter => { const layout = layoutSite(site); return { layout, routes: routeAll(site, layout).list, flags: [] }; };

/** Whether pointing at the middle of a jack, in the view of it, finds the jack or its own lead. */
function shows(site: Site, { layout, routes }: Clutter, p: PortSpot, angle: (p: PortSpot) => Angle, size = { w: 1440, h: 900 }): boolean {
  const pose = poseFor({ type: 'port', deviceId: p.deviceId, portId: p.portId }, layout, size, pad, angle)!;
  const at = project(add(p.at, [0, 0, p.out * 8]), pose, size, pad)!;
  const got = pickAt({ site, layout, routes, glass: false, spaces: false, joining: false }, { pose, size, pad, x: at.x, y: at.y, touch: false });
  if (got?.type === 'cable') return routes.some((r) => r.cable.id === got.cableId && r.ends.some((e) => e?.port === p));
  return got?.type === 'port' && got.deviceId === p.deviceId && got.portId === p.portId;
}
const plugged = ({ routes }: Clutter): PortSpot[] => [...new Set(routes.flatMap((r) => r.ends.flatMap((e) => (e && e.port.side === 'front' ? [e.port] : []))))];

describe('where to stand to look at a jack', () => {
  it('is the usual place when nothing is in the way', () => {
    const site = makeSite({ name: 'Test', racks: [makeRack({ id: 'r', name: 'Rack', kind: 'floor', units: 9, depth: 600 })], templates: GEAR, devices: [put('sw', 'switch-24', 'r', 4)] });
    const clutter = clutterOf(site);
    const p = clutter.layout.ports.get('sw/lan-9/front')!;
    expect(angles(clutter)(p)).toEqual(usualAngle(p));
  });
  it('shows the jack, not somebody else’s lead hanging in front of it', () => {
    const site = demoSite();
    const clutter = clutterOf(site);
    const jacks = plugged(clutter);
    const [usual, best] = [usualAngle, angles(clutter)].map((angle) => jacks.filter((p) => shows(site, clutter, p, angle)).length);
    expect(jacks.length).toBeGreaterThan(70);
    expect(usual).toBeLessThan(jacks.length * 0.9);
    expect(best).toBe(jacks.length);
  });
  it('finds a clear way in even in the fullest racks', () => {
    let [all, clear] = [0, 0];
    for (const kind of ['floor', 'open', 'wall', 'shelf'] as const) {
      const site = madeUp(`angle ${kind}`, [kind]);
      const clutter = clutterOf(site);
      const angle = angles(clutter);
      for (const p of plugged(clutter)) { all++; if (shows(site, clutter, p, angle)) clear++; }
    }
    expect(all).toBeGreaterThan(200);
    expect(clear / all).toBeGreaterThan(0.95);
  });
  it('looks under deeper gear at a socket on the back', () => {
    const site = makeSite({
      name: 'Test', racks: [makeRack({ id: 'r', name: 'Rack', kind: 'open', units: 12, depth: 800 })], templates: GEAR,
      devices: [put('sw', 'switch-24', 'r', 4), put('server', 'server', 'r', 5)], cables: [lead('x', 'sw/power-1', null, 'power')],
    });
    const clutter = clutterOf(site);
    const p = clutter.layout.ports.get('sw/power-1/front')!;
    expect(shows(site, clutter, p, usualAngle)).toBe(false);
    expect(shows(site, clutter, p, angles(clutter))).toBe(true);
    expect(angles(clutter)(p).pitch).toBeLessThan(usualAngle(p).pitch);
  });
  it('looks in under the roof at a socket on the back of gear at the very top, on a screen of any shape', () => {
    for (const kind of ['floor', 'wall', 'open'] as const) {
      const site = makeSite({
        name: 'Test', racks: [makeRack({ id: 'r', name: 'Rack', kind, units: 12, depth: 600 })], templates: GEAR,
        devices: [put('sw', 'switch-24', 'r', 12), put('panel', 'panel-24', 'r', 11)], cables: [lead('x', 'sw/power-1', null, 'power')],
      });
      const clutter = clutterOf(site);
      const p = clutter.layout.ports.get('sw/power-1/front')!;
      for (const s of [{ w: 390, h: 844 }, { w: 1024, h: 700 }, { w: 2560, h: 1300 }]) expect(shows(site, clutter, p, angles(clutter), s), `${kind} ${s.w}`).toBe(true);
    }
  });
  it('looks past its own label', () => {
    const clutter = clutterOf(demoSite());
    const p = clutter.layout.ports.get('core/lan-30/front')!;
    /** Where the line from the jack to the camera crosses the label, from the middle of the label. */
    const cross = (at: V3, angle: Angle): [number, number] => {
      const { back } = axes(angle.yaw, angle.pitch);
      const q = add(p.at, mul(back, (at[2] - p.at[2]) / back[2]));
      return [q[0] - at[0], q[1] - at[1]];
    };
    const { back } = axes(usualAngle(p).yaw, usualAngle(p).pitch);
    const at = add(p.at, mul(back, 40));
    // A lead in this jack that is all plug, so only its label can hide anything.
    const own: Route = { ...clutter.routes[0], ends: [{ port: p, plug: 'rj45' }, null], line: [p.at, add(p.at, [0, 0, 1])] };
    const angle = angles({ ...clutter, routes: [own], flags: [{ cableId: own.cable.id, at, wide: 13, out: 1 }] })(p);
    const [x, y] = cross(at, angle);
    expect(cross(at, usualAngle(p)).map(Math.abs).every((v) => v < 1e-6)).toBe(true);
    expect(Math.abs(x) > 13 / 2 || Math.abs(y) > FLAG.tall / 2).toBe(true);
  });
});
