// Cables can't share a place: where two of them cross or crowd each other, they push apart a little, the way real ones lie
// over and beside each other.
import { type V3 } from './vec.ts';

/** One cable: points about evenly spaced along it, and half its thickness. `still` is for things cables lie against that never move. */
export type Strand = { line: V3[]; half: number; still?: boolean };

const ROUNDS = 12;
/** Pairs further apart than this never come to touch. */
const MARGIN = 5;
/** Most pairs never come near each other, so the whole list is only gone through every few rounds, and just the close ones in between. */
const FULL = 4;
const CLOSE = 2.5;

/** Every two pieces of different cables that start out close to each other. */
function neighbours(p: Float64Array, owner: Int32Array, last: Uint8Array, half: Float64Array, reach: number): number[] {
  const cell = 2 * Math.max(...half, 1) + MARGIN + reach;
  const cells = new Map<number, number[]>();
  const pairs: number[] = [];
  for (let i = 0; i < owner.length; i++) {
    if (last[i]) continue;
    const [mx, my, mz] = [(p[i * 3] + p[i * 3 + 3]) / 2, (p[i * 3 + 1] + p[i * 3 + 4]) / 2, (p[i * 3 + 2] + p[i * 3 + 5]) / 2];
    const here = ((Math.floor(mx / cell) + 2048) * 4096 + Math.floor(my / cell) + 2048) * 4096 + Math.floor(mz / cell) + 2048;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const list = cells.get(here + (dx * 4096 + dy) * 4096 + dz);
      if (!list) continue;
      for (const k of list) {
        if (owner[k] === owner[i]) continue;
        const far = half[owner[i]] + half[owner[k]] + MARGIN + reach;
        const a = mx - (p[k * 3] + p[k * 3 + 3]) / 2;
        const b = my - (p[k * 3 + 1] + p[k * 3 + 4]) / 2;
        const c = mz - (p[k * 3 + 2] + p[k * 3 + 5]) / 2;
        if (a * a + b * b + c * c < far * far) pairs.push(k, i);
      }
    }
    const list = cells.get(here);
    if (list) list.push(i); else cells.set(here, [i]);
  }
  return pairs;
}

/** Moves overlapping cables apart. The ends of each cable stay put, because they are held by plugs. */
export function pushApart(strands: Strand[]): V3[][] {
  // Every other point is plenty to find where cables meet; the points between follow along.
  const picks = strands.map((s) => { const n = s.line.length; const list: number[] = []; for (let i = 0; i < n - 1; i += 2) list.push(i); list.push(n - 1); return list; });
  const total = picks.reduce((s, x) => s + x.length, 0);
  const from = new Float64Array(total * 3);
  const owner = new Int32Array(total);
  const last = new Uint8Array(total);
  const free = new Float64Array(total);
  const half = Float64Array.from(strands, (s) => s.half);
  let reach = 0;
  let n = 0;
  picks.forEach((list, o) => list.forEach((at, i) => {
    const q = strands[o].line[at];
    from.set(q, n * 3); owner[n] = o; last[n] = i === list.length - 1 ? 1 : 0;
    free[n] = strands[o].still ? 0 : Math.min(1, Math.max(0, (Math.min(i, list.length - 1 - i) - 0.6) / 2.5));
    if (i) { const p = strands[o].line[list[i - 1]]; reach = Math.max(reach, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])); }
    n++;
  }));
  const now = Float64Array.from(from);
  const pairs = neighbours(from, owner, last, half, reach);
  let close = pairs;
  for (let round = 0; round < ROUNDS; round++) {
    const full = round % FULL === 0;
    const found: number[] = [];
    const touching = nudge(now, full ? pairs : close, owner, half, free, full ? found : null);
    if (full) close = found;
    if (full && !touching) break;
    spread(now, from, last, free); spread(now, from, last, free);
  }
  let first = 0;
  return strands.map((s, o) => {
    const list = picks[o];
    const moved = (i: number, k: number): number => now[(first + i) * 3 + k] - from[(first + i) * 3 + k];
    const line = s.line.map((p, at): V3 => {
      const i = Math.min(at >> 1, list.length - 1);
      const [a, b] = at === s.line.length - 1 ? [list.length - 1, list.length - 1] : [i, at % 2 ? i + 1 : i];
      return [0, 1, 2].map((k) => p[k] + (moved(a, k) + moved(b, k)) / 2) as V3;
    });
    first += list.length;
    return line;
  });
}

/** Pushes every pair that overlaps half way apart, and lists the pairs that are close. Returns false when nothing touched. */
function nudge(p: Float64Array, pairs: number[], owner: Int32Array, half: Float64Array, free: Float64Array, close: number[] | null): boolean {
  const held = (i: number): boolean => !free[i] && !free[i + 1];
  const move = new Float64Array(p.length);
  const count = new Float64Array(owner.length);
  let touching = false;
  for (let q = 0; q < pairs.length; q += 2) {
    const i = pairs[q];
    const k = pairs[q + 1];
    const [a, c] = [i * 3, k * 3];
    const ux = p[a + 3] - p[a]; const uy = p[a + 4] - p[a + 1]; const uz = p[a + 5] - p[a + 2];
    const vx = p[c + 3] - p[c]; const vy = p[c + 4] - p[c + 1]; const vz = p[c + 5] - p[c + 2];
    const wx = p[a] - p[c]; const wy = p[a + 1] - p[c + 1]; const wz = p[a + 2] - p[c + 2];
    // The closest points of the two pieces, as how far along each they are.
    const uu = ux * ux + uy * uy + uz * uz || 1e-9;
    const vv = vx * vx + vy * vy + vz * vz || 1e-9;
    const uv = ux * vx + uy * vy + uz * vz;
    const uw = ux * wx + uy * wy + uz * wz;
    const vw = vx * wx + vy * wy + vz * wz;
    const flat = uu * vv - uv * uv;
    let s = flat > 1e-9 * uu * vv ? Math.min(1, Math.max(0, (uv * vw - vv * uw) / flat)) : 0.5;
    const t = Math.min(1, Math.max(0, (uv * s + vw) / vv));
    s = Math.min(1, Math.max(0, (uv * t - uw) / uu));
    let x = wx + ux * s - vx * t; let y = wy + uy * s - vy * t; let z = wz + uz * s - vz * t;
    const want = half[owner[i]] + half[owner[k]] + 0.15;
    let size = x * x + y * y + z * z;
    if (close && size < (want + CLOSE) ** 2) close.push(i, k);
    if (size >= want * want) continue;
    size = Math.sqrt(size);
    let gap = size;
    if (gap < 0.05) {
      // Running into each other exactly, so there is no side to choose: go across both of them.
      x = uy * vz - uz * vy; y = uz * vx - ux * vz; z = ux * vy - uy * vx;
      size = Math.hypot(x, y, z);
      if (size < 1e-6) { x = 0; y = 1; z = 0; size = 1; }
      gap = 0;
    }
    touching = true;
    // Where one of them can't move, the other makes all the room, with some to spare: a push at a single spot is partly smoothed away again.
    const by = ((want - gap) * (held(i) || held(k) ? 2 : 0.55)) / size;
    for (const [j, w] of [[i, 1 - s], [i + 1, s], [k, t - 1], [k + 1, -t]]) {
      move[j * 3] += x * by * w; move[j * 3 + 1] += y * by * w; move[j * 3 + 2] += z * by * w; count[j] += Math.abs(w);
    }
  }
  for (let i = 0; i < owner.length; i++) if (count[i]) for (let e = 0; e < 3; e++) p[i * 3 + e] += (move[i * 3 + e] / Math.max(1, count[i] * 0.6)) * free[i];
  return touching;
}

/** A cable is stiff, so a push at one place bends it gently over a length instead of putting a dent in it. */
function spread(now: Float64Array, from: Float64Array, last: Uint8Array, free: Float64Array): void {
  for (let e = 0; e < 3; e++) {
    let before = 0;
    for (let i = 0; i < last.length; i++) {
      const own = now[i * 3 + e] - from[i * 3 + e];
      const after = last[i] ? 0 : now[i * 3 + 3 + e] - from[i * 3 + 3 + e];
      now[i * 3 + e] = from[i * 3 + e] + (free[i] ? own * 0.6 + (before + after) * 0.2 : 0);
      before = last[i] ? 0 : own;
    }
  }
}
