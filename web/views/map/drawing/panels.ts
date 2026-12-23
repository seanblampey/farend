// From far out, everything under a switch or in a room is folded into one panel, and whatever is left is drawn small.
import type { Box, PlacedArea, PlacedThing, Plan } from '../plan/flat.ts';
import type { Wiring } from '../plan/wiring.ts';

export type Far = {
  hubs: PlacedArea[];
  /** The panel each thing is folded into. */
  inside: Map<string, string>;
  /** Lists outside any panel. */
  groups: PlacedArea[];
  /** Gear outside any panel. */
  plates: Set<string>;
  /** On a phone a room has space under its name for the gear in it. Every other panel stands for its gear. */
  showsGear: boolean;
};
const cache = new WeakMap<Plan, Far>();
const within = (a: Box, b: Box): boolean => a !== b && a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;

/** By cable, a switch and everything under it becomes one panel. By room, each room does. */
export function farOf(plan: Plan): Far {
  const known = cache.get(plan);
  if (known) return known;
  const rooms = plan.areas.filter((a) => a.kind === 'room');
  const all = rooms.length ? rooms : plan.areas.filter((a) => a.kind === 'hub');
  const outer = all.filter((a) => !all.some((b) => within(a, b)));
  // Panels that stand one above the other line up, whatever is in them.
  const wide = new Map<number, number>();
  for (const a of outer) wide.set(a.x, Math.max(wide.get(a.x) ?? 0, a.w));
  const hubs = outer.map((a) => ({ ...a, w: outer.some((b) => b !== a && b.x > a.x && b.x < a.x + (wide.get(a.x) as number) && b.y < a.y + a.h && a.y < b.y + b.h) ? a.w : wide.get(a.x) as number }));
  const inside = new Map<string, string>();
  for (const h of hubs) for (const t of plan.things.values()) if (within(t, h)) inside.set(t.id, h.id);
  const far: Far = {
    hubs, inside,
    groups: plan.areas.filter((a) => a.kind === 'group' && !hubs.some((h) => within(a, h))),
    plates: new Set([...plan.things.values()].filter((t) => t.look !== 'row' && !inside.has(t.id)).map((t) => t.id)),
    showsGear: rooms.length > 0 && plan.shape === 'tall',
  };
  cache.set(plan, far);
  return far;
}

/** What a panel is called: its switch, or its room. */
export const panelName = (plan: Plan, w: Wiring, id: string): string => w.things.get(id)?.name ?? plan.headings.find((h) => h.id === id || h.id === `room/${id}`)?.text ?? '';
/** The panels the internet comes in to. */
export const whereItComesIn = (plan: Plan): Set<string | undefined> => { const { inside } = farOf(plan); return new Set([...plan.things.values()].filter((t) => t.look === 'marker').map((t) => inside.get(t.id))); };

/** Lights at the ends of leads, in a column. They shrink a little further out, so the column never closes up. */
export const lampSize = (row: number, k: number): { w: number; h: number } => { const h = Math.max(2.4, Math.min(5.4, row * k * 0.6)); return { w: (h * 1.6) / k, h: h / k }; };
/** The globe where the internet comes in, on screen. On a phone it shrinks a little, so it doesn't run into what is under it. */
export const globeSize = (at: Box, k: number): number => (at.h < 50 ? Math.max(5.5, Math.min(9.5, 33 * k)) : 9.5);
/** The middle of the globe, down from the top of the map. */
export const globeLine = (at: Box): number => at.y + (at.h < 50 ? 20 : 27);

/** The space a thing takes up from further out. */
export function smallBox(t: PlacedThing, k: number): Box {
  if (t.look === 'plate') return t;
  if (t.look === 'marker') { const r = globeSize(t, k) / k; return { x: t.x + 10 - r, y: globeLine(t) - r, w: 2 * r, h: 2 * r }; }
  const { w, h } = lampSize(t.h, k);
  return { x: t.x, y: t.y + t.h / 2 - h / 2, w, h };
}
