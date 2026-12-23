// What is under a point on the map. Further out, a list or a switch and everything under it counts as one.
import type { Light } from '../../../shared/light.ts';
import { hitAt, shapesOf, type Hit } from './drawing/lines.ts';
import { farOf } from './drawing/panels.ts';
import { boxOf, furtherOut } from './drawing/signs.ts';
import { stepped } from './move/sight.ts';
import { levelAt, type View } from './move/view.ts';
import type { Box, PlacedArea, PlacedThing, Plan } from './plan/flat.ts';
import type { Wiring } from './plan/wiring.ts';

export type Spot = Hit | { type: 'area'; id: string };
type Shown = { plan: Plan; w: Wiring; light: (id: string) => Light };

const holds = (b: Box, x: number, y: number): boolean => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const smallest = (list: PlacedArea[]): PlacedArea | undefined => list.sort((a, b) => a.w * a.h - b.w * b.h)[0];

/** A finger counts as being on something from further away than a mouse does. */
export function spotAt({ plan, w, light }: Shown, view: View, x: number, y: number, touch: boolean): Spot | null {
  const [mx, my] = [(x - view.x) / view.k, (y - view.y) / view.k];
  const slack = (touch ? 13 : 6) / view.k;
  const shapes = shapesOf(plan, w);
  const level = levelAt(view.k);
  if (level === 'near') return hitAt(plan, shapes, mx, my, slack);
  const { hubs, groups, inside } = farOf(plan);
  const { signs, drawn } = furtherOut(plan, w, level, stepped(view.k), light);
  const pad = 4 / view.k;
  const on = (b: Box): boolean => holds({ x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad }, mx, my);
  // Gear in a room far out is too small for a finger, which gets the whole room.
  const gear = (t: PlacedThing): boolean => t.look !== 'row' && drawn.has(t.id) && !(level === 'far' && touch && inside.has(t.id));
  for (const t of plan.things.values()) if (gear(t) && on(t)) return { type: 'thing', id: t.id };
  if (level === 'mid' && !touch) { const row = hitAt(plan, shapes, mx, my, 0); if (row?.type === 'thing') return row; }
  // The words are part of what they name.
  const words = signs.find((s) => s.kind !== 'room' && s.kind !== 'section' && on(boxOf(s, view.k)));
  if (words) return { type: plan.things.has(words.id) && words.kind !== 'hub' ? 'thing' : 'area', id: words.id };
  const area = smallest((level === 'mid' ? plan.areas.filter((a) => a.kind === 'group') : [...hubs, ...groups]).filter((a) => holds(a, mx, my)));
  if (area) return { type: 'area', id: area.id };
  return hitAt(plan, shapes, mx, my, slack, false);
}

export const sameSpot = (a: Spot | null, b: Spot | null): boolean => a === b || (!!a && !!b && a.type === b.type && a.id === b.id);
