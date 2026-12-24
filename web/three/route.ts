// Works out how every cable runs, the way a careful person would lay them: out of the jack, into the tidy or down to the next
// unit, along the side of the rack in a bundle, and away through the roof. The same site always gives the same picture.
import { drawnAs, type KnownKind } from '../../shared/joins.ts';
import { endKey } from '../../shared/lookup.ts';
import type { Cable, Site } from '../../shared/schema.ts';
import { pushApart } from './apart.ts';
import { CLOSE, length, liven, loop, rounder, soften, thin, tightest, walk } from './curve.ts';
import { REACH, plugFor, type PlugKind } from './geo/plugs.ts';
import { RING_ROD, hoops, posts, ringsOf, solids, type Layout, type PortSpot } from './layout.ts';
import { thickOf } from './palette.ts';
import { tidyUp, type Axis, type Stop, type Track } from './streets.ts';
import { clamp, distance, emptyBox, grow, join, mix3, passes, seeded, type V3 } from './vec.ts';
import { Ways, type Run } from './ways.ts';

export type RouteEnd = { port: PortSpot; plug: PlugKind };
export type Route = {
  cable: Cable;
  thick: number;
  /** Down the middle of the cable, from end a to end b. */
  line: V3[];
  length: number;
  /** What each end is plugged into. null when that end leaves the picture and fades out. */
  ends: [RouteEnd | null, RouteEnd | null];
  /** The shared runs it follows, in order. */
  by: string[];
};
/** A strap round a bundle: across x and z for cables going up, x and y for cables going in and out. */
export type Strap = { at: V3; axis: Axis; half: [number, number]; ids: string[] };
export type Routes = { list: Route[]; byId: Map<string, Route>; straps: Strap[] };

/** A straight part of one cable's way: either its own, or a place in a shared bundle. */
type Leg = { axis: Axis; at: V3; use: Use | null; hang: number };
type Use = {
  track: Track; leg: Leg; thick: number; id: string;
  /** What comes before and after: another leg, or the end of the cable. */
  beside: [Leg | V3, Leg | V3];
  from: number; to: number; slot: number;
  /** The plugs it meets reach this far into the room. */
  clear: number;
};
type Plan = { cable: Cable; /** What it is drawn as. */ kind: KnownKind; thick: number; ends: [RouteEnd | null, RouteEnd | null]; start: V3; end: V3; legs: Leg[]; flip: boolean; near: boolean };

/** How long a cable takes to fade away where it leaves the picture. */
export const FADE = 150;
/** How springy each kind is: roughly the radius it bends to, given room. */
const BEND = { fibre: 24, lead: 26, thick: 32 };
/** How far in front of the rack a lead turns up or down towards a tidy, and how much further for each row of plugs in the way. */
const LEAD_IN = { from: 47, row: 8 };
/** How far a cable goes straight on before it turns, so the plug is not strained. */
const ease = (thick: number): number => 11 + thick * 1.8;
const BRIEF = 80;
/** Leads that move across less than this pass straight in front of the bundle in a tidy instead of diving into it. */
const STRAIGHT = 95;

const own = (axis: Axis, at: V3): Leg => ({ axis, at, use: null, hang: 0 });

class Planner {
  readonly uses = new Map<Track, Use[]>();
  private ways: Ways;
  private layout: Layout;
  constructor(ways: Ways, layout: Layout) { this.ways = ways; this.layout = layout; }

  /** The tail of the plug in this jack. */
  private tail(e: RouteEnd): V3 { const { at, out } = e.port; return [at[0], at[1], at[2] + out * REACH[e.plug]]; }

  /** How many rows of jacks a cable has to pass in front of on its way up or down. */
  private rowsInTheWay(p: PortSpot, up: boolean): number {
    const d = this.layout.devices.get(p.deviceId);
    if (!d) return 0;
    const rows = new Set<number>();
    for (const j of p.out === d.face ? d.plate.front : d.plate.rear) {
      const y = d.at[1] + d.height - j.y - j.h / 2;
      if (up ? y > p.at[1] + 4 : y < p.at[1] - 4) rows.add(Math.round(y));
    }
    return rows.size;
  }

  /** From the plug to a run that passes it: straight out, then up or down in front of whatever is in the way. */
  private leadIn(e: RouteEnd, run: Run, tail: V3, thick: number): Leg[] {
    const stub = own(2, tail);
    if (!run.tidy) return [stub];
    const up = run.track.at[1] > tail[1];
    const rows = this.rowsInTheWay(e.port, up);
    const d = this.layout.devices.get(e.port.deviceId);
    const z = Math.max((d?.rack.z ?? 0) + LEAD_IN.from, tail[2] + ease(thick) - 4) + rows * LEAD_IN.row;
    // Rows of jacks above each other comb past one another, and nothing threads through a ring.
    let x = tail[0] + (d && d.plate.front.some((j) => j.flip) ? (rows ? 3.3 : -3.3) : 0);
    for (const ring of ringsOf(d?.rack.half ? d.rack.half * 2 : 482.6)) { const off = x - (run.track.at[0] + ring); if (Math.abs(off) < 6.8) x += (off < 0 ? -1 : 1) * (6.8 - Math.abs(off)); }
    return [stub, own(1, [x, 0, z])];
  }

  private stops(e: RouteEnd, thick: number): (Stop & { legs: Leg[] })[] {
    const tail = this.tail(e);
    return this.ways.runsPast(e.port).flatMap((run) => {
      const first = run.cost + 1.1 * Math.abs(run.track.at[1] - tail[1]);
      const legs = this.leadIn(e, run, tail, thick);
      const along = run.ends.map((end) => ({ node: end.node, cost: first + run.weight * Math.abs(end.x - tail[0]), by: [run.track], legs }));
      const t = run.through;
      if (!t) return along;
      // Straight in through the empty unit beside it.
      const middle = run.track.at[0];
      const x = clamp(tail[0], middle - t.reach + 24, middle + t.reach - 24);
      const straight = [own(2, tail), own(1, [x, 0, Math.max(run.track.at[2], tail[2] + ease(thick))]), own(2, [x, t.y + (seeded(e.port.key)() - 0.5) * 8, 0])];
      return [...along, ...t.ends.map((end) => ({ node: end.node, cost: first + 60 + Math.abs(end.x - x), by: [t.row], legs: straight }))];
    });
  }

  plan(cable: Cable, kind: KnownKind, ends: [RouteEnd | null, RouteEnd | null]): Plan | null {
    const flip = !ends[0];
    const [from, to] = flip ? [ends[1], ends[0]] : ends;
    if (!from) return null;
    const thick = thickOf(kind, ends.map((e) => e?.port.jack.kind));
    const start = this.tail(from);
    const a = this.stops(from, thick);
    let best: { cost: number; by: Track[]; head: Leg[]; tail: Leg[] } | null = null;
    let near = false;
    let short: Leg | null = null;
    if (to) {
      const b = this.stops(to, thick);
      const end = this.tail(to);
      for (const x of this.ways.runsPast(from.port)) for (const y of this.ways.runsPast(to.port)) {
        // Both jacks sit beside the same run, so it goes straight across.
        if (x.track !== y.track) continue;
        const cost = x.weight * Math.abs(start[0] - end[0]) + 1.1 * (Math.abs(start[1] - x.track.at[1]) + Math.abs(end[1] - x.track.at[1]));
        if (best && cost >= best.cost) continue;
        const [head, tail] = [this.leadIn(from, x, start, thick), this.leadIn(to, y, end, thick)];
        best = { cost, by: [x.track], head, tail };
        near = true;
        const [p, q] = [head[head.length - 1].at, tail[tail.length - 1].at];
        short = x.tidy && Math.abs(p[0] - q[0]) < STRAIGHT ? own(0, [0, x.track.at[1] + 11, Math.max(p[2], q[2])]) : null;
      }
      const way = this.ways.between(a, b);
      if (way && (!best || way.cost < best.cost)) {
        best = { cost: way.cost, by: way.by, head: a.find((s) => s.by[0] === way.by[0])?.legs ?? [], tail: b.find((s) => s.by[0] === way.by[way.by.length - 1])?.legs ?? [] };
        near = false; short = null;
      }
    } else {
      const down = kind === 'power';
      const way = this.ways.between(a, [{ node: down ? this.ways.ground : this.ways.away, cost: 0, by: [] }]);
      if (way) best = { cost: way.cost, by: way.by, head: a.find((s) => s.by[0] === way.by[0])?.legs ?? [], tail: [] };
    }
    if (!best) return null;
    const legs = [...best.head, ...(short ? [short] : tidyUp(best.by).map((track): Leg => {
      const leg: Leg = { axis: track.axis, at: track.at, use: null, hang: 0 };
      leg.use = { track, leg, thick, id: cable.id, beside: [start, start], from: 0, to: 0, slot: 0, clear: -Infinity };
      return leg;
    })), ...[...best.tail].reverse()];
    let end: V3;
    if (to) end = this.tail(to);
    else {
      // It fades out along the last run, wherever its place in that bundle turns out to be.
      const last = best.by[best.by.length - 1];
      end = [...last.at];
      end[last.axis] = ((kind === 'power' ? last.leave?.down : last.leave?.up) ?? 0) + (seeded(cable.id)() - 0.5) * 40;
    }
    const plan = { cable, kind, thick, ends, start, end, legs, flip, near };
    // The runs along the front of the gear stay clear of the plugs they lead to.
    const front = (e: RouteEnd | null, leg: Leg | undefined, at: V3): void => { if (e?.port.out === 1 && leg?.use && leg.axis === 0) leg.use.clear = Math.max(leg.use.clear, at[2] + ease(thick)); };
    front(from, legs[1], start);
    front(to, legs[legs.length - 2], end);
    legs.forEach((leg, i) => {
      if (!leg.use) return;
      leg.use.beside = [legs[i - 1] ?? start, legs[i + 1] ?? end];
      const list = this.uses.get(leg.use.track);
      if (list) list.push(leg.use); else this.uses.set(leg.use.track, [leg.use]);
    });
    return plan;
  }
}

const placeOf = (l: Leg | V3): V3 => (Array.isArray(l) ? l : l.at);
/** Gives every cable in a bundle its own place, so no two are ever in the same spot. */
function pack(track: Track, uses: Use[]): void {
  for (const u of uses) { const [p, q] = u.beside.map((l) => placeOf(l)[track.axis]); u.from = Math.min(p, q); u.to = Math.max(p, q); }
  const pitch = Math.max(...uses.map((u) => u.thick)) + 0.7;
  const order = [...uses].sort((a, b) => (track.first === 'long' ? 1 : -1) * ((b.to - b.from) - (a.to - a.from)) || (a.id < b.id ? -1 : 1));
  const taken: Use[][] = [];
  for (const u of order) {
    let n = 0;
    while (taken[n]?.some((t) => t.from < u.to + 10 && t.to > u.from - 10)) n++;
    (taken[n] ??= []).push(u);
    u.slot = n;
  }
  const { wide, deep } = track;
  const tall = deep.room ? 1 + Math.floor(deep.room / (pitch * 0.88)) : Infinity;
  const fits = Math.max(1, Math.floor(wide.room / pitch - 0.5), Math.ceil(taken.length / tall));
  // Strapped bundles are about as thick as they are wide.
  const most = track.strapped ? Math.min(fits, Math.ceil(Math.sqrt(taken.length * 1.2))) : fits;
  const layers = Math.ceil(taken.length / most);
  // Within a layer they keep the order they arrive in, so they don't cross on the way.
  const comes = (list: Use[]): number => {
    const from = list.flatMap((u) => u.beside.flatMap((l) => (!Array.isArray(l) && l.use && l.axis !== wide.axis ? [l.at[wide.axis]] : [])));
    return from.length ? (wide.dir * from.reduce((s, v) => s + v, 0)) / from.length : 0;
  };
  for (let row = 0; row < layers; row++) {
    const layer = taken.slice(row * most, (row + 1) * most);
    const sorted = layer.map((list) => ({ list, at: comes(list) })).sort((a, b) => a.at - b.at);
    const offset = wide.middle ? (sorted.length - 1) / 2 : 0;
    // Every other layer sits in the grooves of the one below.
    const groove = layers > 1 && sorted.length === most && most > 1 ? (row % 2) * 0.5 : 0;
    sorted.forEach(({ list }, col) => {
      for (const u of list) {
        const at: V3 = [...track.at];
        at[wide.axis] += wide.dir * pitch * (col - offset + groove);
        at[deep.axis] += deep.dir * pitch * row * (most > 1 ? 0.88 : 1);
        if (track.axis === 0) at[2] = Math.max(at[2], u.clear);
        u.leg.at = at;
        // Longer loose runs hang lower.
        u.leg.hang = Math.min(track.hang, 3 + (u.to - u.from) * 0.06);
      }
    });
  }
}

/** The corners a cable turns at, from its legs. `other` says which steps sideways to take on the run it would not have chosen. */
function cornersOf(p: Plan, other: (step: number) => boolean): V3[] {
  const { start, end, legs } = p;
  const out: V3[] = [start];
  legs.forEach((leg, i) => {
    const entry = out[out.length - 1];
    const next = legs[i + 1];
    const leaves: V3 = [...leg.at];
    leaves[leg.axis] = next ? next.at[leg.axis] : end[leg.axis];
    if (leg.hang) out.push([(entry[0] + leaves[0]) / 2, (entry[1] + leaves[1]) / 2 - leg.hang, (entry[2] + leaves[2]) / 2]);
    if (!next) { if (distance(leaves, end) > 0.5) out.push(leaves); return; }
    const turns: V3 = [...next.at];
    turns[next.axis] = leg.at[next.axis];
    const step = distance(leaves, turns);
    if (step < 0.5) { out.push(leaves); return; }
    // Drift across to the next run while travelling, rather than stepping sideways, on whichever of the two has more room.
    const tight = (l: Leg): number => l.use?.track.tight ?? 0;
    const early = (tight(next) > tight(leg)) !== other(i);
    const [far, k, from] = early ? [entry, leg.axis, leaves] : [legs[i + 2]?.at ?? end, next.axis, turns];
    const room = far[k] - from[k];
    from[k] += Math.sign(room) * Math.min(step * (tight(early ? leg : next) < 0 ? 2.5 : 1.15), Math.abs(room) * 0.42);
    out.push(leaves, turns);
  });
  out.push(end);
  return out;
}

/** Whether a line passes through anything solid, the wall and the floor included. */
type Blocked = (line: V3[], thick: number) => boolean;
function blockers(layout: Layout): Blocked {
  const things = [...[...layout.devices.values()].flatMap(solids), ...layout.racks.flatMap(posts), ...layout.boards.map((b) => b.box)];
  return (line, thick) => {
    const g = thick * 0.4;
    if (line.some((p) => p[1] < g + 1 || p[2] < g + 1)) return true;
    const reach = line.reduce((b, p) => join(b, { min: p, max: p }), emptyBox());
    const near = things.filter((t) => [0, 1, 2].every((k) => t.min[k] - g < reach.max[k] && t.max[k] + g > reach.min[k])).map((t) => grow(t, [g, g, g]));
    // Rails are thinner than the space between two points, so it looks along the pieces in between.
    return line.some((p, i) => i > 0 && near.some((t) => passes(t, line[i - 1], p)));
  };
}

/** The first of these shapes that has no kink in it and touches nothing, or the best of them. */
function choose(shapes: Iterable<V3[]>, thick: number, blocked: Blocked): V3[] {
  let best: V3[] = [];
  let most = -Infinity;
  for (const line of shapes) {
    const good = Math.min(tightest(line), 10) - (blocked(line, thick) ? 100 : 0);
    if (good > most) { best = line; most = good; }
    if (good === 10) break;
  }
  return best;
}
/** Sets of corners to take a cable round, the tidiest first. */
function* turnings(p: Plan): Generator<V3[]> {
  yield cornersOf(p, () => false);
  yield cornersOf(p, () => true);
  // One awkward step should not change how all the others are taken, so they are tried one at a time as well.
  for (let n = 0; n + 1 < p.legs.length; n++) yield cornersOf(p, (i) => i === n);
  // A run it would only be on for a moment can be left out: the cable covers that much while it moves across between the other two.
  for (const [i, leg] of p.legs.entries()) {
    const [from, to] = [p.legs[i - 1], p.legs[i + 1]];
    if (!from || !to || from.axis === to.axis || Math.abs(from.at[leg.axis] - to.at[leg.axis]) > BRIEF) continue;
    const legs = p.legs.filter((l) => l !== leg);
    yield cornersOf({ ...p, legs }, () => false);
    yield cornersOf({ ...p, legs }, () => true);
  }
}
/** Lines a cable could take: bends spread out more where corners are close together, and less where it is tight. */
function* shapes(p: Plan): Generator<V3[]> {
  const { cable, kind, thick, start, end } = p;
  const loose = p.near ? 2.2 : 1.1;
  if (p.near && distance(start, end) < CLOSE) for (const aside of [false, true]) yield liven(loop(start, end, p.ends[0]?.port.out ?? 1, aside), cable.id, loose);
  const bend = kind.startsWith('fiber') ? BEND.fibre : thick > 6.5 || kind === 'dac' ? BEND.thick : BEND.lead;
  for (const corners of turnings(p)) for (const k of [1, 1.25, 1.55, 1.9, 2.4, 0.75, 0.55]) yield liven(soften(corners, bend * k), cable.id, loose);
}

/** Lying over another cable is no reason to kink, or to end up inside something solid: it gives way only as far as it can. */
function settle(alone: V3[], apart: V3[], thick: number, blocked: Blocked): V3[] {
  const enough = Math.min(thick, tightest(alone) * 0.8);
  for (const k of [1, 0.6, 0.3, 0]) {
    const line = rounder(k === 1 ? apart : alone.map((p, i) => mix3(p, apart[i], k)));
    if (!blocked(line, thick) && (!k || tightest(line) >= enough)) return line;
  }
  return alone;
}

export function routeAll(site: Site, layout: Layout): Routes {
  const planner = new Planner(new Ways(site, layout), layout);
  const endOf = (kind: KnownKind, e: Cable['a']): RouteEnd | null => {
    if (e.type !== 'port') return null;
    const port = layout.ports.get(endKey(e.deviceId, e.portId, e.side));
    return port ? { port, plug: plugFor(port.jack.kind, kind, e.side === 'back') } : null;
  };
  const planOf = (c: Cable): Plan | null => { const kind = drawnAs(site, c); return planner.plan(c, kind, [endOf(kind, c.a), endOf(kind, c.b)]); };
  const plans = [...site.cables].sort((a, b) => (a.id < b.id ? -1 : 1)).map(planOf).filter((p) => p !== null);
  // Rows across the rack first, then the bundles they run into, which follow the order of the rows.
  for (const axis of [0, 1, 2]) for (const [track, uses] of planner.uses) if (track.axis === axis) pack(track, uses);
  for (const { ends, legs, end } of plans) {
    const last = legs[legs.length - 1];
    if (ends.includes(null)) for (const k of [0, 1, 2]) if (k !== last.axis) end[k] = last.at[k];
  }
  const blocked = blockers(layout);
  const loose = plans.map((p) => ({ line: choose(shapes(p), p.thick, blocked), half: p.thick / 2 }));
  // Cables lie over the rods of a tidy's rings the way they lie over each other.
  const rods = [...layout.devices.values()].flatMap(hoops).map((h) => ({ line: walk(h, 4), half: RING_ROD, still: true }));
  const apart = pushApart([...loose, ...rods]);
  const list = plans.map((p, i): Route => {
    const { cable, thick } = p;
    const line = thin(settle(loose[i].line, apart[i], thick, blocked), 0.04, 90, 0.05);
    if (p.flip) line.reverse();
    return { cable, thick, line, length: length(line), ends: p.ends, by: p.legs.flatMap((l) => (l.use ? [l.use.track.key] : [])) };
  });
  return { list, byId: new Map(list.map((r) => [r.cable.id, r])), straps: strapsFor(planner.uses, new Map(list.map((r) => [r.cable.id, r]))) };
}

/** Where a line crosses a height (or depth), going along `axis`. */
function crossing(line: V3[], axis: Axis, level: number, near: V3): V3 | null {
  let best: V3 | null = null;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    if ((a[axis] - level) * (b[axis] - level) > 0 || a[axis] === b[axis]) continue;
    const t = (level - a[axis]) / (b[axis] - a[axis]);
    const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    if (!best || distance(p, near) < distance(best, near)) best = p;
  }
  return best;
}

type Passing = { id: string; p: V3; half: number };
/** Sorts cables into the bundles they really make at one spot: each touches, or nearly touches, the next. */
function huddles(cables: Passing[]): Passing[][] {
  const rest = [...cables];
  const out: Passing[][] = [];
  for (let first = rest.shift(); first; first = rest.shift()) {
    const group = [first];
    for (let i = 0; i < group.length; i++) for (let k = rest.length - 1; k >= 0; k--) if (distance(group[i].p, rest[k].p) < group[i].half + rest[k].half + 5) group.push(...rest.splice(k, 1));
    out.push(group);
  }
  return out;
}

const STRAP_EVERY = 165;
/** Where along a run a cable fades out, if it does. */
const gone = (u: Use): number => { const next = u.beside[1]; return Array.isArray(next) ? next[u.track.axis] : Infinity; };
/** Straps round the bundles that run beside the gear, wherever two or more cables run together. */
function strapsFor(uses: Map<Track, Use[]>, routes: Map<string, Route>): Strap[] {
  const out: Strap[] = [];
  for (const [track, list] of uses) {
    if (!track.strapped || list.length < 2) continue;
    const [low, high] = [Math.min(...list.map((u) => u.from)), Math.max(...list.map((u) => u.to))];
    const [i, k] = ([0, 1, 2] as Axis[]).filter((n) => n !== track.axis);
    for (let level = Math.ceil((low + 40) / STRAP_EVERY) * STRAP_EVERY; level < high - 40; level += STRAP_EVERY) {
      const here = list.filter((u) => u.from < level - 34 && u.to > level + 34 && Math.abs(gone(u) - level) > FADE * 0.7);
      const passing = here.flatMap((u): Passing[] => {
        const r = routes.get(u.id);
        const near: V3 = [...u.leg.at];
        near[track.axis] = level;
        const p = r && crossing(r.line, track.axis, level, near);
        return p ? [{ id: u.id, p, half: r.thick / 2 }] : [];
      });
      for (const group of huddles(passing)) {
        if (group.length < 2) continue;
        const box = [i, k].map((n) => [Math.min(...group.map((q) => q.p[n] - q.half)), Math.max(...group.map((q) => q.p[n] + q.half))]);
        const at: V3 = [0, 0, 0];
        at[track.axis] = level; at[i] = (box[0][0] + box[0][1]) / 2; at[k] = (box[1][0] + box[1][1]) / 2;
        out.push({ at, axis: track.axis, half: [(box[0][1] - box[0][0]) / 2, (box[1][1] - box[1][0]) / 2], ids: group.map((q) => q.id) });
      }
    }
  }
  return out;
}
