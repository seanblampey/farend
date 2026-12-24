import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { between, clearArea, dotsPerMm, eyeOf, frameUp, holdBack, inPicture, leads, limitsFor, moveTime, poseFor, project, sight, usualAngle, zoomTowards, type Pose } from './frame.ts';
import { layoutSite } from './layout.ts';
import { routeAll } from './route.ts';
import type { View3D } from './types.ts';
import { add, box, corners, distance, inside, mul, seeded, type V3 } from './vec.ts';

const layout = layoutSite(demoSite());
const size = { w: 1440, h: 900 };
const none = { top: 0, right: 0, bottom: 0, left: 0 };
const VIEWS: View3D[] = [
  { type: 'home' }, { type: 'front' }, { type: 'back' }, { type: 'rack', rackId: 'rack-main' }, { type: 'rack', rackId: 'rack-pack' },
  { type: 'device', deviceId: 'core' }, { type: 'port', deviceId: 'core', portId: 'lan-17' }, { type: 'port', deviceId: 'server', portId: 'nic-1' },
];

describe('framing', () => {
  it('fits every corner inside the clear area and touches at least one pair of its edges', () => {
    const pts = corners(layout.box);
    for (const pad of [none, { top: 60, right: 380, bottom: 20, left: 280 }]) for (const s of [size, { w: 390, h: 844 }]) {
      const pose = frameUp(pts, { yaw: 0.4, pitch: 0.15, fov: 0.4 }, s, pad, 0);
      const area = clearArea(s, pad);
      const at = pts.map((p) => project(p, pose, s, pad)!);
      const [x0, x1, y0, y1] = [Math.min(...at.map((p) => p.x)), Math.max(...at.map((p) => p.x)), Math.min(...at.map((p) => p.y)), Math.max(...at.map((p) => p.y))];
      expect(x0).toBeGreaterThanOrEqual(area.x - area.w / 2 - 0.01);
      expect(x1).toBeLessThanOrEqual(area.x + area.w / 2 + 0.01);
      expect(y0).toBeGreaterThanOrEqual(area.y - area.h / 2 - 0.01);
      expect(y1).toBeLessThanOrEqual(area.y + area.h / 2 + 0.01);
      const slack = Math.min(area.w - (x1 - x0), area.h - (y1 - y0));
      expect(Math.abs(slack)).toBeLessThan(0.5);
    }
  });
  it('shows ports on the back from behind', () => {
    expect(eyeOf(poseFor({ type: 'port', deviceId: 'server', portId: 'nic-1' }, layout, size, none)!)[2]).toBeLessThan(layout.devices.get('server')!.box.min[2]);
    expect(eyeOf(poseFor({ type: 'port', deviceId: 'core', portId: 'lan-1' }, layout, size, none)!)[2]).toBeGreaterThan(layout.devices.get('core')!.box.max[2]);
  });
  it('knows how large the nearest gear looks', () => {
    const b = box([-300, 0, 0], [300, 1000, 500]);
    expect(dotsPerMm([0, 500, 1500], b, 2000)).toBeCloseTo(2);
    expect(dotsPerMm([700, 1300, 500], b, 1000)).toBeCloseTo(2);
    // Right in among it, everything counts as close.
    expect(dotsPerMm([0, 500, 200], b, 2000)).toBe(2000);
  });
  it('never takes something that shows for something out of the picture', () => {
    const r = seeded('boxes');
    for (const pad of [none, { top: 60, right: 380, bottom: 20, left: 280 }]) for (const v of VIEWS) {
      const pose = poseFor(v, layout, size, pad)!;
      const sees = inPicture(pose, size, pad);
      let left = 0;
      for (let n = 0; n < 400; n++) {
        const at = [0, 1, 2].map((k) => layout.box.min[k] + r() * (layout.box.max[k] - layout.box.min[k])) as V3;
        const b = box(at, add(at, [r() * 160, r() * 160, r() * 160]));
        const shows = Array.from({ length: 30 }, () => project([0, 1, 2].map((k) => b.min[k] + r() * (b.max[k] - b.min[k])) as V3, pose, size, pad))
          .some((p) => p && p.x >= 0 && p.x <= size.w && p.y >= 0 && p.y <= size.h);
        if (shows) expect(sees(b), `${v.type} ${at.join()}`).toBe(true);
        if (!sees(b)) left++;
      }
      // Close up, nearly everything is out of the picture.
      if (v.type === 'port') expect(left).toBeGreaterThan(300);
      if (v.type === 'home') expect(left).toBe(0);
    }
  });
  it('says so when the thing is not in the picture', () => {
    expect(poseFor({ type: 'device', deviceId: 'ap-taproom' }, layout, size, none)).toBeNull();
    expect(poseFor({ type: 'rack', rackId: 'nope' }, layout, size, none)).toBeNull();
  });
  it('points and projects the same way', () => {
    const pose = poseFor({ type: 'home' }, layout, size, none)!;
    const p: V3 = [120, 700, 900];
    const at = project(p, pose, size, none)!;
    const ray = sight(at.x, at.y, pose, size, none);
    expect(distance(add(ray.from, mul(ray.way, distance(ray.from, p))), p)).toBeLessThan(0.01);
  });
});

describe('showing a whole lead', () => {
  const site = demoSite();
  const lead = leads(routeAll(site, layout));
  const spot = (deviceId: string, portId: string) => layout.ports.get(`${deviceId}/${portId}/front`)!;
  const see = (type: 'lead' | 'port', deviceId: string, portId: string, s = size, pad = none) => poseFor({ type, deviceId, portId }, layout, s, pad, usualAngle, lead)!;
  it('has both of its ends in the picture, and every bend between them', () => {
    for (const pad of [none, { top: 64, right: 400, bottom: 84, left: 24 }]) {
      const pose = see('lead', 'core', 'lan-17', size, pad);
      const area = clearArea(size, pad);
      const { line } = lead(spot('core', 'lan-17'))!;
      for (const p of [spot('core', 'lan-17').at, spot('panel-a', 'p-17').at, ...line]) {
        const at = project(p, pose, size, pad)!;
        expect(Math.abs(at.x - area.x)).toBeLessThan(area.w / 2);
        expect(Math.abs(at.y - area.y)).toBeLessThan(area.h / 2);
      }
      expect(pose.distance).toBeGreaterThan(see('port', 'core', 'lan-17', size, pad).distance);
    }
  });
  it('is the same from either end', () => {
    expect(see('lead', 'panel-a', 'p-17')).toEqual(see('lead', 'core', 'lan-17'));
  });
  it('looks from behind when both ends are at the back', () => {
    const back = [...layout.ports.values()].find((p) => p.out === -1 && lead(p))!;
    expect(eyeOf(see('lead', back.deviceId, back.portId))[2]).toBeLessThan(back.at[2]);
  });
  it('is just the jack when nothing is plugged in, when the other end is round the other side, and when all of it would be too small to make out', () => {
    expect(see('lead', 'core', 'lan-4')).toEqual(see('port', 'core', 'lan-4'));
    const round = [...layout.ports.values()].find((p) => p.side === 'front' && site.cables.some((c) => [c.a, c.b].some((e) => e.type === 'port' && e.deviceId === p.deviceId && e.portId === p.portId && e.side === 'front')) && !lead(p))!;
    expect(see('lead', round.deviceId, round.portId)).toEqual(see('port', round.deviceId, round.portId));
    const tiny = { w: 90, h: 70 };
    expect(see('lead', 'core', 'lan-17', tiny)).toEqual(see('port', 'core', 'lan-17', tiny));
  });
});

describe('moving the camera', () => {
  const poses = VIEWS.map((v) => poseFor(v, layout, size, none)!);
  it('starts and ends where it should, and takes half a second or a little more', () => {
    for (const a of poses) for (const b of poses) {
      expect(between(a, b, 0)).toEqual(a);
      expect(distance(eyeOf(between(a, b, 1)), eyeOf(b))).toBeLessThan(0.01);
      expect(moveTime(a, b)).toBeGreaterThanOrEqual(500);
      expect(moveTime(a, b)).toBeLessThanOrEqual(800);
    }
  });
  it('has no jumps on the way', () => {
    for (const a of poses) for (const b of poses) {
      let last: Pose = a;
      const reach = distance(eyeOf(a), eyeOf(b)) + Math.max(a.distance, b.distance) * 3.2;
      for (let i = 1; i <= 100; i++) {
        const now = between(a, b, i / 100);
        expect(distance(eyeOf(last), eyeOf(now))).toBeLessThan(reach * 0.12 + 1);
        last = now;
      }
    }
  });
  it('never sinks through the floor or into a rack', () => {
    const lim = limitsFor(layout, size);
    const home = poses[0];
    for (let yaw = -3.1; yaw < 3.1; yaw += 0.21) for (const pitch of [-1.2, -0.1, 0.4, 1.5]) for (const d of [1, 90, 400, 1500, 9000, 1e6]) {
      const p = holdBack({ ...home, yaw, pitch, distance: d }, lim);
      const eye = eyeOf(p);
      expect(eye[1]).toBeGreaterThan(20);
      for (const r of layout.racks) expect(inside(r.box, eye)).toBe(false);
      expect(p.distance).toBeLessThan(home.distance * 4);
    }
  });
  it('zooms towards what is under the pointer', () => {
    const pose = poses[0];
    const p: V3 = [200, 900, 960];
    const before = project(p, pose, size, none)!;
    const after = project(p, zoomTowards(pose, p, 0.6), size, none)!;
    expect(after.x).toBeCloseTo(before.x, 4);
    expect(after.y).toBeCloseTo(before.y, 4);
  });
});
