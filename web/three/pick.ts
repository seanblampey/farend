// What the pointer is on. Plain sums on the same numbers the picture is drawn from, so it works the same for a mouse, a pen
// or a finger, and never has to ask the graphics card.
import type { Site } from '../../shared/schema.ts';
import { endKey } from '../../shared/lookup.ts';
import { axes, clearArea, easyToHit, eyeOf, focal, sight, type Pad, type Pose, type Size } from './frame.ts';
import { emptyUnits, ends, opaque, posts, unitBox, type DeviceSpot, type Layout, type PortSpot } from './layout.ts';
import type { Route } from './route.ts';
import type { OwnJack, Pick3D } from './types.ts';
import { add, dot, mul, type Box, type V3 } from './vec.ts';

export type Ray = { from: V3; way: V3 };
/** How far along the ray it enters a box, or null when it misses. A ray that starts inside counts as 0. */
export function hitBox({ from, way }: Ray, b: Box): number | null {
  let [enter, leave] = [0, Infinity];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(way[i]) < 1e-9) { if (from[i] < b.min[i] || from[i] > b.max[i]) return null; continue; }
    const [p, q] = [(b.min[i] - from[i]) / way[i], (b.max[i] - from[i]) / way[i]];
    enter = Math.max(enter, Math.min(p, q)); leave = Math.min(leave, Math.max(p, q));
  }
  return enter <= leave ? enter : null;
}
/** Where the ray crosses a wall-like plane at this depth, or null when it runs away from it. */
export function hitPlane({ from, way }: Ray, z: number): { at: V3; far: number } | null {
  if (Math.abs(way[2]) < 1e-6) return null;
  const far = (z - from[2]) / way[2];
  return far > 0 ? { at: add(from, mul(way, far)), far } : null;
}

export type Eyesight = { pose: Pose; size: Size; pad: Pad };
export type Aim = Eyesight & { x: number; y: number; /** Fingers are wider than a mouse pointer. */ touch: boolean };
/** Everything there is to point at. */
export type Things = {
  site: Site; layout: Layout; routes: Route[];
  /** With the lights off everything is glass, so things behind other things can be picked too. */
  glass: boolean;
  /** Offer the empty units, for putting equipment in. */
  spaces: boolean;
  /** Two jacks are being connected, so nothing counts but jacks and the gear they are on. */
  joining: boolean;
};

/** Jacks drawn smaller than this many pixels across are too small to mean, so the equipment is picked instead. Picking the wrong one matters more while connecting. */
const TOO_SMALL = { mouse: 5.5, touch: 9 };
const TOO_SMALL_TO_JOIN = { mouse: 7, touch: 16 };
/** Pixels either side of a cable that still count as on it. */
const NEAR_CABLE = { mouse: 6, touch: 13 };
/** What still counts as on a jack, in pixels: the smallest its target gets, and how far past its edge the target goes however large it is, so that nothing is dead between two jacks. */
export type Reach = { least: number; past: number };
const ON_JACK: Record<'mouse' | 'touch', Reach> = { mouse: { least: 15, past: 4 }, touch: { least: 30, past: 6 } };
/** What shows of a jack. Round the back of a panel it is the block the building's cable is punched into. */
export const jackSize = (p: PortSpot): [number, number] => (p.side === 'back' ? [14.4, 16] : [p.jack.w, p.jack.h]);

/** The nearest solid thing in the way, and how far off it is. */
function firstSolid(ray: Ray, l: Layout): { far: number; device: DeviceSpot | null; rackId: string | null } {
  let best: { far: number; device: DeviceSpot | null; rackId: string | null } = { far: Infinity, device: null, rackId: null };
  for (const d of l.devices.values()) {
    if (hitBox(ray, d.box) === null) continue;
    for (const b of opaque(d)) { const far = hitBox(ray, b); if (far !== null && far < best.far) best = { far, device: d, rackId: null }; }
  }
  for (const r of l.racks) {
    if (hitBox(ray, r.box) === null) continue;
    const boards = l.boards.filter((x) => x.rackId === r.rack.id).map((x) => x.box);
    for (const p of [...posts(r), ...ends(r), ...boards]) { const far = hitBox(ray, p); if (far !== null && far < best.far) best = { far, device: null, rackId: r.rack.id }; }
  }
  return best;
}

/** The spot in the room under the pointer: on the first solid thing there, or as deep as whatever is being looked at. */
export function spotUnder(ray: Ray, l: Layout, pose: Pose): V3 {
  const { far } = firstSolid(ray, l);
  return add(ray.from, mul(ray.way, far < Infinity ? far : pose.distance / Math.max(0.2, -dot(ray.way, axes(pose.yaw, pose.pitch).back))));
}

type Found<T> = { it: T; far: number; miss: number; /** Right on it, rather than close by. */ on: boolean };

/** The closest cable to the pointer on the screen that nothing solid hides. */
function nearCable(routes: Route[], aim: Aim, hiddenPast: number, reach: number): (Found<Route> & { along: number }) | null {
  const { pose, size, pad, x, y } = aim;
  const { right, up, back } = axes(pose.yaw, pose.pitch);
  const area = clearArea(size, pad);
  const f = focal(pose.fov, size);
  const t = pose.target;
  let best: (Found<Route> & { along: number }) | null = null;
  for (const r of routes) {
    let along = 0;
    let [px, py, pd] = [0, 0, -1];
    for (let i = 0; i < r.line.length; i++) {
      const p = r.line[i];
      const [a, b, c] = [p[0] - t[0], p[1] - t[1], p[2] - t[2]];
      const depth = pose.distance - (a * back[0] + b * back[1] + c * back[2]);
      const k = f / Math.max(depth, 1);
      const qx = area.x + (a * right[0] + b * right[1] + c * right[2]) * k;
      const qy = area.y - (a * up[0] + b * up[1] + c * up[2]) * k;
      if (i && pd > 1 && depth > 1) {
        const step = Math.hypot(p[0] - r.line[i - 1][0], p[1] - r.line[i - 1][1], p[2] - r.line[i - 1][2]);
        const [dx, dy] = [qx - px, qy - py];
        const s = Math.min(1, Math.max(0, ((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy || 1)));
        const here = along + step * s;
        const deep = pd + (depth - pd) * s;
        const half = (r.thick / 2) * (f / deep);
        const miss = Math.max(0, Math.hypot(px + dx * s - x, py + dy * s - y) - half);
        // The end that fades away can't be seen, so it can't be picked.
        const gone = (!r.ends[0] && here < 90) || (!r.ends[1] && here > r.length - 90);
        if (miss <= reach && deep < hiddenPast && !gone && (!best || (miss === 0 && best.miss === 0 ? deep < best.far : miss < best.miss))) {
          best = { it: r, far: deep, miss, on: miss <= 1, along: here };
        }
        along += step;
      }
      px = qx; py = qy; pd = depth;
    }
  }
  return best;
}

/** The jack under the pointer. Small ones get a bigger target, and the closest wins where targets overlap. */
export function nearPort(l: Layout, ray: Ray, aim: Aim, hiddenPast: number, { least, past }: Reach, joining: boolean): Found<PortSpot> | null {
  const { pose, size } = aim;
  const { back } = axes(pose.yaw, pose.pitch);
  const f = focal(pose.fov, size);
  const small = (joining ? TOO_SMALL_TO_JOIN : TOO_SMALL)[aim.touch ? 'touch' : 'mouse'];
  const eye = eyeOf(pose);
  let best: Found<PortSpot> | null = null;
  const planes = new Map<number, ReturnType<typeof hitPlane>>();
  for (const p of l.ports.values()) {
    if (ray.way[2] * p.out >= 0) continue;
    let hit = planes.get(p.at[2]);
    if (hit === undefined) { hit = hitPlane(ray, p.at[2]); planes.set(p.at[2], hit); }
    if (!hit || hit.far > hiddenPast) continue;
    const [dx, dy] = [Math.abs(hit.at[0] - p.at[0]), Math.abs(hit.at[1] - p.at[1])];
    if (dx > 90 || dy > 90) continue;
    const k = f / Math.max(1, dot(eye, back) - dot(p.at, back));
    const [jw, jh] = jackSize(p);
    if (jw * k < small) continue;
    if (dx > Math.max(jw / 2 + past / k, least / k / 2) || dy > Math.max(jh / 2 + past / k, least / k / 2)) continue;
    const miss = Math.hypot(Math.max(0, dx - jw / 2), Math.max(0, dy - jh / 2)) * k;
    if (!best || miss < best.miss || (miss === best.miss && Math.hypot(dx, dy) < Math.hypot(hit.at[0] - best.it.at[0], hit.at[1] - best.it.at[1]))) best = { it: p, far: hit.far, miss, on: miss === 0 };
  }
  return best;
}

/** The jack of a device that is closest to the pointer. Those on the side facing it come first; round the other side counts when there are no others. */
export function jackNear(l: Layout, aim: Aim, deviceId: string): OwnJack | null {
  const ray = sight(aim.x, aim.y, aim.pose, aim.size, aim.pad);
  let best: { p: PortSpot; miss: number; facing: boolean } | null = null;
  for (const p of l.ports.values()) {
    if (p.deviceId !== deviceId) continue;
    const facing = ray.way[2] * p.out < 0;
    if (best?.facing && !facing) continue;
    const at = hitPlane(ray, p.at[2])?.at;
    const miss = at ? Math.hypot(at[0] - p.at[0], at[1] - p.at[1]) : Infinity;
    if (!best || (facing && !best.facing) || miss < best.miss) best = { p, miss, facing };
  }
  return best && { portId: best.p.portId, side: best.p.side };
}
/** While connecting, gear comes with its closest jack, so that the page can go up to it, and with whether that is close enough already. */
export function withJack(l: Layout, aim: Aim, p: Pick3D | null): Pick3D | null {
  const near = p?.type === 'device' ? jackNear(l, aim, p.deviceId) : null;
  if (p?.type !== 'device' || !near) return p;
  const close = easyToHit(l.ports.get(endKey(p.deviceId, near.portId, near.side))!, aim.pose, aim.size, aim.pad);
  return { ...p, near, ...(close && { close }) };
}

const portPick = (p: PortSpot): Pick3D => ({ type: 'port', deviceId: p.deviceId, portId: p.portId, side: p.side });

/** What is under the pointer: a jack, a cable, a piece of equipment, an empty unit or a rack, whichever a person would say. */
export function pickAt(t: Things, aim: Aim): Pick3D | null {
  const { site, layout: l } = t;
  const kind = aim.touch ? 'touch' : 'mouse';
  const ray = sight(aim.x, aim.y, aim.pose, aim.size, aim.pad);
  const solid = firstSolid(ray, l);
  const { back } = axes(aim.pose.yaw, aim.pose.pitch);
  const forward = -dot(ray.way, back);
  const cable = t.joining ? null : nearCable(t.routes, aim, t.glass ? Infinity : solid.far * forward + 5, NEAR_CABLE[kind]);
  const port = nearPort(l, ray, aim, t.glass ? Infinity : solid.far + 7, ON_JACK[kind], t.joining);
  if (cable?.on) {
    // A plug belongs to its jack; past the plug it is the cable.
    const own = cable.it.ends.find((e, i) => e && port?.it === e.port && (i ? cable.it.length - cable.along : cable.along) < 12);
    if (!own && !(port?.on && port.far * forward < cable.far)) return { type: 'cable', cableId: cable.it.cable.id };
  }
  if (port && (port.on || !cable || port.miss <= cable.miss)) return portPick(port.it);
  if (cable) return { type: 'cable', cableId: cable.it.cable.id };
  if (t.spaces) for (const r of l.racks) {
    const hit = hitPlane(ray, r.z);
    if (!hit || hit.far > solid.far + 40 || Math.abs(hit.at[0] - r.x) > r.half) continue;
    const u = emptyUnits(site, r.rack.id).find((n) => { const b = unitBox(r, n); return hit.at[1] >= b.min[1] && hit.at[1] < b.max[1]; });
    if (u !== undefined) return { type: 'space', rackId: r.rack.id, u };
  }
  if (solid.device) return { type: 'device', deviceId: solid.device.device.id };
  if (t.joining) return null;
  if (solid.rackId) return { type: 'rack', rackId: solid.rackId };
  // Looking in through an empty unit still means the rack.
  const rack = l.racks.map((r) => ({ r, far: hitBox(ray, r.box) })).filter((x) => x.far !== null).sort((a, b) => a.far! - b.far!)[0];
  return rack ? { type: 'rack', rackId: rack.r.rack.id } : null;
}

/** A spot on the thing, for pointing at it or hanging a label from it. null when it is not in this picture. */
export function spotOf(pick: Pick3D, l: Layout, routes: Map<string, Route>): V3 | null {
  switch (pick.type) {
    case 'port': return l.ports.get(`${pick.deviceId}/${pick.portId}/${pick.side}`)?.at ?? null;
    case 'device': { const d = l.devices.get(pick.deviceId); return d ? [d.at[0], d.at[1] + d.height / 2, d.at[2] + d.face * d.proud] : null; }
    case 'rack': { const r = l.rack.get(pick.rackId); return r ? [r.x, (r.bottom + r.top) / 2, r.z] : null; }
    case 'space': { const r = l.rack.get(pick.rackId); if (!r) return null; const b = unitBox(r, pick.u); return [r.x, (b.min[1] + b.max[1]) / 2, r.z]; }
    case 'cable': {
      const r = routes.get(pick.cableId);
      if (!r) return null;
      // Half way along the part that shows.
      const [from, to] = [r.ends[0] ? 0 : 120, r.length - (r.ends[1] ? 0 : 120)];
      let left = (from + to) / 2;
      for (let i = 1; i < r.line.length; i++) {
        const [a, b] = [r.line[i - 1], r.line[i]];
        const step = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        if (left <= step) return [0, 1, 2].map((k) => a[k] + ((b[k] - a[k]) * left) / (step || 1)) as V3;
        left -= step;
      }
      return r.line[r.line.length - 1];
    }
  }
}
