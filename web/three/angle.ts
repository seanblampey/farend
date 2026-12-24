// Works out where to stand to look at one jack. There is a usual angle, but from there somebody else's lead, a label or deeper
// gear often hangs right in front, so a few other angles are tried and the one that shows the most of the jack wins.
import { FLAG, type Flag } from './flags.ts';
import { LOOKS, axes, usualAngle, type Angle } from './frame.ts';
import { RING_ROD, ends, hoops, opaque, posts, type Layout, type PortSpot } from './layout.ts';
import type { Route } from './route.ts';
import { add, box, distance, dot, mul, passes, type Box, type V3 } from './vec.ts';

/** Everything that can hang in front of a jack. */
export type Clutter = { layout: Layout; routes: Route[]; flags: Flag[] };

const DEG = Math.PI / 180;
const USUAL = { yaw: LOOKS.port.yaw / DEG, pitch: LOOKS.port.pitch / DEG };
const YAWS = [USUAL.yaw, -USUAL.yaw, 9, -9, 0, 26, -26, 35, -35];
const PITCHES = [USUAL.pitch, 6, 21, 0, -8, 30];
/** How much more of the jack has to show to be worth each degree away from the usual angle. The other side is nearly as good. */
const WORTH = { yaw: 0.003, pitch: 0.004, side: 0.03 };
/** How much it matters what hangs in front. Other cables' flags fold away while one is followed. */
const HIDES = { solid: 1, cable: 1, own: 0.5, flag: 1, otherFlag: 0.3 };
/** A cable's plug, which is part of what there is to see. */
const PLUG = 34;
/** Nothing further from the jack than this comes between it and the camera: across, up, and out into the room. */
const NEAR = [120, 110, 200];
/** How far out gear and posts can still be in the way. */
const FAR = 700;

type Spot = { at: V3; counts: number };
/** The parts worth seeing: the jack with its plug in, and the number and light beside it. */
function worthSeeing(p: PortSpot): Spot[] {
  const { w, h, labelAt } = p.jack;
  const spot = (x: number, y: number, z: number, counts: number): Spot => ({ at: add(p.at, [x, y, p.out * z]), counts });
  const across = [-0.36, -0.12, 0.12, 0.36];
  const beside = (labelAt === 'above' ? 1 : -1) * (h / 2 + 2.6);
  return [...across.flatMap((x) => across.map((y) => spot(x * w, y * h, 8, 1))), ...[-0.36, 0, 0.36].map((x) => spot(x * w, beside, 0.4, 2))];
}

/** A straight round piece of something. */
type Piece = { a: V3; b: V3; half: number; hides: number };
type Around = { pieces: Piece[]; flags: (Flag & { hides: number })[]; boxes: Box[] };

function piecesOf(line: V3[], thick: number, hides: (along: number) => number, room: Box): Piece[] {
  const out: Piece[] = [];
  let along = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const far = [0, 1, 2].some((k) => Math.max(a[k], b[k]) < room.min[k] || Math.min(a[k], b[k]) > room.max[k]);
    const much = far ? 0 : hides(along);
    if (much) out.push({ a, b, half: thick / 2, hides: much });
    along += distance(a, b);
  }
  return out;
}

/** What there is near this jack that could come between it and the camera. */
function around(p: PortSpot, { layout, routes, flags }: Clutter): Around {
  const [x, y, z] = NEAR;
  const room = box([p.at[0] - x, p.at[1] - y, p.at[2] - (p.out > 0 ? 0 : z)], [p.at[0] + x, p.at[1] + y, p.at[2] + (p.out > 0 ? z : 0)]);
  const near: Around = { pieces: [], flags: [], boxes: [] };
  const own = new Set<string>();
  for (const r of routes) {
    const [a, b] = r.ends.map((e) => e?.port === p);
    if (a || b) own.add(r.cable.id);
    near.pieces.push(...piecesOf(r.line, r.thick, (along) => (!a && !b ? HIDES.cable : (a && along < PLUG) || (b && along > r.length - PLUG) ? 0 : HIDES.own), room));
  }
  for (const f of flags) if (f.out === p.out && Math.abs(f.at[0] - p.at[0]) < x && Math.abs(f.at[1] - p.at[1]) < y) near.flags.push({ ...f, hides: own.has(f.cableId) ? HIDES.flag : HIDES.otherFlag });
  const rack = layout.devices.get(p.deviceId)?.rack;
  if (!rack) return near;
  near.boxes.push(...posts(rack), ...ends(rack), ...layout.boards.filter((b) => b.rackId === rack.rack.id).map((b) => b.box));
  for (const d of layout.devices.values()) {
    if (d.rack !== rack || d.box.max[1] < p.at[1] - 450 || d.box.min[1] > p.at[1] + 450) continue;
    near.boxes.push(...opaque(d));
    for (const ring of hoops(d)) near.pieces.push(...piecesOf(ring, 2 * RING_ROD, () => HIDES.solid, room));
  }
  return near;
}

/** The share of the jack that something hides when it is looked at from this angle, 0 to 1. */
function hiddenFrom(spots: Spot[], near: Around, { yaw, pitch }: Angle): number {
  const { right, up, back } = axes(yaw, pitch);
  // Flattened the way the camera sees them: across, up, and how near.
  const flat = (q: V3): V3 => [dot(q, right), dot(q, up), dot(q, back)];
  const seen = spots.map((s) => ({ ...s, flat: flat(s.at), hidden: 0 }));
  const [x0, x1] = [Math.min(...seen.map((s) => s.flat[0])), Math.max(...seen.map((s) => s.flat[0]))];
  const [y0, y1] = [Math.min(...seen.map((s) => s.flat[1])), Math.max(...seen.map((s) => s.flat[1]))];
  for (const { a, b, half, hides } of near.pieces) {
    const [p, q] = [flat(a), flat(b)];
    if (Math.max(p[0], q[0]) < x0 - half || Math.min(p[0], q[0]) > x1 + half || Math.max(p[1], q[1]) < y0 - half || Math.min(p[1], q[1]) > y1 + half) continue;
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    for (const s of seen) {
      const t = Math.min(1, Math.max(0, ((s.flat[0] - p[0]) * dx + (s.flat[1] - p[1]) * dy) / (dx * dx + dy * dy || 1)));
      if (s.hidden < hides && Math.hypot(p[0] + dx * t - s.flat[0], p[1] + dy * t - s.flat[1]) < half && p[2] + (q[2] - p[2]) * t > s.flat[2]) s.hidden = hides;
    }
  }
  for (const s of seen) {
    for (const f of near.flags) {
      const t = (f.at[2] - s.at[2]) / back[2];
      const [x, y] = [s.at[0] + back[0] * t - f.at[0], s.at[1] + back[1] * t - f.at[1]];
      if (t > 0 && Math.abs(x) < f.wide / 2 && Math.abs(y) < FLAG.tall / 2) s.hidden = Math.max(s.hidden, f.hides);
    }
    const eye = add(s.at, mul(back, FAR));
    if (s.hidden < HIDES.solid && near.boxes.some((b) => passes(b, s.at, eye))) s.hidden = HIDES.solid;
  }
  return seen.reduce((sum, s) => sum + s.counts * s.hidden, 0) / seen.reduce((sum, s) => sum + s.counts, 0);
}

const angleFrom = (p: PortSpot, yaw: number, pitch: number): Angle => ({ yaw: (p.out > 0 ? 0 : Math.PI) + yaw * DEG, pitch: pitch * DEG });

/** The angle that shows a jack best. */
function bestAngle(p: PortSpot, clutter: Clutter): Angle {
  const [spots, near] = [worthSeeing(p), around(p, clutter)];
  let best = usualAngle(p);
  let least = Infinity;
  for (const pitch of PITCHES) for (const yaw of YAWS) {
    const odd = Math.abs(Math.abs(yaw) - USUAL.yaw) * WORTH.yaw + Math.abs(pitch - USUAL.pitch) * WORTH.pitch + (yaw < 0 ? WORTH.side : 0);
    if (odd >= least) continue;
    const angle = angleFrom(p, yaw, pitch);
    const cost = hiddenFrom(spots, near, angle) + odd;
    if (cost < least) { least = cost; best = angle; }
  }
  return best;
}

/** Gives the best angle for any jack. Each is worked out the first time somebody looks at it. */
export function angles(clutter: Clutter): (p: PortSpot) => Angle {
  const known = new Map<PortSpot, Angle>();
  return (p) => {
    const angle = known.get(p) ?? bestAngle(p, clutter);
    known.set(p, angle);
    return angle;
  };
}
