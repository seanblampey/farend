// Where leads meet the edge of a plate, so each one can be drawn plugged into something.
import type { Plan, PlacedThing } from '../plan/flat.ts';
import type { Point } from '../plan/parts.ts';
import type { Lead, Wiring } from '../plan/wiring.ts';

export type Jack = { lead: string; x: number; y: number; side: 'top' | 'right' | 'bottom' | 'left'; color: string; /** Half the width of the hole. */ size: number };

const cache = new WeakMap<Plan, Map<string, Jack[]>>();

/** Every jack in use on every plate, measured from the plate's own corner. */
export function jacksOf(plan: Plan, w: Wiring): Map<string, Jack[]> {
  const known = cache.get(plan);
  if (known) return known;
  const all = new Map<string, Jack[]>();
  for (const { id, points } of plan.leads.values()) {
    const lead = w.leads.get(id) as Lead;
    for (const [end, p] of [[lead.from.thing, points[0]], [lead.to.thing, points[points.length - 1]]] as [string, Point][]) {
      const t = plan.things.get(end);
      const side = t?.look === 'plate' ? sideOf(t, p) : null;
      if (t && side) all.set(end, [...(all.get(end) ?? []), { lead: id, x: p[0] - t.x, y: p[1] - t.y, side, color: lead.color, size: 3 }]);
    }
  }
  for (const list of all.values()) {
    // Jacks get narrower on very busy gear, where the leads are closer together.
    const along = list.filter((j) => j.side === 'bottom').map((j) => j.x).sort((a, b) => a - b);
    const gap = Math.min(8, ...along.slice(1).map((x, i) => x - along[i]));
    for (const j of list) if (j.side === 'bottom') j.size = Math.max(1.2, Math.min(3, gap / 2 - 0.6));
  }
  cache.set(plan, all);
  return all;
}

function sideOf(t: PlacedThing, [x, y]: Point): Jack['side'] | null {
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1.5;
  return near(y, t.y + t.h) ? 'bottom' : near(x, t.x) ? 'left' : near(x, t.x + t.w) ? 'right' : near(y, t.y) ? 'top' : null;
}
