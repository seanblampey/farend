// Connecting two ports only works when they can be picked, so every jack has to be within a few presses of the whole rack,
// on a small laptop and on a phone as well as on a big screen.
import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { makeRack, makeSite } from '../../shared/make.ts';
import type { Site } from '../../shared/schema.ts';
import { eyeOf, focal, poseFor, project, type Pad, type Pose, type Size } from './frame.ts';
import { ends, layoutSite, type Layout, type PortSpot } from './layout.ts';
import { GEAR, put } from './made-up.ts';
import { jackNear, pickAt, withJack, type Aim, type Things } from './pick.ts';
import { routeAll } from './route.ts';
import type { View3D } from './types.ts';
import { passes, type V3 } from './vec.ts';

type Screen = { size: Size; pad: Pad; touch: boolean };
const SCREENS: Record<string, Screen> = {
  'a small laptop': { size: { w: 1366, h: 712 }, pad: { top: 64, right: 424, bottom: 80, left: 24 }, touch: false },
  'a low, wide laptop': { size: { w: 1536, h: 674 }, pad: { top: 64, right: 424, bottom: 80, left: 24 }, touch: false },
  'a big screen': { size: { w: 1920, h: 1024 }, pad: { top: 64, right: 424, bottom: 80, left: 24 }, touch: false },
  'a phone': { size: { w: 390, h: 740 }, pad: { top: 60, right: 14, bottom: 250, left: 14 }, touch: true },
  'a small phone': { size: { w: 360, h: 540 }, pad: { top: 60, right: 14, bottom: 250, left: 14 }, touch: true },
  'a phone on its side': { size: { w: 852, h: 290 }, pad: { top: 12, right: 71, bottom: 70, left: 71 }, touch: true },
};
/** Everything in one tall rack: a 48-port switch at each end of it, a panel, a server, storage with all its sockets at the back, a small switch on a shelf. */
const tall = (): Site => makeSite({
  name: 'Tall', racks: [makeRack({ id: 'r', name: 'Rack', kind: 'floor', units: 42, depth: 900 })], templates: GEAR,
  devices: [put('top', 'switch-48', 'r', 42), put('panel', 'panel-24', 'r', 40), put('server', 'server', 'r', 20), put('storage', 'storage', 'r', 15), put('tray', 'shelf', 'r', 10), put('small', 'switch-8', 'r', 10, 40), put('low', 'switch-48', 'r', 1)],
});

type Place = { l: Layout; things: Things };
const placeOf = (site: Site): Place => { const l = layoutSite(site); return { l, things: { site, layout: l, routes: routeAll(site, l).list, glass: false, spaces: false, joining: true } }; };
const aimAt = (p: PortSpot, pose: Pose, { size, pad, touch }: Screen): Aim | null => { const at = project(p.at, pose, size, pad); return at && { pose, size, pad, x: at.x, y: at.y, touch }; };
const wide = (p: PortSpot, pose: Pose, size: Size): number => (focal(pose.fov, size) / project(p.at, pose, size, { top: 0, right: 0, bottom: 0, left: 0 })!.depth) * p.jack.w;

/** How many presses it takes to pick this jack, always pressing where it is drawn. Infinity when it never works, or when a press that ought to come closer says that this is close enough. */
function presses({ l, things }: Place, jack: PortSpot, screen: Screen, from: View3D): number {
  let pose = poseFor(from, l, screen.size, screen.pad)!;
  for (let n = 1; n <= 4; n++) {
    const aim = aimAt(jack, pose, screen);
    const got = aim && withJack(l, aim, pickAt(things, aim));
    if (got?.type === 'port') return got.deviceId === jack.deviceId && got.portId === jack.portId && got.side === jack.side ? n : Infinity;
    if (got?.type !== 'device' || got.deviceId !== jack.deviceId || got.close) return Infinity;
    pose = poseFor({ type: 'jacks', deviceId: got.deviceId, near: got.near }, l, screen.size, screen.pad)!;
  }
  return Infinity;
}

describe('getting to a port while connecting', () => {
  for (const [name, screen] of Object.entries(SCREENS)) for (const [what, site] of [['the sample', demoSite()], ['a rack of 42 units', tall()]] as const) {
    it(`takes a press or three on ${name}, for every port in ${what}`, () => {
      const place = placeOf(site);
      const never: string[] = [];
      let tried = 0;
      for (const p of place.l.ports.values()) {
        // From in front, or from behind for what is there.
        const n = presses(place, p, screen, { type: p.out === 1 ? 'front' : 'back' });
        tried++;
        if (n > 3) never.push(p.key);
      }
      expect(tried).toBeGreaterThan(100);
      // Gear can hide a jack or two of its neighbour. Nearly all of them have to work.
      expect(never.length, never.slice(0, 12).join(', ')).toBeLessThan(tried * 0.02);
    });
  }

  for (const [name, screen] of Object.entries(SCREENS)) for (const [what, site] of [['the sample', demoSite()], ['a rack of 42 units', tall()]] as const) {
    it(`never leaves a press on gear unanswered on ${name}, in ${what}: it comes closer, or its ports are easy to pick already`, () => {
      const { l, things } = placeOf(site);
      const silent: string[] = [];
      let tried = 0;
      for (const d of l.devices.values()) for (const type of ['front', 'back'] as const) for (const over of [-0.47, -0.2, 0.1, 0.47]) {
        const out = type === 'front' ? 1 : -1;
        const spot: V3 = [d.at[0] + over * d.width, d.at[1] + d.height * 0.5, out === 1 ? d.box.max[2] : d.box.min[2]];
        let pose = poseFor({ type }, l, screen.size, screen.pad)!;
        for (let n = 1; n <= 4; n++) {
          const at = project(spot, pose, screen.size, screen.pad);
          const aim = at && { pose, size: screen.size, pad: screen.pad, x: at.x, y: at.y, touch: screen.touch };
          const got = aim && withJack(l, aim, pickAt(things, aim));
          // Anything else has an answer of its own, and so does gear without a port.
          if (got?.type !== 'device' || !got.near || got.close) break;
          tried++;
          const next = poseFor({ type: 'jacks', deviceId: got.deviceId, near: got.near }, l, screen.size, screen.pad)!;
          if (Math.hypot(...next.target.map((x, i) => x - pose.target[i]), next.distance - pose.distance) < 1 && next.yaw === pose.yaw && next.pitch === pose.pitch) { silent.push(`${got.deviceId} by ${got.near.portId} from the ${type}`); break; }
          pose = next;
        }
      }
      expect(tried).toBeGreaterThan(10);
      expect(silent).toEqual([]);
    });
  }

  it('shows the whole device when that leaves its jacks easy to hit, and otherwise the part round the spot that was pressed', () => {
    const { l } = placeOf(demoSite());
    const [first, last] = ['lan-1', 'lan-47'].map((id) => l.ports.get(`core/${id}/front`)!);
    const poseOn = (screen: Screen, p: PortSpot): Pose => poseFor({ type: 'jacks', deviceId: 'core', near: { portId: p.portId, side: 'front' } }, l, screen.size, screen.pad)!;
    const shows = (screen: Screen, pose: Pose, p: PortSpot): boolean => { const at = project(p.at, pose, screen.size, screen.pad)!; return at.x > screen.pad.left && at.x < screen.size.w - screen.pad.right; };
    const laptop = SCREENS['a small laptop'];
    expect([first, last].map((p) => shows(laptop, poseOn(laptop, first), p))).toEqual([true, true]);
    const phone = SCREENS['a phone'];
    expect([first, last].map((p) => shows(phone, poseOn(phone, first), p))).toEqual([true, false]);
    expect([first, last].map((p) => shows(phone, poseOn(phone, last), p))).toEqual([false, true]);
    for (const [screen, p] of [[laptop, first], [phone, first], [phone, last]] as const) expect(wide(p, poseOn(screen, p), screen.size)).toBeGreaterThan(17);
  });

  it('goes round to the back of gear that has its ports there', () => {
    const { l, things } = placeOf(tall());
    const laptop = SCREENS['a small laptop'];
    const front = poseFor({ type: 'front' }, l, laptop.size, laptop.pad)!;
    const behind = (deviceId: string): boolean => Math.cos(poseFor({ type: 'jacks', deviceId }, l, laptop.size, laptop.pad)!.yaw) < 0;
    const socket = l.ports.get('storage/lan-1/front')!;
    expect(socket.out).toBe(-1);
    const aim = aimAt(socket, front, laptop)!;
    expect(pickAt(things, aim)).toEqual({ type: 'device', deviceId: 'storage' });
    const near = jackNear(l, aim, 'storage')!;
    const pose = poseFor({ type: 'jacks', deviceId: 'storage', near }, l, laptop.size, laptop.pad)!;
    expect(Math.cos(pose.yaw)).toBeLessThan(0);
    expect(pickAt(things, aimAt(l.ports.get(`storage/${near.portId}/${near.side}`)!, pose, laptop)!)).toEqual({ type: 'port', deviceId: 'storage', ...near });
    // It stays in front of anything with a socket there, even if that is only for a keyboard.
    expect([behind('storage'), behind('server'), behind('top')]).toEqual([true, false, false]);
  });

  it('shows the back of a panel behind the roof of a deep cabinet, and gear with deeper gear right above it', () => {
    const { l } = placeOf(tall());
    for (const screen of Object.values(SCREENS)) for (const deviceId of ['top', 'panel']) for (const type of ['jacks', 'device'] as const) {
      const back = [...l.ports.values()].filter((p) => p.deviceId === deviceId && p.out === -1);
      const near = back[Math.floor(back.length / 2)];
      const pose = poseFor(type === 'jacks' ? { type, deviceId, near: { portId: near.portId, side: near.side } } : { type, deviceId }, l, screen.size, screen.pad)!;
      if (type === 'device') { expect(Math.cos(pose.yaw)).toBeGreaterThan(0); continue; }
      const r = l.racks[0];
      const eye = eyeOf(pose);
      expect(ends(r).some((b) => passes(b, [near.at[0], near.at[1], near.at[2] - 4], eye)), deviceId).toBe(false);
    }
  });

  it('counts only ports and gear: a lead in the way doesn’t, and neither does the rack', () => {
    const { l, things } = placeOf(demoSite());
    const laptop = SCREENS['a small laptop'];
    for (const type of ['front', 'home'] as const) {
      const pose = poseFor({ type }, l, laptop.size, laptop.pad)!;
      const kinds = new Set<string>();
      for (let x = 30; x < 940; x += 7) for (let y = 70; y < 630; y += 7) kinds.add(pickAt(things, { pose, size: laptop.size, pad: laptop.pad, x, y, touch: false })?.type ?? 'nothing');
      expect([...kinds].filter((k) => !['device', 'port', 'nothing'].includes(k))).toEqual([]);
      expect(kinds).toContain('device');
      expect(kinds).toContain('nothing');
    }
  });

  it('has no jack to come up to on gear without any', () => {
    const made = makeSite({ name: 'Test', racks: [makeRack({ id: 'r', name: 'Rack', kind: 'floor', units: 9, depth: 600 })], templates: GEAR, devices: [put('tray', 'shelf', 'r', 3)] });
    const { l } = placeOf(made);
    const laptop = SCREENS['a small laptop'];
    const pose = poseFor({ type: 'front' }, l, laptop.size, laptop.pad)!;
    expect(jackNear(l, { pose, size: laptop.size, pad: laptop.pad, x: 400, y: 300, touch: false }, 'tray')).toBeNull();
    expect(poseFor({ type: 'jacks', deviceId: 'tray' }, l, laptop.size, laptop.pad)).not.toBeNull();
    expect(poseFor({ type: 'jacks', deviceId: 'gone' }, l, laptop.size, laptop.pad)).toBeNull();
  });
});
