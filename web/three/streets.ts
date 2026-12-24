// The street map cables follow: junctions joined up by tracks, and the cheapest way from one place to another.
import type { V3 } from './vec.ts';

export type Axis = 0 | 1 | 2;
/** A straight place to run cables side by side. */
export type Track = {
  key: string;
  /** The way it runs: 0 across, 1 up and down, 2 in and out. */
  axis: Axis;
  /** The middle of the first place in the bundle. The number along the track itself is not used. */
  at: V3;
  /** Cables sit side by side this way, as many as fit in `room` millimetres, then start another layer. */
  wide: { axis: Axis; dir: 1 | -1; room: number; /** Keep the bundle centred on `at`. */ middle?: boolean };
  /** Which way the layers go, and how far if something is close: past that they get wider instead. */
  deep: { axis: Axis; dir: 1 | -1; room?: number };
  /** Whether the longest or the shortest runs take the first places. */
  first: 'long' | 'short';
  /** How far it may hang between its ends, where nothing holds it up. */
  hang: number;
  /** Bundled with straps. */
  strapped?: boolean;
  /** How tight it is where it starts, or -1 where there is room to spare. Between two runs, a cable moves across on the one with more room. */
  tight?: -1 | 1 | 2;
  /** Where along it a cable fades out when it leaves the picture upwards, or towards the ground. */
  leave?: { up: number; down: number };
};
/** A way from a jack to a junction: which tracks to take and what it costs. */
export type Stop = { node: number; cost: number; by: Track[] };
type Link = { to: number; cost: number; by: Track[] };

/** Joins steps along the same track into one, and cuts out stepping off a track only to step back on. */
export function tidyUp(by: Track[]): Track[] {
  const out: Track[] = [];
  for (const t of by) {
    if (out[out.length - 1] === t) continue;
    if (out[out.length - 2] === t) out.pop(); else out.push(t);
  }
  return out;
}

/** Smallest first, for finding the shortest way. */
class Queue {
  private a: [number, number][] = [];
  push(cost: number, node: number): void {
    const { a } = this;
    let i = a.push([cost, node]) - 1;
    while (i > 0) { const up = (i - 1) >> 1; if (a[up][0] <= a[i][0]) break; [a[up], a[i]] = [a[i], a[up]]; i = up; }
  }
  pop(): [number, number] | undefined {
    const { a } = this;
    const top = a[0];
    const last = a.pop();
    if (!a.length || !last) return top;
    a[0] = last;
    for (let i = 0; ;) {
      const [l, r] = [2 * i + 1, 2 * i + 2];
      let least = i;
      if (l < a.length && a[l][0] < a[least][0]) least = l;
      if (r < a.length && a[r][0] < a[least][0]) least = r;
      if (least === i) return top;
      [a[least], a[i]] = [a[i], a[least]]; i = least;
    }
  }
}

export class Streets {
  private links: Link[][] = [];

  protected node(): number { return this.links.push([]) - 1; }
  protected oneWay(a: number, b: number, cost: number, by: Track[]): void { this.links[a].push({ to: b, cost, by }); }
  protected join(a: number, b: number, cost: number, by: Track[]): void {
    this.oneWay(a, b, cost, by);
    this.oneWay(b, a, cost, [...by].reverse());
  }

  /** The cheapest way from any of these stops to any of those, as the tracks to take in order. */
  between(from: Stop[], to: Stop[]): { cost: number; by: Track[] } | null {
    const cost = new Map<number, number>();
    const came = new Map<number, { from: number; by: Track[] }>();
    const ends = new Map(to.map((s) => [s.node, s]));
    const q = new Queue();
    for (const s of from) if (s.cost < (cost.get(s.node) ?? Infinity)) { cost.set(s.node, s.cost); came.set(s.node, { from: -1, by: s.by }); q.push(s.cost, s.node); }
    let best: { cost: number; node: number } | null = null;
    for (let next = q.pop(); next; next = q.pop()) {
      const [c, n] = next;
      if (best && c >= best.cost) break;
      if (c > (cost.get(n) ?? Infinity)) continue;
      const end = ends.get(n);
      if (end && (!best || c + end.cost < best.cost)) best = { cost: c + end.cost, node: n };
      for (const l of this.links[n]) {
        const t = c + l.cost;
        if (t < (cost.get(l.to) ?? Infinity)) { cost.set(l.to, t); came.set(l.to, { from: n, by: l.by }); q.push(t, l.to); }
      }
    }
    if (!best) return null;
    const by: Track[] = [...(ends.get(best.node)?.by ?? [])].reverse();
    for (let n = best.node; n !== -1;) { const step = came.get(n)!; by.unshift(...step.by); n = step.from; }
    return { cost: best.cost, by: tidyUp(by) };
  }
}
