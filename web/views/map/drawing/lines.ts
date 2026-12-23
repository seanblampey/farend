// The shape of a lead on the map, and finding what is under a point.
import type { Box, PlacedLead, Plan } from '../plan/flat.ts';
import type { Point } from '../plan/parts.ts';
import type { Wiring } from '../plan/wiring.ts';

const fixed = (n: number): string => String(Math.round(n * 100) / 100);

/** A path along the points with its corners rounded off, the way a lead bends. */
export function leadPath(points: Point[], radius: number): string {
  let d = `M${fixed(points[0][0])} ${fixed(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const [ab, bc] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
    const r = Math.min(radius, ab / 2, bc / 2);
    const near = [b[0] + ((a[0] - b[0]) / (ab || 1)) * r, b[1] + ((a[1] - b[1]) / (ab || 1)) * r];
    const next = [b[0] + ((c[0] - b[0]) / (bc || 1)) * r, b[1] + ((c[1] - b[1]) / (bc || 1)) * r];
    d += `L${fixed(near[0])} ${fixed(near[1])}Q${fixed(b[0])} ${fixed(b[1])} ${fixed(next[0])} ${fixed(next[1])}`;
  }
  const end = points[points.length - 1];
  return `${d}L${fixed(end[0])} ${fixed(end[1])}`;
}

/** How thick a lead is drawn at its natural size. */
export const thickness = (plan: Plan): number => Math.min(3.6, plan.pitch * 0.54);

/** A dash and the gap after it, `k` times the natural size. */
export const dashesAt = (plan: Plan, k: number): [dash: number, gap: number] => [Math.max(plan.pitch + 1, 5 / k), Math.max(plan.pitch * 0.75, 3.5 / k)];

/** The length to call a broken line, so that its dashes stretch a little and it ends on a whole one. A crumb of one past a tape looks like a slip of the pen. */
export function evenDashes(points: Point[], [dash, gap]: [number, number]): number {
  let long = 0;
  for (let i = 1; i < points.length; i++) long += Math.abs(points[i][0] - points[i - 1][0]) + Math.abs(points[i][1] - points[i - 1][1]);
  return Math.max(0, Math.round((long - dash) / (dash + gap))) * (dash + gap) + dash;
}

/** The box a lead takes up. */
export function reachOf(points: Point[]): Box {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) { l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x); b = Math.max(b, y); }
  return { x: l - 3, y: t - 3, w: r - l + 6, h: b - t + 6 };
}

/** How far a point is from the nearest part of a lead. */
export function distanceTo(points: Point[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    const long = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = long ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
  }
  return best;
}

/** The part of a lead outside a box one of its ends is in. */
export function outside(points: Point[], box: Box): Point[] {
  const holds = ([x, y]: Point): boolean => x > box.x + 0.01 && x < box.x + box.w - 0.01 && y > box.y + 0.01 && y < box.y + box.h - 0.01;
  if (holds(points[0]) && !holds(points[points.length - 1])) return outside([...points].reverse(), box).reverse();
  const i = points.findIndex(holds);
  if (i < 1) return points;
  const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
  const edge: Point = ax === bx ? [ax, ay < by ? box.y : box.y + box.h] : [ax < bx ? box.x : box.x + box.w, ay];
  return [...points.slice(0, i), edge];
}

export type Shapes = {
  /** The box each lead takes up. */
  reach: Map<string, Box>;
  /** Where a press lands on a thing. A row's tape is part of it, which makes it a good deal easier to hit with a thumb. */
  target: Map<string, Box>;
};
const cache = new WeakMap<Plan, Shapes>();

export function shapesOf(plan: Plan, w: Wiring): Shapes {
  const known = cache.get(plan);
  if (known) return known;
  const shapes: Shapes = { reach: new Map(), target: new Map() };
  for (const { id, points } of plan.leads.values()) shapes.reach.set(id, reachOf(points));
  for (const t of plan.things.values()) shapes.target.set(t.id, t);
  for (const tape of plan.tapes) for (const lead of tape.leads) {
    const ends = w.leads.get(lead);
    for (const id of ends ? [ends.from.thing, ends.to.thing] : []) {
      const t = plan.things.get(id);
      const box = shapes.target.get(id);
      if (!t || !box || t.look !== 'row' || t.x < tape.x + tape.w || t.x > tape.x + tape.w + 14 || tape.y > t.y + t.h || tape.y + tape.h < t.y) continue;
      const x = Math.min(box.x, tape.x);
      shapes.target.set(id, { ...box, x, w: t.x + t.w - x });
    }
  }
  cache.set(plan, shapes);
  return shapes;
}

export type Hit = { type: 'thing' | 'lead'; id: string };

/** The thing or lead under a point on the map. `slack` is how close to a lead counts, in map units. */
export function hitAt(plan: Plan, shapes: Shapes, x: number, y: number, slack: number, things = true): Hit | null {
  if (things) for (const [id, t] of shapes.target) if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) return { type: 'thing', id };
  let best: { lead: PlacedLead; far: number } | null = null;
  for (const lead of plan.leads.values()) {
    const box = shapes.reach.get(lead.id) as Box;
    if (x < box.x - slack || x > box.x + box.w + slack || y < box.y - slack || y > box.y + box.h + slack) continue;
    const far = distanceTo(lead.points, x, y);
    if (far <= slack && (!best || far < best.far)) best = { lead, far };
  }
  return best && { type: 'lead', id: best.lead.id };
}
