import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { Rig } from './camera.ts';
import { eyeOf, limitsFor, poseFor, project, type Pad, type Pose } from './frame.ts';
import { layoutSite } from './layout.ts';
import { inside, type V3 } from './vec.ts';

const size = { w: 1440, h: 900 };
const none: Pad = { top: 0, right: 0, bottom: 0, left: 0 };
const layout = layoutSite(demoSite());
const home = poseFor({ type: 'home' }, layout, size, none) as Pose;
const port = poseFor({ type: 'port', deviceId: 'core', portId: 'p17' }, layout, size, none) ?? (poseFor({ type: 'device', deviceId: 'core' }, layout, size, none) as Pose);
const rig = (still = false): Rig => new Rig(home, limitsFor(layout, size), still);
/** Runs at 60 frames a second until it settles, and says how long that took. */
function settle(r: Rig, from = 0, watch?: (p: Pose) => void): number {
  for (let i = 1; i < 600; i++) { const go = r.step(from + i * 16.7, 0.0167); watch?.(r.pose); if (!go) return i * 16.7; }
  return Infinity;
}

describe('moving the camera', () => {
  it('takes between 500 and 800 milliseconds to reach a view, and arrives exactly', () => {
    const r = rig();
    r.go(port, none, 0);
    const took = settle(r);
    expect(took).toBeGreaterThan(490);
    expect(took).toBeLessThan(830);
    expect(r.pose.target).toEqual(port.target);
    expect(r.pose.distance).toBeCloseTo(port.distance, 6);
    expect(r.travelling).toBe(false);
  });
  it('gives way to a hand half way, without a jump', () => {
    const r = rig();
    r.go(port, none, 0);
    r.step(300, 0.0167);
    const there = r.pose;
    r.turn(3, 0);
    r.step(317, 0.0167);
    expect(r.travelling).toBe(false);
    expect(r.steered).toBe(true);
    expect(Math.abs(r.pose.distance - there.distance)).toBeLessThan(there.distance * 0.01);
    expect(Math.abs(r.pose.yaw - there.yaw)).toBeLessThan(0.03);
  });
  it('jumps when asked for no movement', () => {
    const r = rig(true);
    r.go(port, none, 0);
    expect(r.pose).toBe(port);
    r.turn(100, 0);
    expect(r.pose.yaw).toBeCloseTo(port.yaw - 0.62, 5);
    expect(settle(r)).toBeLessThan(20);
  });
  it('keeps the spot under the pointer still while zooming in', () => {
    const r = rig();
    const spot: V3 = [layout.racks[0].x + 120, 700, layout.racks[0].z];
    const before = project(spot, r.pose, size, none)!;
    for (let i = 0; i < 6; i++) r.zoom(0.85, spot);
    settle(r, 0, (p) => {
      const now = project(spot, p, size, none)!;
      expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan(0.6);
    });
    expect(r.pose.distance).toBeLessThan(home.distance * 0.5);
  });
  it('never goes through the floor or into a rack, however it is pushed', () => {
    const r = rig();
    const push: (() => void)[] = [() => r.turn(400, -900), () => r.zoom(0.2, null), () => r.slide(500, 700, size), () => r.turn(-1300, 200), () => r.zoom(0.1, [0, 500, 400]), () => r.turn(200, 2000), () => r.zoom(40, null)];
    for (const p of push) {
      p();
      settle(r);
      const eye = eyeOf(r.pose);
      expect(eye[1]).toBeGreaterThan(20);
      for (const s of layout.racks) expect(inside(s.box, eye)).toBe(false);
    }
  });
  it('coasts to a stop after a flick', () => {
    const r = rig();
    r.turn(10, 0);
    settle(r);
    const { yaw } = r.pose;
    r.flick(900, 0);
    const took = settle(r);
    expect(r.pose.yaw).toBeLessThan(yaw - 0.2);
    expect(took).toBeLessThan(2500);
  });
  it('comes to rest, so nothing needs drawing', () => {
    const r = rig();
    r.go(port, none, 0);
    settle(r);
    expect(r.step(9999, 0.0167)).toBe(false);
    expect(r.step(10016, 0.0167)).toBe(false);
  });
});
