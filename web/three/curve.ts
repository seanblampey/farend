// Turns the corners of a planned route into the smooth line a real cable takes.
import { add, distance, dot, mix3, mul, seeded, smooth, sub, unit, type V3 } from './vec.ts';

/** Points every `step` millimetres along a line of corners, with both ends kept. */
export function walk(corners: V3[], step: number): V3[] {
  const total = corners.slice(1).reduce((s, p, i) => s + distance(corners[i], p), 0);
  const n = Math.max(2, Math.round(total / step));
  const out: V3[] = [];
  let [i, done] = [0, 0];
  for (let k = 0; k <= n; k++) {
    const want = (total * k) / n;
    while (i < corners.length - 2 && done + distance(corners[i], corners[i + 1]) < want) { done += distance(corners[i], corners[i + 1]); i++; }
    const len = distance(corners[i], corners[i + 1]);
    out.push(mix3(corners[i], corners[i + 1], len > 0 ? Math.min(1, (want - done) / len) : 0));
  }
  return out;
}

/**
 * The shape a springy cable takes when it is led round these corners: it leaves each plug the way the plug points, keeps to
 * the straight parts, and spreads every bend over about `spread` millimetres. That is the line that bends least while staying
 * close to the corners, found exactly by solving one small set of equations.
 */
export function soften(corners: V3[], spread: number, step = 4): V3[] {
  const from = walk(corners, step);
  const n = from.length;
  if (n < 5) return from;
  const stiff = (spread / step) ** 4;
  // The matrix has five diagonals: how much each point holds to the corners, plus how much the line resists bending.
  const hold = (i: number): number => (i < 2 || i > n - 3 ? 1e9 : 1);
  const [a, b, c] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  for (let i = 0; i < n; i++) a[i] = hold(i);
  for (let i = 1; i + 1 < n; i++) {
    a[i - 1] += stiff; a[i] += 4 * stiff; a[i + 1] += stiff;
    b[i - 1] -= 2 * stiff; b[i] -= 2 * stiff;
    c[i - 1] += stiff;
  }
  const out = from.map((p, i) => mul(p, hold(i)));
  for (let i = 0; i < n; i++) {
    if (i > 0) { a[i] -= a[i - 1] * b[i - 1] ** 2; b[i] -= a[i - 1] * b[i - 1] * c[i - 1]; }
    if (i > 1) a[i] -= a[i - 2] * c[i - 2] ** 2;
    b[i] /= a[i]; c[i] /= a[i];
    for (let k = 0; k < 3; k++) out[i][k] -= (i > 0 ? b[i - 1] * out[i - 1][k] : 0) + (i > 1 ? c[i - 2] * out[i - 2][k] : 0);
  }
  for (let i = n - 1; i >= 0; i--) for (let k = 0; k < 3; k++) {
    out[i][k] = out[i][k] / a[i] - (i + 1 < n ? b[i] * out[i + 1][k] : 0) - (i + 2 < n ? c[i] * out[i + 2][k] : 0);
  }
  return out;
}

/** A cable between two jacks closer than this swings out in a loop, or it would kink. */
export const CLOSE = 46;
/**
 * Joins two sockets right beside each other, with a loop as big as there is room for. `out` is the way they face: 1 into the
 * room, -1 towards the wall. `aside` swings it out at right angles to them, and past itself, where there is something in the way.
 */
export function loop(start: V3, end: V3, out: number, aside = false): V3[] {
  const gap = distance(start, end);
  const towards = gap > 1 ? mul(sub(end, start), 1 / gap) : [1, 0, 0];
  const way = aside ? [-towards[1], towards[0]] : towards;
  const deep = Math.min(78, out < 0 ? Math.max(16, Math.min(start[2], end[2]) - 8) * 1.3 : Infinity);
  const wide = Math.max(0, (12 + deep * 1.35 - (aside ? 0 : gap)) / 2);
  const past = (p: V3, along: number, far: number): V3 => [p[0] + way[0] * along, p[1] + way[1] * along, p[2] + out * far];
  const [a, b, pa, pb] = [past(start, 0, 2), past(end, 0, 2), past(start, -wide, deep), past(end, wide, deep)];
  const curve = Array.from({ length: 17 }, (_, i): V3 => { const t = i / 16; return mix3(mix3(mix3(a, pa, t), mix3(pa, pb, t), t), mix3(mix3(pa, pb, t), mix3(pb, b, t), t), t); });
  return soften([start, ...curve, end], Math.min(7, deep * 0.12));
}

/** Small, slow wanders so no two cables hang quite alike. The same words always give the same wander. */
export function liven(points: V3[], name: string, amount: number, sag = 0): V3[] {
  const r = seeded(name);
  const waves = [0, 1, 2].map(() => [0, 1].map((k) => ({ size: (r() * 0.7 + 0.3) * (k ? 0.45 : 1), turns: (k ? 0.019 : 0.0078) * (0.75 + r() * 0.5), from: r() * 6.283 })));
  const total = length(points);
  let at = 0;
  return points.map((p, i) => {
    if (i) at += distance(points[i - 1], p);
    const free = smooth(0, 70, at) * smooth(0, 70, total - at);
    const t = total > 0 ? at / total : 0;
    const by = (axis: number): number => waves[axis].reduce((s, w) => s + w.size * Math.sin(at * w.turns + w.from), 0) * amount * free;
    return [p[0] + by(0), p[1] + by(1) - sag * free * Math.sin(Math.PI * t), p[2] + by(2)];
  });
}

export const length = (points: V3[]): number => points.reduce((s, p, i) => (i ? s + distance(points[i - 1], p) : 0), 0);

/** The way a line is heading at one of its points, allowing for the pieces either side not being the same length. */
export function heading(line: V3[], i: number): V3 {
  const [a, b, c] = [line[Math.max(i - 1, 0)], line[i], line[Math.min(i + 1, line.length - 1)]];
  const [before, after] = [distance(a, b), distance(b, c)];
  if (!before || !after) return unit(sub(c, a));
  return unit(add(mul(sub(b, a), after / before), mul(sub(c, b), before / after)));
}

/** Splits every piece that bends more than `most`, on the curve that runs through its ends, so tight bends stay round up close. */
export function rounder(points: V3[], most = 0.1): V3[] {
  let line = points;
  for (let pass = 0; pass < 3; pass++) {
    const ways = line.map((_, i) => heading(line, i));
    const from = line;
    line = from.flatMap((p, i) => (!i || dot(ways[i - 1], ways[i]) > Math.cos(most) ? [p]
      : [add(mix3(from[i - 1], p, 0.5), mul(sub(ways[i - 1], ways[i]), distance(from[i - 1], p) / 8)), p]));
    if (line.length === from.length) break;
  }
  return line;
}

/** Drops points a straight line would pass within `slack` of, so long straight runs cost almost nothing to draw. `turn` is the most it may bend at one point. */
export function thin(points: V3[], slack = 0.12, longest = 90, turn = Math.PI): V3[] {
  const keep = [0];
  let from = 0;
  for (let i = 2; i < points.length; i++) {
    const [a, b] = [points[from], points[i]];
    const way = unit(sub(b, a));
    let off = distance(a, b) > longest || dot(unit(sub(points[from + 1], a)), unit(sub(b, points[i - 1]))) < Math.cos(turn);
    for (let k = from + 1; k < i && !off; k++) {
      const d = sub(points[k], a);
      const t = d[0] * way[0] + d[1] * way[1] + d[2] * way[2];
      off = Math.hypot(d[0] - way[0] * t, d[1] - way[1] * t, d[2] - way[2] * t) > slack;
    }
    if (off) { keep.push(i - 1); from = i - 1; }
  }
  keep.push(points.length - 1);
  return keep.map((i) => points[i]);
}

/** A bend is measured over at least this far each way, so it comes out the same however finely the line is drawn. */
const OVER = 3;
/** The tightest bend along a line, as a radius. */
export function tightest(points: V3[]): number {
  let least = Infinity;
  const last = points.length - 1;
  for (let i = 1; i < last; i++) {
    let [j, k] = [i - 1, i + 1];
    while (j > 0 && distance(points[j], points[i]) < OVER) j--;
    while (k < last && distance(points[k], points[i]) < OVER) k++;
    const [a, b] = [sub(points[i], points[j]), sub(points[k], points[i])];
    const [la, lb] = [Math.hypot(...a), Math.hypot(...b)];
    if (la < 1e-6 || lb < 1e-6) continue;
    const c = Math.min(1, Math.max(-1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb)));
    const turn = Math.acos(c);
    if (turn > 1e-6) least = Math.min(least, (la + lb) / 2 / turn);
  }
  return least;
}
