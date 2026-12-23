// The yellow cable that runs down the front page: a smooth line through a handful of points, and where its plug is at any moment.

export type Point = { x: number; y: number };
export type CablePath = { d: string; length: number; /** Little steps along the cable, for finding a place on it. */ steps: { x: number; y: number; at: number; angle: number }[] };

const BITS = 28;

/** Hangs straight down at every point and swings across in between. Points must go down the page. */
export function cablePath(points: Point[]): CablePath {
  const [first, ...rest] = points;
  if (!first || !rest.length) return { d: '', length: 0, steps: [] };
  let d = `M${r(first.x)} ${r(first.y)}`;
  let at = 0;
  let from = first;
  const steps: CablePath['steps'] = [{ ...first, at: 0, angle: 90 }];
  for (const to of rest) {
    // Pull hard on wide swings, so the bends stay as round as a real cable's.
    const across = Math.abs(to.x - from.x);
    const pull = (to.y - from.y) * (across < 2 ? 1 / 3 : Math.min(0.88, 0.5 + across / 2400));
    const [p1, p2] = [{ x: from.x, y: from.y + pull }, { x: to.x, y: to.y - pull }];
    d += `C${r(p1.x)} ${r(p1.y)} ${r(p2.x)} ${r(p2.y)} ${r(to.x)} ${r(to.y)}`;
    for (let i = 1; i <= BITS; i++) {
      const t = i / BITS;
      const u = 1 - t;
      const mix = (a: number, b: number, c: number, e: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * e;
      const p = { x: mix(from.x, p1.x, p2.x, to.x), y: mix(from.y, p1.y, p2.y, to.y) };
      const last = steps[steps.length - 1];
      at += Math.hypot(p.x - last.x, p.y - last.y);
      steps.push({ ...p, at, angle: (Math.atan2(p.y - last.y, p.x - last.x) * 180) / Math.PI });
    }
    from = to;
  }
  return { d, length: at, steps };
}

/** The place on the cable that is this far down the page. */
export function atDepth(path: CablePath, y: number): { x: number; y: number; at: number; angle: number } {
  const { steps } = path;
  if (!steps.length) return { x: 0, y: 0, at: 0, angle: 90 };
  if (y <= steps[0].y) return steps[0];
  let lo = 0;
  let hi = steps.length - 1;
  if (y >= steps[hi].y) return steps[hi];
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (steps[mid].y <= y) lo = mid; else hi = mid; }
  const [a, b] = [steps[lo], steps[hi]];
  const t = b.y > a.y ? (y - a.y) / (b.y - a.y) : 1;
  const mix = (m: number, n: number) => m + (n - m) * t;
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), at: mix(a.at, b.at), angle: mix(a.angle, b.angle) };
}

const r = (n: number): number => Math.round(n * 10) / 10;
