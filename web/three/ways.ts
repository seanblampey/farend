// Every place a cable can run round the racks on show: through the tidies, down beside the posts, in through an empty unit,
// up behind the rails and out of the roof. They join up like streets, so any two jacks can be given the shortest sensible way.
import { freeSpace, unitsHigh } from '../../shared/lookup.ts';
import type { Site } from '../../shared/schema.ts';
import { ENTRY, RINGS, isBrush, unitY, type DeviceSpot, type Layout, type PortSpot, type RackSpot } from './layout.ts';
import { Streets, type Track } from './streets.ts';
import type { V3 } from './vec.ts';

/** A track that passes a jack. */
export type Run = {
  track: Track;
  cost: number;
  weight: number;
  /** The junctions at its ends, and where they are across the room. */
  ends: { node: number; x: number }[];
  /** Runs inside the rings of a cable tidy, which the cable has to be led into from the front. */
  tidy: boolean;
  /** Set for an empty unit: the cable can turn straight in through it at its own jack. */
  through: { row: Track; ends: { node: number; x: number }[]; y: number; reach: number } | null;
};
/** Where cables from one side of a rack join the way over the tops, and where they come down from it. */
type Top = { up: number; down: number; x: number };

const LANE = 40.7;
const CHANNEL = 7;

/** A junction beside the gear: how high, how far forward, and the way straight through (front to back, then across) at an empty unit. */
type Post = { node: number; y: number; z: number; through: [Track, Track] | null };
type Plane = { x: number; side: 1 | -1; stops: Post[]; tracks: Track[] };

/** Tracks this close together are the same bundle. */
const SAME = 30;
/** Gives places that are nearly as deep as each other exactly the same depth, so everything there shares one bundle. */
function lineUp(posts: Post[]): Post[] {
  let level = -Infinity;
  const at = new Map<Post, number>();
  for (const p of [...posts].sort((a, b) => a.z - b.z)) { if (p.z - level > SAME) level = p.z; at.set(p, level); }
  for (const [p, z] of at) p.z = z;
  return posts;
}
/** The rails at the back of a cabinet, measured from its back: nothing passes beside the gear here, only between the rails or behind them. */
const REAR_RAIL = { behind: 44, from: 36, to: 100 };
/** Extra room when something is bolted to them. */
const REAR_FACE = 9;
/** How far above the rack a cable is drawn before it fades away. */
const OVERHEAD = 215;
/** How high the rack itself goes. The units above the top shelf are only room to grow. */
const crest = (l: Layout, r: RackSpot): number => (r.rack.kind !== 'shelf' ? r.top
  : 30 + Math.max(...l.boards.filter((b) => b.rackId === r.rack.id).map((b) => b.y), ...[...l.devices.values()].filter((d) => d.rack === r).map((d) => d.box.max[1])));

export class Ways extends Streets {
  private tracks = new Map<string, Track>();
  /** Runs by the device and the side of it they pass. */
  private runs = new Map<string, Run[]>();
  /** Where every cable leaving the picture ends: overhead, or at the floor for power. */
  readonly away = this.node();
  readonly ground = this.node();
  /** How high cables lie when they cross from one rack to the next, and how far forward. */
  private bridge: { y: number; z: number };

  constructor(site: Site, layout: Layout) {
    super();
    this.bridge = {
      y: Math.max(0, ...layout.racks.map((r) => crest(layout, r))) + 16,
      z: Math.min(...layout.racks.map((r) => Math.max(r.back + 40, r.z - 70))),
    };
    const tops: Top[] = [];
    for (const r of layout.racks) {
      const here = [...layout.devices.values()].filter((d) => d.rack === r);
      tops.push(...(r.rack.kind === 'floor' || r.rack.kind === 'wall' ? this.cabinet(site, r, here) : this.openSided(site, r, here, crest(layout, r))));
    }
    // Cables cross from side to side, and from rack to rack, over the tops.
    for (const a of tops) for (const b of tops) if (a !== b) this.oneWay(a.up, b.down, Math.abs(a.x - b.x) + 120, [this.over()]);
  }

  /** Joins a place to the way over the tops of the racks. Going up and coming down are kept apart, so nothing turns back at the top. */
  private climb(from: number, top: Top, cost: number, by: Track[]): void {
    this.oneWay(from, top.up, cost, by);
    this.oneWay(top.down, from, cost, [...by].reverse());
  }
  private track(key: string, make: () => Omit<Track, 'key'>): Track {
    let t = this.tracks.get(key);
    if (!t) { t = { key, ...make() }; this.tracks.set(key, t); }
    return t;
  }
  /** The bundle beside the gear that already runs here, or a new one. */
  private beside(p: Plane, id: string, axis: 1 | 2, level: number, shape: Partial<Track> = {}, same = SAME): Track {
    const k = axis === 1 ? 2 : 1;
    const have = p.tracks.find((t) => t.axis === axis && Math.abs(t.at[k] - level) < same);
    if (have) return have;
    const inwards = -p.side as 1 | -1;
    // Cables that come from furthest away go on the outside, so the ones that join later don't have to cross them.
    const t = this.track(`${id}/${axis === 1 ? 'up' : 'along'}/${p.side}/${Math.round(level)}`, () => (axis === 1
      ? { axis, at: [p.x + p.side * 11, 0, level], wide: { axis: 2, dir: -1, room: 58, middle: true }, deep: { axis: 0, dir: inwards }, first: 'long', strapped: true, hang: 0, ...shape }
      : { axis, at: [p.x, level, 0], wide: { axis: 0, dir: inwards, room: 31, middle: true }, deep: { axis: 1, dir: 1 }, first: 'long', strapped: true, hang: 15, ...shape }));
    p.tracks.push(t);
    return t;
  }
  private over(): Track {
    const { y, z } = this.bridge;
    return this.track('over', () => ({ axis: 0, at: [0, y, z], wide: { axis: 2, dir: -1, room: 36 }, deep: { axis: 1, dir: 1 }, first: 'long', hang: 0, tight: -1 }));
  }

  /* ---------------------------------------------------------------- what every rack has */

  /** Runs along the front of the gear: one per tidy, one along each seam between neighbours, one at each edge of a gap. */
  private fronts(site: Site, r: RackSpot, here: DeviceSpot[], ends: (y: number) => { node: number; x: number }[], inside: (y: number, key: string) => Run['through']): Run[] {
    const id = r.rack.id;
    const at = new Map<number, DeviceSpot>();
    const front = here.filter((d) => d.face === 1);
    const span = (d: DeviceSpot): [number, number] => { const u = d.device.place.type === 'rack' ? d.device.place.u : 1; return [u, u + unitsHigh(d.template) - 1]; };
    for (const d of front) { const [a, b] = span(d); for (let u = a; u <= b; u++) at.set(u, d); }
    const empty = freeSpace(site, id);
    const made = new Map<string, Run>();
    const run = (key: string, y: number, o: Partial<Run> & { z?: number }, shape: Partial<Track> = {}): Run => {
      const have = made.get(key);
      if (have) return have;
      const track = this.track(`${id}/${key}`, () => ({
        axis: 0, at: [r.x, y, r.z + (o.z ?? 55)], wide: { axis: 2, dir: 1, room: 0 }, deep: { axis: 2, dir: 1 }, first: 'short', hang: 24, ...shape,
      }));
      const full: Run = { track, cost: 0, weight: 1.15, ends: ends(y), tidy: false, through: null, ...o };
      made.set(key, full);
      return full;
    };
    const beside = (d: DeviceSpot, up: boolean): Run => {
      const [a, b] = span(d);
      const edge = up ? b + 1 : a;
      const u = up ? edge : edge - 1;
      const next = at.get(u);
      const y = unitY(r, edge);
      if (next && next.device.kind === 'cable-manager') {
        const low = next.at[1];
        if (isBrush(next)) return run(`brush/${next.device.id}`, low + next.height / 2, { weight: 1.1, through: inside(low + next.height / 2, `brush/${next.device.id}`) });
        // Short leads lie at the front of the rings and long ones behind them, so they rarely have to cross.
        return run(`tidy/${next.device.id}`, low + RINGS.y0 + 3.4, { weight: 0.75, tidy: true, z: RINGS.z1 - 14 }, { wide: { axis: 2, dir: -1, room: 50 }, deep: { axis: 1, dir: 1 }, first: 'short', hang: 0 });
      }
      const gap = empty.find((g) => g.from <= u && g.to >= u);
      if (gap) {
        const one = gap.from === gap.to;
        const level = y + (up ? 22 : -22);
        const key = one ? `gap/${u}` : `gap/${edge}`;
        return run(key, level, { weight: 1.1, through: inside(level, key) });
      }
      return run(`seam/${edge}`, up && edge > r.rack.units ? y + 9 : !up && edge === 1 ? y - 9 : y, {});
    };
    for (const d of front) this.runs.set(`${d.device.id}/1`, [beside(d, true), beside(d, false)]);
    return [...made.values()];
  }

  /** Runs behind the gear, for sockets on its back and the punched-down backs of patch panels. Small gear on the same shelf shares one. */
  private backs(r: RackSpot, here: DeviceSpot[], fit: (z: number, out: 1 | -1) => number, ends: (y: number, z: number) => { node: number; x: number }[]): void {
    const small = (d: DeviceSpot): boolean => d.template.form !== 'rack';
    const made = new Map<string, Run>();
    for (const d of here) for (const { out, panel } of this.facings(d)) {
      const own = `${d.device.id}/${out}`;
      const beside = small(d) ? here.filter((o) => small(o) && o.face === d.face && o.at[1] === d.at[1]) : [d];
      const key = `${beside[0].device.id}/${out}`;
      let run = made.get(key);
      if (!run) {
        // Behind small gear they lie on the shelf.
        const y = d.at[1] + (panel ? 17 : small(d) ? 8 : d.height / 2);
        // Plugs need room, and the cables have to clear whatever else reaches back that far at the same height.
        const tall = small(d) ? here.filter((o) => small(o) && o.face === d.face && o.box.min[1] < y + 40 && o.box.max[1] > y) : [];
        const clear = out === 1 ? Math.max(...beside.map((o) => o.box.max[2] + 62), ...tall.map((o) => o.box.max[2] + 18)) : Math.max(16, Math.min(...beside.map((o) => o.box.min[2] - 62), ...tall.map((o) => o.box.min[2] - 18)));
        const far = fit(panel ? d.box.min[2] + d.depth - 72 : clear, out);
        // They stack away from the gear, or upwards where the wall is close, as far as the shelf above.
        const tight = far < 60;
        const above = small(d) ? Math.min(...here.filter((o) => small(o) && o.at[1] > y).map((o) => o.at[1])) : Infinity;
        const room = Math.min(tight ? 42 : 23, above - 24 - y);
        const track = this.track(`${r.rack.id}/behind/${key}`, () => (panel
          ? { axis: 0, at: [r.x, y, far], wide: { axis: 2, dir: -1, room: 36 }, deep: { axis: 1, dir: 1, room: 22 }, first: 'short', hang: 0 }
          : { axis: 0, at: [r.x, y, far], wide: { axis: 1, dir: 1, room, middle: !small(d) }, deep: { axis: 2, dir: tight ? 1 : out }, first: tight ? 'long' : 'short', hang: small(d) ? 0 : 8 }));
        run = { track, cost: 0, weight: 1, ends: ends(y, far), tidy: false, through: null };
        made.set(key, run);
      }
      this.runs.set(own, [run]);
    }
  }

  private facings(d: DeviceSpot): { out: 1 | -1; panel: boolean }[] {
    const away = d.face === 1 ? -1 : 1;
    const list: { out: 1 | -1; panel: boolean }[] = [];
    if (d.face === -1) list.push({ out: -1, panel: false });
    if (d.device.kind === 'patch-panel') list.push({ out: away, panel: d.face === 1 });
    else if (d.plate.rear.length) list.push({ out: away, panel: false });
    return list;
  }

  /* ---------------------------------------------------------------- racks with posts at each corner */

  private cabinet(site: Site, r: RackSpot, here: DeviceSpot[]): Top[] {
    const id = r.rack.id;
    const standing = r.rack.kind === 'floor';
    const planes = ([-1, 1] as const).map((side) => ({ x: r.x + side * (r.half + CHANNEL), side, stops: [] as Post[], tracks: [] as Track[], lane: [] as { node: number; y: number }[], laneX: r.x + side * (r.half + LANE) }));
    const stop = (p: Plane, y: number, z: number, through: Post['through'] = null): { node: number; x: number } => {
      const node = this.node();
      p.stops.push({ node, y, z, through });
      return { node, x: p.x };
    };
    /** How far forward whatever is bolted to the back rails comes, at this height. */
    const backed = (y: number): number => Math.max(0, ...here.filter((d) => d.face === -1 && d.box.min[1] < y + 16 && d.box.max[1] > y - 16).map((d) => d.box.max[2]));
    const inside = (y: number, key: string): Run['through'] => {
      const z = r.z - 74;
      const reach = r.half - 44;
      if (backed(y) > z - 70) return null;
      const row = this.track(`${id}/in/${key}`, () => ({ axis: 0, at: [r.x, y - 3, z], wide: { axis: 2, dir: -1, room: 62 }, deep: { axis: 1, dir: 1, room: 14 }, first: 'long', hang: 0 }));
      const ends = planes.map((p) => stop(p, y, z, [this.track(`${row.key}/gate/${p.side}`, () => ({
        axis: 2, at: [r.x + p.side * reach, y, 0], wide: { axis: 0, dir: -p.side as 1 | -1, room: reach }, deep: { axis: 1, dir: -1 }, first: 'long', hang: 0, tight: 2,
      })), row]));
      this.join(ends[0].node, ends[1].node, 2 * r.half, [row]);
      return { row, ends, y, reach };
    };
    const rows = this.fronts(site, r, here, () => planes.map((p) => ({ node: this.node(), x: p.laneX })), inside);
    for (const run of rows) {
      this.join(run.ends[0].node, run.ends[1].node, 2 * r.outer, [run.track]);
      planes.forEach((p, k) => {
        p.lane.push({ node: run.ends[k].node, y: run.track.at[1] });
        const at = run.through?.ends[k].node;
        const through = p.stops.find((s) => s.node === at)?.through;
        // From beside the posts, in through an empty unit.
        if (at !== undefined && through) this.join(run.ends[k].node, at, 130, [run.track, ...through]);
      });
    }
    const hidden = r.back + REAR_RAIL.to;
    const behind = r.back + REAR_RAIL.behind - (here.some((d) => d.face === -1) ? REAR_FACE : 0);
    this.backs(r, here, (z) => (z < hidden ? Math.min(z, r.back + REAR_RAIL.from) : z), (y, z) => planes.map((p) => stop(p, y, z < hidden ? behind : z)));
    return planes.map((p) => {
      const lane = this.track(`${id}/lane/${p.side}`, () => ({
        axis: 1, at: [p.laneX + p.side * 10, 0, r.z + 9.8], wide: { axis: 2, dir: 1, room: 36 }, deep: { axis: 0, dir: -p.side as 1 | -1 }, first: 'long', strapped: true, hang: 0,
      }));
      const l = p.lane;
      for (let i = 0; i < l.length; i++) for (let k = i + 1; k < l.length; k++) this.join(l[i].node, l[k].node, 50 + 0.8 * Math.abs(l[i].y - l[k].y), [lane]);
      const up = (z: number): Track => this.beside(p, id, 1, z, z < hidden ? { at: [p.x + p.side * 5, 0, z + 6], wide: { axis: 2, dir: -1, room: 27 }, tight: 1 } : {});
      // Over the top of the gear there is room to spread out.
      const along = (y: number): Track => this.beside(p, id, 2, y, y === attic.y ? { at: [p.x + p.side * 9, y, 0], wide: { axis: 0, dir: -p.side as 1 | -1, room: 120 } } : {});
      // Above and below the gear there are no rails, so cables from the very back can come forward there.
      const attic: Post = { node: this.node(), y: r.top - 23, z: r.z + ENTRY.z1 - 16, through: null };
      const cellar: Post = { node: this.node(), y: r.bottom + (standing ? 56 : 36), z: attic.z, through: null };
      const s = lineUp([...p.stops, attic, cellar]);
      const leave = { up: r.top + OVERHEAD, down: standing ? 30 : r.bottom - OVERHEAD };
      for (let i = 0; i < s.length; i++) for (let k = i + 1; k < s.length; k++) {
        // Up or down at the back, then forward beside the gear.
        const [deep, near] = s[i].z <= s[k].z ? [s[i], s[k]] : [s[k], s[i]];
        const cost = 30 + 0.9 * (Math.abs(deep.y - near.y) + near.z - deep.z);
        if (deep.z < hidden && near.z >= hidden && near !== attic && near !== cellar) {
          if (near.through && !backed(near.y)) this.join(deep.node, near.node, cost, [up(deep.z), ...near.through]);
          continue;
        }
        this.join(deep.node, near.node, cost, near.z > deep.z ? [up(deep.z), along(near.y)] : [up(deep.z)]);
      }
      // Out of the roof, through the slot beside the gear.
      const top: Top = { up: this.node(), down: this.node(), x: p.laneX };
      for (const t of s) {
        const slot = Math.min(Math.max(t.z, r.z + ENTRY.z0 + 34), r.z + ENTRY.z1 - 12);
        const through = up(s.find((o) => Math.abs(o.z - slot) <= SAME)?.z ?? slot);
        through.leave = leave;
        const by = (y: number): Track[] => (up(t.z) === through ? [through] : [up(t.z), along(y), through]);
        const cost = 0.9 * (r.top - t.y + Math.abs(slot - t.z));
        this.climb(t.node, top, cost + 100, by(attic.y));
        this.oneWay(t.node, this.away, cost, by(attic.y));
        // Power goes down through the base, and along the floor to the wall if the rack stands on it.
        const drop = 0.9 * (t.y - r.bottom + Math.abs(slot - t.z));
        if (!standing) { this.oneWay(t.node, this.ground, drop + 0.9 * r.bottom, by(cellar.y)); continue; }
        const floor = this.track(`${id}/floor/${p.side}`, () => ({ axis: 2, at: [r.x + p.side * (r.half - 44), 10, 0], wide: { axis: 0, dir: -p.side as 1 | -1, room: 40 }, deep: { axis: 1, dir: 1 }, first: 'long', hang: 0, leave }));
        this.oneWay(t.node, this.ground, drop + t.z, [...by(cellar.y), floor]);
      }
      // Or up the front, and back over the top edge.
      const edge = (key: string, axis: 1 | 2, at: V3): Track => this.track(`${id}/${key}/${p.side}`, () => ({
        leave, axis, at, wide: { axis: 0, dir: -p.side as 1 | -1, room: 32, middle: true }, deep: axis === 1 ? { axis: 2, dir: -1 } : { axis: 1, dir: 1 }, first: 'long', strapped: axis === 1, hang: 0,
      }));
      const lip = edge('lip', 2, [p.laneX, r.top + 5, 0]);
      const riser = edge('riser', 1, [p.laneX, 0, r.z - 70]);
      // Beside something taller, it has to be right up there before it sets off across.
      const rise = this.bridge.y - r.top > 60 ? [riser] : [];
      for (const t of l) {
        this.climb(t.node, top, 100 + 0.8 * (r.top - t.y), [lane, lip, ...rise]);
        this.oneWay(t.node, this.away, 260 + 0.8 * (r.top - t.y), [lane, lip, riser]);
      }
      return top;
    });
  }

  /* ---------------------------------------------------------------- open frames and shelves */

  private openSided(site: Site, r: RackSpot, here: DeviceSpot[], top: number): Top[] {
    const id = r.rack.id;
    const shelf = r.rack.kind === 'shelf';
    // Cables climb beside the post, or up the wall when there are only shelves.
    const spine = shelf ? 24 : r.z - 40;
    const planes = ([-1, 1] as const).map((side): Plane => ({ x: r.x + side * (shelf ? r.outer + 14 : r.half + 38), side, stops: [], tracks: [] }));
    const stops = (y: number, z: number): { node: number; x: number }[] => planes.map((p) => { const node = this.node(); p.stops.push({ node, y, z, through: null }); return { node, x: p.x }; });
    const front = r.z + 20;
    const rows: Run[] = [];
    if (shelf) {
      const levels = new Map<number, Run>();
      for (const d of here) {
        const y = d.at[1];
        let run = levels.get(y);
        if (!run) {
          const track = this.track(`${id}/edge/${Math.round(y)}`, () => ({ axis: 0, at: [r.x, y - 9, r.z + 12], wide: { axis: 2, dir: 1, room: 0 }, deep: { axis: 2, dir: 1 }, first: 'short', hang: 24 }));
          run = { track, cost: 0, weight: 1.1, ends: stops(y - 9, front), tidy: false, through: null };
          levels.set(y, run);
          rows.push(run);
        }
        this.runs.set(`${d.device.id}/1`, [run]);
      }
    } else {
      rows.push(...this.fronts(site, r, here, (y) => stops(y, front), (y, key) => {
        const row = this.track(`${id}/in/${key}`, () => ({ axis: 0, at: [r.x, y - 8, r.z - 110], wide: { axis: 2, dir: -1, room: 42 }, deep: { axis: 1, dir: 1 }, first: 'long', hang: 0 }));
        const ends = stops(y, r.z - 110);
        this.join(ends[0].node, ends[1].node, 2 * r.half, [row]);
        return { row, ends, y, reach: r.half - 44 };
      }));
    }
    for (const run of rows) this.join(run.ends[0].node, run.ends[1].node, 2 * r.outer, [run.track]);
    // Nothing can pass through the posts of a frame, so everything behind them stays behind them.
    this.backs(r, here, (z, out) => (shelf ? z : out === 1 ? Math.max(z, r.z + 30) : Math.min(z, r.z - 92)), stops);
    return planes.map((p) => {
      const leave = { up: top + OVERHEAD, down: shelf ? r.bottom - OVERHEAD : 30 };
      // The longest hang furthest out, away from the post.
      const out = { at: [p.x - p.side * 9, 0, spine], deep: { axis: 0, dir: p.side }, first: 'short' } satisfies Partial<Track>;
      const up = this.beside(p, id, 1, spine, { leave, ...out, ...(shelf ? { at: [p.x, 0, spine], wide: { axis: 0, dir: p.side, room: 24 }, deep: { axis: 2, dir: 1 } } as const : {}) });
      const floor = shelf ? [] : [this.track(`${id}/floor/${p.side}`, () => ({ axis: 2, at: [p.x + p.side * 26, 13, 0], wide: { axis: 0, dir: p.side, room: 32 }, deep: { axis: 1, dir: 1 }, first: 'long', hang: 0, leave }))];
      // Past the end of a shelf, cables from in front go down and ones from behind go up, so neither has to cut through the shelf.
      const past = (t: Post): Track => this.beside(p, id, 2, t.y, {
        strapped: false, at: [p.x + p.side * 6, t.y, 0], ...(shelf ? { deep: { axis: 1, dir: t.z > r.z ? -1 : 1 } as const, hang: 0, tight: -1 } : { tight: 1 }),
      }, shelf ? 8 : SAME);
      const to = (t: Post): Track[] => (Math.abs(t.z - spine) > SAME ? [past(t)] : []);
      const s = p.stops;
      for (let i = 0; i < s.length; i++) for (let k = i + 1; k < s.length; k++) {
        // From behind a shelf to the front of it is straight past its end. That costs as much as going on to the wall, or cables would
        // use it to change shelves.
        const [deep, near] = s[i].z < s[k].z ? [s[i], s[k]] : [s[k], s[i]];
        if (shelf && near.z > r.z && deep.z < r.z && Math.abs(near.y - deep.y) < 30) { this.join(deep.node, near.node, 48 + 0.9 * (near.z - spine), [past(near)]); continue; }
        // Two places at the front of a frame need not go in beside the post and out again.
        if (!shelf && s[i].z > r.z && s[k].z > r.z) { this.join(s[i].node, s[k].node, 40 + 0.9 * Math.abs(s[i].y - s[k].y), [this.beside(p, id, 1, front, { ...out, at: [out.at[0], 0, front] })]); continue; }
        const cost = 40 + 0.9 * (Math.abs(s[i].y - s[k].y) + Math.abs(s[i].z - spine) + Math.abs(s[k].z - spine));
        this.join(s[i].node, s[k].node, cost, [...to(s[i]), up, ...to(s[k])]);
      }
      const over: Top = { up: this.node(), down: this.node(), x: p.x };
      for (const t of s) {
        const cost = 0.9 * (Math.abs(top - t.y) + Math.abs(t.z - spine));
        this.climb(t.node, over, cost + 100, [...to(t), up]);
        this.oneWay(t.node, this.away, cost, [...to(t), up]);
        this.oneWay(t.node, this.ground, 0.9 * Math.abs(t.y - r.bottom) + Math.abs(t.z - spine), [...to(t), up, ...floor]);
      }
      return over;
    });
  }

  runsPast(p: PortSpot): Run[] { return this.runs.get(`${p.deviceId}/${p.out}`) ?? []; }
}
