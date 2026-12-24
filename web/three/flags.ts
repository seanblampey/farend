// Finds a place for the little white flag near each plug: close to the plug, where the cable runs across the view instead of
// towards it, clear of the cable itself, and not behind whatever hangs in front.
import { distance, mix3, sub, unit, type V3 } from './vec.ts';

/** A flag in its place: the middle of its back, and which way it faces. */
export type Flag = { cableId: string; at: V3; wide: number; out: 1 | -1 };

/** Height of the letters and of the flag, in millimetres. */
export const FLAG = { size: 4.2, tall: 6.8 };
/** How much further than asked a flag may slide along its cable, looking for a better place. */
const SLIDE = 80;
const STEP = 3;
/** Room left round each flag. */
const GAP = 1.2;
/** Less of a flag than this hidden, in square millimetres, is not worth moving for. */
const FINE = 4;

/** Across and up. */
type Flat = [number, number];
/**
 * Flags are read from straight ahead, and from where the camera goes for a close look, a little to the right and above. From
 * there something a millimetre nearer shows this much further left and down.
 */
const LOOKS: Flat[] = [[0, 0], [0.23, 0.2]];
const seen = (q: V3, from: V3, out: number, [left, down]: Flat): Flat => {
  const nearer = out * (q[2] - from[2]);
  return [q[0] - from[0] - left * out * nearer, q[1] - from[1] - down * nearer];
};

/** The share of a straight piece, from and to, that crosses a box this big round the middle. */
function crossing(a: Flat, b: Flat, half: Flat): Flat | null {
  let [t0, t1] = [0, 1];
  for (const k of [0, 1] as const) {
    if (Math.abs(b[k] - a[k]) < 1e-9) { if (Math.abs(a[k]) > half[k]) return null; continue; }
    const [s, e] = [(-half[k] - a[k]) / (b[k] - a[k]), (half[k] - a[k]) / (b[k] - a[k])];
    t0 = Math.max(t0, Math.min(s, e)); t1 = Math.min(t1, Math.max(s, e));
  }
  return t0 <= t1 ? [t0, t1] : null;
}

/** Points along a line at even steps, with the way it is going at each. */
function stepsAlong(line: V3[], from: number, to: number): { p: V3; way: V3 }[] {
  const out: { p: V3; way: V3 }[] = [];
  let done = 0;
  let want = from;
  for (let i = 1; i < line.length && want <= to; i++) {
    const len = distance(line[i - 1], line[i]);
    const way = unit(sub(line[i], line[i - 1]));
    for (; want <= Math.min(to, done + len); want += STEP) out.push({ p: mix3(line[i - 1], line[i], len ? (want - done) / len : 0), way });
    done += len;
  }
  return out;
}

/** How far forward a line comes behind a flag of this size, looking only at the first `reach` millimetres of it. */
function frontOf(line: V3[], at: V3, half: Flat, out: 1 | -1, reach: number): number {
  let front = at[2] * out;
  let done = 0;
  for (let i = 1; i < line.length && done < reach; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const part = crossing([a[0] - at[0], a[1] - at[1]], [b[0] - at[0], b[1] - at[1]], half);
    for (const t of part ?? []) front = Math.max(front, (a[2] + (b[2] - a[2]) * t) * out);
    done += distance(a, b);
  }
  return front;
}

export type FlagWish = { /** The way the plug faces. */ out: 1 | -1; thick: number; wide: number; /** How far along the cable to start looking, and where to stop. */ from: number; to: number };
type Run = { line: V3[]; thick: number };
/** A few points of a cable with the box they fill, so cables nowhere near a flag are skipped at a glance. */
type Piece = Run & { first: number; last: number; min: V3; max: V3 };
const PIECE = 10;

/** Places flags one after another, sliding each along its cable until nothing hides it and it hides none of the ones before. */
export class FlagRoom {
  private taken: { p: V3; wide: number; out: number }[] = [];
  private pieces: Piece[] = [];

  constructor(cables: readonly Run[] = []) {
    for (const { line, thick } of cables) for (let first = 0; first < line.length - 1; first += PIECE) {
      const last = Math.min(first + PIECE, line.length - 1);
      const part = line.slice(first, last + 1);
      const [min, max] = [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => pick(...part.map((p) => p[k]))) as V3);
      this.pieces.push({ line, thick, first, last, min, max });
    }
  }

  /** The middle of the flag's back. */
  place(line: V3[], fromEnd: boolean, o: FlagWish): V3 {
    const mine = fromEnd ? [...line].reverse() : line;
    const first = Math.min(o.from, o.to);
    const spots = stepsAlong(mine, first, Math.min(o.to, first + SLIDE));
    const towards = (i: number): number => Math.abs(spots[i].way[2]);
    let start = spots.findIndex((_, i) => towards(i) < 0.3);
    // A little further on, the whole flag lies along the part that hangs.
    if (start >= 0) start = Math.min(spots.length - 1, start + Math.ceil(FLAG.tall / 2 / STEP));
    else start = spots.reduce((a, _, i) => (towards(i) < towards(a) ? i : a), 0);
    let best = start;
    let least = Infinity;
    const near = this.around(line, spots.map((s) => s.p), o);
    for (let i = start; i < spots.length && least > FINE; i++) {
      if (i > start && towards(i) > 0.6) break;
      const over = this.overlap(spots[i].p, o);
      const lost = over < least ? over + hidden(near, spots[i].p, o, least - over) : over;
      if (lost < least) { least = lost; best = i; }
    }
    const { p } = spots[best];
    this.taken.push({ p, wide: o.wide, out: o.out });
    const front = frontOf(mine, p, [o.wide / 2, FLAG.tall / 2], o.out, first + SLIDE + o.wide);
    return [p[0], p[1], o.out * (front + o.thick / 2 + 0.1)];
  }

  /** How much of the flags already there a new one here would lie over. */
  private overlap(p: V3, o: FlagWish): number {
    return this.taken.reduce((s, t) => {
      if (t.out !== o.out || Math.abs(t.p[1] - p[1]) > 25 || Math.abs(t.p[0] - p[0]) > (t.wide + o.wide) / 2 + 20 || Math.abs(t.p[2] - p[2]) > 80) return s;
      const lost = LOOKS.map((look) => {
        const [x, y] = seen(t.p, p, o.out, look).map(Math.abs);
        return Math.max(0, (t.wide + o.wide) / 2 + GAP - x) * Math.max(0, FLAG.tall + GAP - y);
      });
      return s + Math.max(...lost);
    }, 0);
  }

  /** The other cables that could cover a flag at one of these spots. Anything outside this box is too far in front to matter close up. */
  private around(line: V3[], spots: V3[], o: FlagWish): Piece[] {
    const [min, max] = [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => pick(...spots.map((p) => p[k]))) as V3);
    const [x, y] = [o.wide / 2 + 45, FLAG.tall / 2 + 5];
    return this.pieces.filter((c) => c.line !== line && c.min[0] < max[0] + x && c.max[0] > min[0] - x && c.min[1] < max[1] + y + 40 && c.max[1] > min[1] - y
      && (o.out > 0 ? c.max[2] > min[2] : c.min[2] < max[2]));
  }
}

/** How much of a flag here these cables, hanging in front of it, would cover. Stops counting at `enough`. */
function hidden(near: Piece[], p: V3, o: FlagWish, enough: number): number {
  let most = 0;
  for (const look of LOOKS) {
    let lost = 0;
    for (const { line, first, last, thick } of near) {
      const half: Flat = [(o.wide + thick) / 2, (FLAG.tall + thick) / 2];
      let a = seen(line[first], p, o.out, look);
      for (let i = first; i < last; i++) {
        const b = seen(line[i + 1], p, o.out, look);
        // Nearly every piece misses by a long way, so those are ruled out before any real sums.
        const missed = Math.min(a[0], b[0]) > half[0] || Math.max(a[0], b[0]) < -half[0] || Math.min(a[1], b[1]) > half[1] || Math.max(a[1], b[1]) < -half[1];
        if (!missed && o.out * ((line[i][2] + line[i + 1][2]) / 2 - p[2]) >= 0) {
          const part = crossing(a, b, half);
          if (part) lost += Math.hypot(b[0] - a[0], b[1] - a[1]) * (part[1] - part[0]) * thick;
        }
        a = b;
      }
      if (lost > enough) return lost;
    }
    most = Math.max(most, lost);
  }
  return most;
}
