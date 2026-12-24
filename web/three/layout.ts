// Where everything stands, in millimetres. The wall is z = 0, the floor is y = 0, racks look towards +z,
// and x = 0 is the middle of whatever is shown. Everything else (drawing, routing, picking) works from these numbers.
import { faceplate, type Faceplate, type PortBox } from '../../shared/faceplate.ts';
import { endKey, freeSpace, isPanel, lookup, templateOf, unitsHigh, type Side } from '../../shared/lookup.ts';
import { RACK_UNIT, RACK_WIDTH } from '../../shared/make.ts';
import type { Device, Rack, RackKind, Site, Template } from '../../shared/schema.ts';
import { box, clamp, emptyBox, join, type Box, type V3 } from './vec.ts';

/** The frame around the units: at each side, under unit 1 and over the top one. `gap` is the space left behind it. */
const FRAME: Record<RackKind, { side: number; under: number; over: number; gap: number }> = {
  floor: { side: 58.7, under: 112, over: 46, gap: 170 },
  wall: { side: 58.7, under: 64, over: 46, gap: 0 },
  open: { side: 58.7, under: 84, over: 40, gap: 240 },
  shelf: { side: 34, under: 18, over: 0, gap: 0 },
};
const BETWEEN_RACKS = 250;
/** How far apart the rings of a cable tidy are, and the room inside them, measured from its bottom edge and the front of the rack. */
export const RINGS = { at: [-196, -118, -40, 40, 118, 196], y0: 7, y1: 37, z1: 72 };
/** Half the thickness of the rod each ring is bent from. */
export const RING_ROD = 2;
export const ringsOf = (width: number): number[] => { const k = Math.min(1, (width / 2 - 24.6) / 200); return RINGS.at.map((x) => x * k); };
export const isBrush = (d: DeviceSpot): boolean => d.device.kind === 'cable-manager' && /brush/i.test(`${d.template.model} ${d.device.name}`);
/** Where cables pass through the roof: beside the gear and behind the front rails, measured from the edge of the gear and from the front. */
export const ENTRY = { from: -15, to: 21, z0: -300, z1: -62 };
/** How deep the beam over the back of a cabinet is. Cables pass just in front of it. */
export const BEAM_BACK = 14;
/** Room for plugs behind equipment that has sockets on its back. */
const BEHIND = 64;
/** How far small gear stands in from the left rail when its offset is 0. */
export const SHELF_INSET = 10;

export type RackSpot = {
  rack: Rack;
  x: number;
  /** Half the width of the gear, across the ears. */
  half: number;
  /** Half the width of the whole frame. */
  outer: number;
  /** Underside of the frame, underside of unit 1, and top of the frame. */
  bottom: number; base: number; top: number;
  /** The plane the ears bolt to, and the back of the frame. */
  z: number; back: number;
  box: Box;
};

export type DeviceSpot = {
  device: Device; template: Template; plate: Faceplate; rack: RackSpot;
  /** 1 when its front looks into the room, -1 when it is bolted to the back rails. */
  face: 1 | -1;
  /** Middle of the bottom edge of its front, on the mounting plane. */
  at: V3;
  width: number; height: number; depth: number;
  /** How far its face stands out from the mounting plane. */
  proud: number;
  box: Box;
};

export type PortSpot = {
  key: string; deviceId: string; portId: string; side: Side; jack: PortBox;
  /** Middle of the jack, on the face it is cut into. */
  at: V3;
  /** 1 when it looks into the room, -1 when it looks at the wall. */
  out: 1 | -1;
};

export type Board = { rackId: string; y: number; from: number; to: number; box: Box };
/** How thick a shelf on the wall is, and how thin where there is gear right under it. The trays in a rack are sheet steel. */
const PLANK = { most: 18, least: 2 };

export type Layout = {
  racks: RackSpot[];
  rack: Map<string, RackSpot>;
  devices: Map<string, DeviceSpot>;
  /** By endKey(). */
  ports: Map<string, PortSpot>;
  /** Shelves that gear stands on, where the record has no shelf for it. */
  boards: Board[];
  box: Box;
};

export const unitY = (r: RackSpot, u: number): number => r.base + (u - 1) * RACK_UNIT;
/** Middle of small gear, from the middle of the rack. */
export const shelfX = (half: number, width: number, offset: number): number => SHELF_INSET - half + offset + width / 2;
export const shelfOffset = (half: number, width: number, x: number): number => x + half - width / 2 - SHELF_INSET;

/** A point given from a device's own front (x right, y up, z out) as a place in the room. */
const onDevice = (d: DeviceSpot, p: V3): V3 => [d.at[0] + d.face * p[0], d.at[1] + p[1], d.at[2] + d.face * p[2]];

/** Down the middle of the rods of a cable tidy's rings, as seen from its own front: out, up, and back in again. */
export const ringsOn = (d: DeviceSpot): V3[][] => (d.device.kind !== 'cable-manager' || isBrush(d) ? [] : ringsOf(d.width).map((x) => {
  const [y0, y1, z0, z1] = [RINGS.y0 - RING_ROD, Math.min(RINGS.y1 + RING_ROD, d.height - 3), d.proud - 1, RINGS.z1 + RING_ROD];
  return [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]];
}));
/** The same rods where they are in the room. */
export const hoops = (d: DeviceSpot): V3[][] => ringsOn(d).map((ring) => ring.map((p) => onDevice(d, p)));

const isFlat = (t: Template): boolean => t.kind === 'patch-panel' || t.kind === 'blank' || t.kind === 'cable-manager' || t.kind === 'shelf';
/** How deep the punched-down back of a patch panel is. */
export const PANEL_BACK = 34;

function placeRacks(racks: Rack[]): RackSpot[] {
  const size = racks.map((r) => ({ f: FRAME[r.kind], half: RACK_WIDTH[r.inches] / 2, tall: r.units * RACK_UNIT }));
  const standing = racks.map((r, i) => (r.kind === 'floor' || r.kind === 'open' ? size[i].f.under + size[i].tall + size[i].f.over : 0));
  const level = Math.max(0, ...standing);
  const total = size.reduce((s, x) => s + 2 * (x.half + x.f.side), 0) + Math.max(0, racks.length - 1) * BETWEEN_RACKS;
  let left = -total / 2;
  return racks.map((rack, i) => {
    const { f, half, tall } = size[i];
    const outer = half + f.side;
    const x = left + outer;
    left += 2 * outer + BETWEEN_RACKS;
    const high = f.under + tall + f.over;
    // Cabinets on the wall line their tops up with the racks beside them, but never hang by the ankles.
    const bottom = standing[i] ? 0 : Math.max(Math.min(level || 1500, 1800), 640 + high) - high;
    const z = f.gap + rack.depth;
    const top = bottom + high;
    return { rack, x, half, outer, bottom, base: bottom + f.under, top, z, back: f.gap, box: box([x - outer, bottom, f.gap], [x + outer, top, z]) };
  });
}

/** Where a device stands in a rack. */
export function placeDevice(site: Site, rack: RackSpot, device: Device): DeviceSpot {
  const template = templateOf(site, device);
  const place = device.place.type === 'rack' ? device.place : { u: 1, offset: 0, side: 'front' as const };
  const bolted = template.form === 'rack';
  const onShelves = rack.rack.kind === 'shelf';
  const face = place.side === 'rear' && !onShelves ? -1 : 1;
  const across = bolted ? 0 : shelfX(rack.half, template.width, place.offset) * face;
  const setBack = onShelves ? 26 : bolted ? 0 : 9;
  // A two-post frame has no back rails, so gear facing the wall is bolted to the back of the same posts.
  const front = face === 1 ? rack.z - setBack : rack.rack.kind === 'open' ? rack.z - 76 : rack.back + 62 + setBack;
  const lift = bolted ? 0.4 : onShelves ? 0 : 3.2;
  const at: V3 = [rack.x + across, unitY(rack, place.u) + lift, front];
  // Gear that is deeper than its rack is drawn cut short rather than through the wall.
  const spare = (template.groups.some((g) => g.face === 'rear') ? BEHIND : 8) + (face === 1 ? 0 : 150);
  const longest = face === -1 && rack.rack.kind === 'open' ? 60 : Math.max(rack.rack.depth - setBack - spare, 60);
  const depth = Math.max(4, Math.min(template.depth, longest));
  const proud = bolted ? (isFlat(template) ? 2.5 : 5) : 0;
  const w = template.width / 2;
  const [z0, z1] = face === 1 ? [front - depth, front + proud] : [front - proud, front + depth];
  return {
    device, template, plate: faceplate(template), rack, face, at, width: template.width, height: template.height, depth, proud,
    box: box([at[0] - w, at[1], z0], [at[0] + w, at[1] + template.height, z1]),
  };
}

function placePorts(d: DeviceSpot, into: Map<string, PortSpot>): void {
  const { width, height, device, face } = d;
  const put = (jack: PortBox, side: Side, p: V3, out: 1 | -1): void => {
    const key = endKey(device.id, jack.id, side);
    into.set(key, { key, deviceId: device.id, portId: jack.id, side, jack, at: onDevice(d, p), out });
  };
  const away = face === 1 ? -1 : 1;
  for (const j of d.plate.front) {
    const x = j.x + j.w / 2 - width / 2;
    const y = height - j.y - j.h / 2;
    put(j, 'front', [x, y, d.proud], face);
    if (isPanel(device)) put(j, 'back', [x, y, -Math.min(PANEL_BACK, d.depth)], away);
  }
  // The back is laid out as seen from behind, so left and right swap.
  for (const j of d.plate.rear) put(j, 'front', [width / 2 - j.x - j.w / 2, height - j.y - j.h / 2, -d.depth], away);
}

/** Boards for a set of shelves, and trays for small gear that would otherwise float in a rack. */
function boardsFor(rack: RackSpot, devices: DeviceSpot[]): Board[] {
  const shelves = rack.rack.kind === 'shelf';
  const spans = devices.filter((d) => d.face === 1).map((d) => {
    const u = d.device.place.type === 'rack' ? d.device.place.u : 1;
    return { d, u, end: u + unitsHigh(d.template), left: d.box.min[0] - rack.x, right: d.box.max[0] - rack.x };
  });
  const held = new Set(spans.filter((s) => s.d.template.kind === 'shelf').map((s) => s.u));
  const levels = new Set(spans.filter((s) => (shelves ? s.d.template.kind !== 'shelf' : s.d.template.form !== 'rack' && !held.has(s.u))).map((s) => s.u));
  if (shelves) levels.add(1);
  const reach = shelves ? rack.outer : rack.half - 15.3;
  const out: Board[] = [];
  for (const u of [...levels].sort((a, b) => a - b)) {
    // A board can't run through something tall standing on the shelf below, so it stops either side of it.
    const inTheWay = spans.filter((s) => s.u < u && s.end > u).sort((a, b) => a.left - b.left);
    let from = -reach;
    const pieces: [number, number][] = [];
    for (const s of inTheWay) { if (s.left - 6 > from) pieces.push([from, s.left - 6]); from = Math.max(from, s.right + 6); }
    if (from < reach) pieces.push([from, reach]);
    const carries = (a: number, b: number): boolean => spans.some((s) => s.u === u && s.right > a && s.left < b);
    for (const [a, b] of pieces) if (!inTheWay.length || carries(a, b)) {
      const [y, from, to] = [unitY(rack, u), rack.x + a, rack.x + b];
      const under = Math.max(...spans.filter((s) => s.end <= u && s.right > a && s.left < b).map((s) => s.d.box.max[1]));
      // A shelf on the wall, or a tray bolted to the front rails.
      const solid = shelves ? box([from, y - clamp(y - under - 1, PLANK.least, PLANK.most), 1], [to, y, rack.z]) : box([from, y + 1, Math.max(rack.back + 70, rack.z - 330)], [to, y + 2.8, rack.z]);
      out.push({ rackId: rack.rack.id, y, from, to, box: solid });
    }
  }
  return out;
}

const remembered = new WeakMap<Site, Map<string, Layout>>();

/** Lays out the racks asked for (or all of them), left to right in the order the site gives them. */
export function layoutSite(site: Site, rackIds?: string[]): Layout {
  const wanted = rackIds ? [...new Set(rackIds)].sort().join(' ') : '*';
  let known = remembered.get(site);
  const hit = known?.get(wanted);
  if (hit) return hit;
  const l = lookup(site);
  const racks = site.racks.filter((r) => !rackIds || rackIds.includes(r.id)).map((r, i) => ({ r, i })).sort((a, b) => a.r.order - b.r.order || a.i - b.i).map((x) => x.r);
  const spots = placeRacks(racks);
  const out: Layout = { racks: spots, rack: new Map(spots.map((s) => [s.rack.id, s])), devices: new Map(), ports: new Map(), boards: [], box: emptyBox() };
  for (const spot of spots) {
    out.box = join(out.box, spot.box);
    const here = (l.inRack.get(spot.rack.id) ?? []).map((d) => placeDevice(site, spot, d));
    for (const d of here) { out.devices.set(d.device.id, d); placePorts(d, out.ports); }
    out.boards.push(...boardsFor(spot, here));
  }
  if (!spots.length) out.box = box([-600, 0, 0], [600, 1200, 600]);
  if (!known) { known = new Map(); remembered.set(site, known); }
  known.set(wanted, out);
  return out;
}

/** True when other gear sits right on top, so its face is all you can see of it from the front. */
export const isCovered = (l: Layout, d: DeviceSpot): boolean => d.template.form === 'rack'
  && [...l.devices.values()].some((o) => o.rack === d.rack && o.face === d.face && o.template.form === 'rack' && Math.abs(o.at[1] - d.box.max[1]) < 4);

/** Width of the mounting ear beyond the case, which is narrower than the face so it clears the rails. */
export const lugOf = (d: DeviceSpot): number => Math.max(d.plate.ear, 14.6);
/** How far narrow gear falls short of the rails on each side of a wide rack. */
export const shortOf = (d: DeviceSpot): number => (d.rack.rack.kind === 'shelf' ? 0 : Math.max(0, d.rack.half - d.width / 2));
/** How high the front edge of a shelf is. Whatever stands on it shows above that. */
export const LIP = 10.5;
/** A slice of a device, from and to so far in front of the plane it is bolted to. */
function slab(d: DeviceSpot, from: number, to: number, inset: number, y0 = d.box.min[1], y1 = d.box.max[1]): Box {
  const [a, b] = [d.at[2] + d.face * from, d.at[2] + d.face * to];
  return box([d.box.min[0] + inset, y0, Math.min(a, b)], [d.box.max[0] - inset, y1, Math.max(a, b)]);
}
const faceOf = (d: DeviceSpot): Box => slab(d, -1, d.proud, -shortOf(d));

/** The parts of a device no cable can pass through: its face, and the case behind it. Thin plates have open space at the back. */
export function solids(d: DeviceSpot): Box[] {
  if (d.template.form !== 'rack') return [d.box];
  const { min } = d.box;
  const [face, lug] = [faceOf(d), lugOf(d)];
  switch (d.device.kind) {
    case 'cable-manager': return isBrush(d) ? [slab(d, -1, d.proud, 0, min[1], min[1] + d.height / 2 - 9), slab(d, -1, d.proud, 0, min[1] + d.height / 2 + 9)] : [face];
    case 'blank': return [face];
    case 'shelf': {
      // Open above its lip, between the ears it is bolted on by.
      const ears = [face.min[0], d.box.max[0] - lug].map((x) => box([x, face.min[1], face.min[2]], [x + lug + shortOf(d), face.max[1], face.max[2]]));
      return [slab(d, -1, d.proud, lug, min[1], min[1] + LIP), slab(d, -d.depth, 0, lug, min[1], min[1] + 3), ...ears];
    }
    default: return [face, slab(d, -(d.device.kind === 'patch-panel' ? Math.min(PANEL_BACK, d.depth) : d.depth), 0, lug + 3)];
  }
}
/** The parts of a device nobody can see through. The bristles of a brush panel let cables past, but not looks. */
export const opaque = (d: DeviceSpot): Box[] => (isBrush(d) ? [faceOf(d)] : solids(d));

/** The steel a cable has to go round: the posts, mounting rails and top beams of a cabinet, or the posts of an open frame. */
export function posts(r: RackSpot): Box[] {
  const kind = r.rack.kind;
  if (kind === 'shelf') return [];
  const top = r.base + r.rack.units * RACK_UNIT;
  const bar = (side: number, a: number, b: number, z0: number, z1: number, y0 = r.base, y1 = top): Box => {
    const [p, q] = [r.x + side * a, r.x + side * b];
    return box([Math.min(p, q), y0, z0], [Math.max(p, q), y1, z1]);
  };
  const [rail, ear, out] = [r.half - 15.3, r.half + 20.7, r.outer - 36];
  if (kind === 'open') return [-1, 1].flatMap((k) => [bar(k, rail, ear, r.z - 2, r.z), bar(k, rail, ear, r.z - 76, r.z - 73), bar(k, ear - 4, ear, r.z - 76, r.z, 0, r.top)]);
  return [-1, 1].flatMap((k) => [
    bar(k, out, r.outer, r.z - 40, r.z), bar(k, out, r.outer, r.back, r.back + 40),
    bar(k, rail, ear, r.z - 2, r.z), bar(k, rail, ear, r.back + 62, r.back + 64),
    bar(k, 0, out, r.z - 40, r.z, top, r.top), bar(k, 0, out, r.back, r.back + BEAM_BACK, r.top - 18, r.top),
  ]);
}

/** The foot of a frame with its name on it, and its roof. Cables have slots to go through them, so `posts` leaves these out. */
export function ends(r: RackSpot): Box[] {
  const { min, max } = r.box;
  switch (r.rack.kind) {
    case 'shelf': return [];
    // Two posts stand on the floor by themselves, with a plate over them and a bar along the back of that.
    case 'open': return [box([min[0], min[1], r.z - 76], [max[0], r.base, max[2]]), box([min[0], r.top - 5, r.z - 76], max), box([min[0], r.top - 36, r.z - 76], [max[0], r.top, r.z - 71])];
    default: return [box(min, [max[0], r.base, max[2]]), box([min[0], r.top - 9, min[2]], max)];
  }
}
/** Everything nobody can see through in and around a rack, apart from this device and the cables. */
export const solidAround = (l: Layout, r: RackSpot, but: DeviceSpot | null = null): Box[] => [
  ...posts(r), ...ends(r), ...l.boards.filter((b) => b.rackId === r.rack.id).map((b) => b.box),
  ...[...l.devices.values()].filter((d) => d.rack === r && d !== but).flatMap(opaque),
];

/** The opening of one rack unit, for showing and picking empty ones. */
export function unitBox(r: RackSpot, u: number): Box {
  const y = unitY(r, u);
  return box([r.x - r.half, y, r.z - 40], [r.x + r.half, y + RACK_UNIT, r.z]);
}

export const emptyUnits = (site: Site, rackId: string): number[] =>
  freeSpace(site, rackId).flatMap(({ from, to }) => Array.from({ length: to - from + 1 }, (_, i) => from + i));
