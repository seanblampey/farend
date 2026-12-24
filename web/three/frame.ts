// Where the camera stands for each view, and how it gets from one to the next. Plain sums, no three.js.
import type { Side } from '../../shared/lookup.ts';
import { endKey } from '../../shared/lookup.ts';
import { solidAround, type DeviceSpot, type Layout, type PortSpot, type RackSpot } from './layout.ts';
import type { Routes } from './route.ts';
import type { View3D } from './types.ts';
import { add, box, clamp, corners, dot, emptyBox, grow, inside, join, mix, mix3, mul, passes, sub, type Box, type V3 } from './vec.ts';

/** Angles are in radians. `yaw` 0 looks straight at the wall; positive steps to the right. `fov` covers the canvas from top to bottom. */
export type Pose = { target: V3; yaw: number; pitch: number; distance: number; fov: number };
/** Which way the camera faces. */
export type Angle = Pick<Pose, 'yaw' | 'pitch'>;
export type Pad = { top: number; right: number; bottom: number; left: number };
export type Size = { w: number; h: number };

const deg = (d: number): number => (d * Math.PI) / 180;

/** Across, up and towards the camera. */
export function axes(yaw: number, pitch: number): { right: V3; up: V3; back: V3 } {
  const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
  return { right: [cy, 0, -sy], up: [-sy * sp, cp, -cy * sp], back: [sy * cp, sp, cy * cp] };
}
/** Dots that a millimetre of the nearest thing in this box takes up, for an eye whose view has this focal length in dots. */
export const dotsPerMm = (eye: V3, b: Box, zoom: number): number => zoom / Math.max(1, Math.hypot(...eye.map((v, k) => Math.max(b.min[k] - v, 0, v - b.max[k]))));
export const eyeOf = (p: Pose): V3 => add(p.target, mul(axes(p.yaw, p.pitch).back, p.distance));
/** Pixels that one millimetre covers, one millimetre away. */
export const focal = (fov: number, size: Size): number => size.h / 2 / Math.tan(fov / 2);

/** The middle of what the panels leave clear, and how big it is. Panels that cover nearly everything are ignored. */
export function clearArea(size: Size, pad: Pad): { x: number; y: number; w: number; h: number } {
  const w = Math.max(size.w * 0.25, size.w - pad.left - pad.right);
  const h = Math.max(size.h * 0.25, size.h - pad.top - pad.bottom);
  const x = clamp(pad.left + (size.w - pad.left - pad.right) / 2, w / 2, size.w - w / 2);
  const y = clamp(pad.top + (size.h - pad.top - pad.bottom) / 2, h / 2, size.h - h / 2);
  return { x, y, w, h };
}

/** The closest pose at this angle that keeps every point inside the clear area. `air` is the share left empty round the edge. */
export function frameUp(points: V3[], look: { yaw: number; pitch: number; fov: number }, size: Size, pad: Pad, air = 0.06): Pose {
  const { right, up, back } = axes(look.yaw, look.pitch);
  const f = focal(look.fov, size);
  const area = clearArea(size, pad);
  const [kx, ky] = [(area.w * (0.5 - air)) / f, (area.h * (0.5 - air)) / f];
  let [R, L, T, B, near, far] = [-Infinity, -Infinity, -Infinity, -Infinity, -Infinity, Infinity];
  for (const p of points) {
    const [a, b, c] = [dot(p, right), dot(p, up), dot(p, back)];
    R = Math.max(R, a + kx * c); L = Math.max(L, kx * c - a);
    T = Math.max(T, b + ky * c); B = Math.max(B, ky * c - b);
    near = Math.max(near, c); far = Math.min(far, c);
  }
  const depth = Math.max((R + L) / (2 * kx), (T + B) / (2 * ky), near + 20);
  const mid = (near + far) / 2;
  const target = add(add(mul(right, (R - L) / 2), mul(up, (T - B) / 2)), mul(back, mid));
  return { ...look, target, distance: depth - mid };
}

/** Where a point lands on the canvas, in pixels from its top-left corner. null when it is behind the camera. */
export function project(p: V3, pose: Pose, size: Size, pad: Pad): { x: number; y: number; depth: number } | null {
  const { right, up, back } = axes(pose.yaw, pose.pitch);
  const d = sub(p, pose.target);
  const depth = pose.distance - dot(d, back);
  if (depth < 1) return null;
  const k = focal(pose.fov, size) / depth;
  const area = clearArea(size, pad);
  return { x: area.x + dot(d, right) * k, y: area.y - dot(d, up) * k, depth };
}
/** Tells whether any part of a box could be in the picture. When it is close, it says yes. */
export function inPicture(pose: Pose, size: Size, pad: Pad): (b: Box) => boolean {
  const { right, up, back } = axes(pose.yaw, pose.pitch);
  const [eye, f, { x, y }] = [eyeOf(pose), focal(pose.fov, size), clearArea(size, pad)];
  // The four sides of the picture, each as the way into it from there.
  const ways = [[f, 0, -x], [-f, 0, x - size.w], [0, -f, -y], [0, f, y - size.h]].map(([a, b, c]) => add(add(mul(right, a), mul(up, b)), mul(back, c)));
  return (b) => ways.every((n) => n[0] * ((n[0] > 0 ? b.max : b.min)[0] - eye[0]) + n[1] * ((n[1] > 0 ? b.max : b.min)[1] - eye[1]) + n[2] * ((n[2] > 0 ? b.max : b.min)[2] - eye[2]) >= 0);
}
/** The line of sight through a spot on the canvas. */
export function sight(x: number, y: number, pose: Pose, size: Size, pad: Pad): { from: V3; way: V3 } {
  const { right, up, back } = axes(pose.yaw, pose.pitch);
  const f = focal(pose.fov, size);
  const area = clearArea(size, pad);
  const way = add(add(mul(right, (x - area.x) / f), mul(up, (area.y - y) / f)), mul(back, -1));
  const l = Math.hypot(...way);
  return { from: eyeOf(pose), way: mul(way, 1 / l) };
}

/** One side of a device, the front unless told otherwise, and enough of what is behind that to give it shape. */
const faceBox = (d: DeviceSpot, out = d.face): Box => {
  const deep = Math.min(d.depth, 70);
  const [z, proud] = out === d.face ? [d.at[2], d.proud] : [out === 1 ? d.box.max[2] : d.box.min[2], 0];
  const [z0, z1] = out === 1 ? [z - deep, z + proud + 24] : [z - proud - 24, z + deep];
  return box([d.box.min[0], d.box.min[1], z0], [d.box.max[0], d.box.max[1], z1]);
};
/** The part of a box this far either side of a spot, moved along where it would stick out past an end. */
const partOf = (b: Box, at: V3, half: [number, number]): Box => {
  const [x, y] = half.map((h, i) => { const r = Math.min(h, (b.max[i] - b.min[i]) / 2); const mid = clamp(at[i], b.min[i] + r, b.max[i] - r); return [mid - r, mid + r]; });
  return box([x[0], y[0], b.min[2]], [x[1], y[1], b.max[2]]);
};

export const LOOKS = {
  home: { yaw: deg(27), pitch: deg(8.5), fov: deg(24) },
  front: { yaw: 0, pitch: 0, fov: deg(6) },
  back: { yaw: Math.PI, pitch: deg(3), fov: deg(16) },
  rack: { yaw: deg(21), pitch: deg(7), fov: deg(24) },
  device: { yaw: deg(13), pitch: deg(11), fov: deg(24) },
  port: { yaw: deg(17), pitch: deg(13), fov: deg(26) },
} as const;

/** Room above a rack for the cables that leave through its roof. */
const SKY = 128;
/** A rack with what belongs to it: the cables going up out of it, or the name hanging under a shelf. */
const withRoom = (r: RackSpot): Box => (r.rack.kind === 'shelf'
  ? join(r.box, box([r.x - r.half * 0.6, r.bottom - 52, r.z], [r.x + r.half * 0.6, r.bottom, r.z]))
  : join(r.box, box([r.x - r.half - 20, r.top, r.z - 300], [r.x + r.half + 20, r.top + SKY, r.z - 60])));

/** Which way to look at a jack that nothing hangs in front of. */
export const usualAngle = (p: PortSpot): Angle => ({ yaw: LOOKS.port.yaw + (p.out === 1 ? 0 : Math.PI), pitch: LOOKS.port.pitch });

/** A lead from one jack to the other. */
export type Whole = { ends: [PortSpot, PortSpot]; line: V3[] };
/** The whole of a lead, given the jack at one end. null when there is none, or when its other end can't be seen from the same side. */
export type LeadAt = (p: PortSpot) => Whole | null;
export function leads(routes: Pick<Routes, 'list'>): LeadAt {
  const whole = new Map<PortSpot, Whole>();
  for (const { ends: [a, b], line } of routes.list) if (a && b && a.port.out === b.port.out) for (const { port } of [a, b]) whole.set(port, { ends: [a.port, b.port], line });
  return (p) => whole.get(p) ?? null;
}
/** How far round and how far up to stand, in degrees, when something solid is in the way of the usual look. From behind a rack its roof and the deeper gear in it soon are. */
const FLATTER = [[13, 5], [13, 1], [5, 1], [0, 1], [0, -4]];
/** Looks at these spots from the usual angle, or from the first one that shows more of them. */
function clearest(usual: Angle & { fov: number }, spots: V3[], solid: () => Box[], frame: (look: Angle & { fov: number }) => Pose): Pose {
  const round = Math.cos(usual.yaw) > 0 ? 0 : Math.PI;
  const boxes = solid();
  let [best, least]: [Pose | null, number] = [null, Infinity];
  for (const look of [usual, ...FLATTER.map(([yaw, pitch]) => ({ ...usual, yaw: round + deg(yaw), pitch: deg(pitch) }))]) {
    const pose = frame(look);
    const eye = eyeOf(pose);
    const hidden = spots.filter((at) => boxes.some((b) => passes(b, at, eye))).length;
    if (hidden < least) [best, least] = [pose, hidden];
    if (!hidden) break;
  }
  return best!;
}
/** Spots all over one side of a box, just off it. */
const spotsOn = (b: Box, out: 1 | -1, z: number): V3[] => [0.04, 0.27, 0.5, 0.73, 0.96].flatMap((x) => [0.2, 0.8].map((y): V3 => [mix(b.min[0], b.max[0], x), mix(b.min[1], b.max[1], y), z + out * 4]));

/** Room left round a lead for its plugs and the names beside its jacks. */
const ROUND = 22;
/** A jack smaller than this many dots can't be made out, so a lead is only shown whole when its jacks are larger. */
const LEAST_JACK = 9;

/** Dots across a jack that make it easy to hit, with a finger too. A device that would leave them smaller than `least` is shown in part, with jacks of the size of `part`. The far end of a device seen a little from the side is drawn smaller again, down to `drawn`. */
const EASY = { least: 18, part: 26, drawn: 16 };
const acrossJack = (p: PortSpot, pose: Pose, size: Size): number => (focal(pose.fov, size) / pose.distance) * p.jack.w;
/** Whether a jack is as easy to hit from here as coming closer would make it: on the side facing us, in the clear part of the picture, and large enough. */
export function easyToHit(p: PortSpot, pose: Pose, size: Size, pad: Pad): boolean {
  const at = project(p.at, pose, size, pad);
  if (!at || (eyeOf(pose)[2] - p.at[2]) * p.out <= 0) return false;
  const { x, y, w, h } = clearArea(size, pad);
  return Math.abs(at.x - x) <= w / 2 && Math.abs(at.y - y) <= h / 2 && (focal(pose.fov, size) / at.depth) * p.jack.w >= EASY.drawn;
}

/** Works out the pose for a view, or null when the thing it asks for is not in the picture. `angle` says which way to look at a jack. */
export function poseFor(view: View3D, l: Layout, size: Size, pad: Pad, angle = usualAngle, lead: LeadAt = () => null): Pose | null {
  const all = l.racks.reduce((b, r) => join(b, withRoom(r)), l.box);
  const tall = size.h > size.w * 1.15;
  switch (view.type) {
    case 'home': return frameUp(corners(all), tall ? { ...LOOKS.home, yaw: deg(20) } : LOOKS.home, size, pad, tall ? 0.045 : 0.04);
    case 'front': return frameUp(corners(all), LOOKS.front, size, pad, 0.035);
    case 'back': return frameUp(corners(all), LOOKS.back, size, pad, 0.035);
    case 'rack': {
      const r = l.rack.get(view.rackId);
      return r ? frameUp(corners(withRoom(r)), LOOKS.rack, size, pad, 0.045) : null;
    }
    case 'device': {
      const d = l.devices.get(view.deviceId);
      if (!d) return null;
      return showSide(l, d, d.face, faceBox(d), (b, look) => keepRoom(frameUp(corners(b), look, size, pad, tall ? 0.03 : 0.07)));
    }
    case 'jacks': {
      const d = l.devices.get(view.deviceId);
      if (!d) return null;
      const near = view.near && portIn(l, view.deviceId, view.near.portId, view.near.side);
      const out = near?.out ?? sideOfJacks(l, d);
      const face = faceBox(d, out);
      const all = showSide(l, d, out, face, (b, look) => keepRoom(frameUp(corners(b), look, size, pad, 0.03)));
      if (!near || acrossJack(near, all, size) >= EASY.least) return all;
      const { w, h } = clearArea(size, pad);
      const part = partOf(face, near.at, [w, h].map((n) => (n / 2 / EASY.part) * near.jack.w) as [number, number]);
      return showSide(l, d, out, part, (b, look) => keepRoom(frameUp(corners(b), look, size, pad, 0)));
    }
    case 'lead': case 'port': {
      const p = portIn(l, view.deviceId, view.portId, 'front');
      if (!p) return null;
      const whole = view.type === 'lead' ? lead(p) : null;
      if (whole) {
        const all = whole.line.reduce((b, at) => join(b, grow(box(at, at), [ROUND, ROUND, 0])), emptyBox());
        const racks = new Set(whole.ends.flatMap((e) => l.devices.get(e.deviceId)?.rack ?? []));
        const pose = clearest({ ...LOOKS.port, ...usualAngle(p) }, whole.ends.map((e) => add(e.at, [0, 0, e.out * 8])), () => [...racks].flatMap((r) => solidAround(l, r)),
          (look) => keepRoom(frameUp(corners(all), look, size, pad, 0.04)));
        if (acrossJack(p, pose, size) >= LEAST_JACK) return pose;
      }
      const look = { ...LOOKS.port, ...angle(p) };
      const r = tall ? 44 : 58;
      return keepRoom(frameUp(corners(box([p.at[0] - r, p.at[1] - r * 0.62, p.at[2] - 4], [p.at[0] + r, p.at[1] + r * 0.62, p.at[2] + 26])), look, size, pad, 0));
    }
  }
}
const portIn = (l: Layout, deviceId: string, portId: string, side: Side): PortSpot | undefined => l.ports.get(endKey(deviceId, portId, side));
/** One side of a device, or a part of it, from where nothing solid hides it. */
const showSide = (l: Layout, d: DeviceSpot, out: 1 | -1, side: Box, frame: (b: Box, look: Angle & { fov: number }) => Pose): Pose => {
  const z = out === 1 ? side.max[2] - 24 : side.min[2] + 24;
  return clearest({ ...LOOKS.device, yaw: LOOKS.device.yaw + (out === 1 ? 0 : Math.PI) }, spotsOn(side, out, z), () => solidAround(l, d.rack, d), (look) => frame(side, look));
};
/** The front of a device, unless every jack it has is at the back. */
function sideOfJacks(l: Layout, d: DeviceSpot): 1 | -1 {
  let other = false;
  for (const p of l.ports.values()) if (p.deviceId === d.device.id) { if (p.out === d.face) return d.face; other = true; }
  return other ? (d.face === 1 ? -1 : 1) : d.face;
}
/** Close views never come nearer than this, so plugs and loops stay in front of the lens. */
const keepRoom = (p: Pose): Pose => ({ ...p, distance: Math.max(p.distance, 170) });

const turnTo = (from: number, to: number): number => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * A point on the way between two poses, 0 to 1. Zooming heads straight for the place it ends up at, long hops pull back in the
 * middle, and going round to the back swings wide of the racks.
 */
export function between(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a;
  if (t >= 1) return { ...b, yaw: turnTo(a.yaw, b.yaw) };
  // Distances are compared as sizes on screen, so a change of lens does not look like a lurch.
  const [za, zb] = [a.distance * Math.tan(a.fov / 2), b.distance * Math.tan(b.fov / 2)];
  const z = za * (zb / za) ** t;
  const s = Math.abs(za - zb) < 1e-3 * za ? t : (za - z) / (za - zb);
  const travel = Math.hypot(...sub(b.target, a.target)) / (2 * Math.max(za, zb));
  const swing = Math.abs(turnTo(a.yaw, b.yaw) - a.yaw);
  const lift = 1 + 4 * t * (1 - t) * (clamp(travel - 0.5, 0, 2) * 0.55 + clamp(swing - 0.9, 0, 2.3) * 0.25);
  const fov = mix(a.fov, b.fov, t);
  return {
    target: mix3(a.target, b.target, clamp(s, 0, 1)), yaw: mix(a.yaw, turnTo(a.yaw, b.yaw), t), pitch: mix(a.pitch, b.pitch, t),
    fov, distance: (z * lift) / Math.tan(fov / 2),
  };
}

/** Slow at both ends. */
export const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** How long a move should take in milliseconds: a nudge is quick, a trip round the back takes longer. */
export function moveTime(a: Pose, b: Pose): number {
  const zoom = Math.abs(Math.log((b.distance * Math.tan(b.fov / 2)) / (a.distance * Math.tan(a.fov / 2))));
  const turn = Math.abs(turnTo(a.yaw, b.yaw) - a.yaw);
  const shift = Math.hypot(...sub(b.target, a.target)) / (a.distance + b.distance);
  return clamp(500 + 90 * zoom + 70 * turn + 200 * shift, 500, 800);
}

export type Limits = { near: number; far: number; /** Solid things the camera must stay out of. */ solid: Box[]; room: Box; /** The view of everything, which zooming out leads back to. */ home: Pose };
export function limitsFor(l: Layout, size: Size): Limits {
  const whole = frameUp(corners(l.box), LOOKS.home, size, { top: 0, right: 0, bottom: 0, left: 0 }, 0);
  return { near: 60, far: whole.distance * 2.1, solid: l.racks.map((r) => grow(r.box, [6, 6, 34])), room: grow(l.box, [400, 100, 300]), home: whole };
}

/** Keeps the camera above the floor, out of the racks and within reach of them. */
export function holdBack(p: Pose, lim: Limits): Pose {
  const pitch = clamp(p.pitch, deg(-12), deg(72));
  const target = p.target.map((v, i) => clamp(v, lim.room.min[i], lim.room.max[i])) as V3;
  const scale = Math.tan(deg(24) / 2) / Math.tan(p.fov / 2);
  let distance = clamp(p.distance, lim.near * scale, lim.far * scale);
  const { back } = axes(p.yaw, pitch);
  // Out past the far side of any rack the camera would otherwise be standing in.
  for (let pass = 0; pass < 2; pass++) for (const b of lim.solid) {
    if (!inside(b, add(target, mul(back, distance)))) continue;
    let out = Infinity;
    for (let i = 0; i < 3; i++) if (Math.abs(back[i]) > 1e-6) out = Math.min(out, ((back[i] > 0 ? b.max[i] : b.min[i]) - target[i]) / back[i]);
    distance = Math.max(distance, out + 1);
  }
  // Tip the view rather than sink through the floor.
  const lowest = 30;
  const eye = target[1] + Math.sin(pitch) * distance;
  if (eye < lowest) return { ...p, target, distance, pitch: Math.asin(clamp((lowest - target[1]) / distance, -1, 1)) };
  return { ...p, target, distance, pitch };
}

/** Zooms by `factor` while keeping whatever is under the pointer where it is. `at` is the spot being pointed at. */
export function zoomTowards(p: Pose, at: V3 | null, factor: number): Pose {
  if (!at) return { ...p, distance: p.distance * factor };
  return { ...p, distance: p.distance * factor, target: add(at, mul(sub(p.target, at), factor)) };
}
