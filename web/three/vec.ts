// Small vector sums on plain arrays, so the maths files need nothing from three.js and are easy to test.
export type V3 = [number, number, number];
export type Box = { min: V3; max: V3 };

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const distance = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const unit = (a: V3): V3 => { const l = length(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const smooth = (lo: number, hi: number, v: number): number => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

export const box = (min: V3, max: V3): Box => ({ min, max });
export const emptyBox = (): Box => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
export const join = (a: Box, b: Box): Box => ({
  min: [Math.min(a.min[0], b.min[0]), Math.min(a.min[1], b.min[1]), Math.min(a.min[2], b.min[2])],
  max: [Math.max(a.max[0], b.max[0]), Math.max(a.max[1], b.max[1]), Math.max(a.max[2], b.max[2])],
});
export const grow = (b: Box, by: V3): Box => ({ min: sub(b.min, by), max: add(b.max, by) });
export const corners = (b: Box): V3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [
  i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2],
]);
export const inside = (b: Box, p: V3): boolean =>
  p[0] > b.min[0] && p[0] < b.max[0] && p[1] > b.min[1] && p[1] < b.max[1] && p[2] > b.min[2] && p[2] < b.max[2];
/** Whether the straight piece from p to q goes through a box. Asked very many times over, so it makes nothing and gives up early. */
export function passes(b: Box, p: V3, q: V3): boolean {
  let [from, to] = [0, 1];
  for (let k = 0; k < 3; k++) {
    const [lo, hi, a, d] = [b.min[k], b.max[k], p[k], q[k] - p[k]];
    if (d >= 0 ? a > hi || a + d < lo : a < lo || a + d > hi) return false;
    if (Math.abs(d) < 1e-9) continue;
    const [s, t] = d > 0 ? [(lo - a) / d, (hi - a) / d] : [(hi - a) / d, (lo - a) / d];
    if (s > from) from = s;
    if (t < to) to = t;
    if (from > to) return false;
  }
  return true;
}

/** The same numbers every time for the same words, so a cable always hangs the same way. */
export function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
