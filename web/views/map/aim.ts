// Which part of the map to bring into sight for something: all of its way back if there is room for that, or else as much of it as there is.
import { shapesOf, type Hit } from './drawing/lines.ts';
import type { Follow, Stops } from './follow.ts';
import type { Box, Plan } from './plan/flat.ts';
import type { Wiring } from './plan/wiring.ts';

/** One box around all of these. */
export function around(boxes: (Box | undefined)[]): Box | null {
  const real = boxes.filter((b): b is Box => !!b);
  if (!real.length) return null;
  const [x, y] = [Math.min(...real.map((b) => b.x)), Math.min(...real.map((b) => b.y))];
  return { x, y, w: Math.max(...real.map((b) => b.x + b.w)) - x, h: Math.max(...real.map((b) => b.y + b.h)) - y };
}

const apart = (a: Box, b: Box): number => Math.hypot(Math.max(0, b.x - a.x - a.w, a.x - b.x - b.w), Math.max(0, b.y - a.y - a.h, a.y - b.y - b.h));
/** Something with everything it takes down, then with fewer and fewer of the nearest, so that as much of the answer is shown as there is room for. */
function withNearest(own: Box, lost: Box[]): Box[] {
  const near = [...lost].sort((a, b) => apart(own, a) - apart(own, b));
  const out: Box[] = [];
  for (let n = near.length; n > 0; n = Math.floor(n * 0.8)) out.push(around([own, ...near.slice(0, n)]) as Box);
  return out;
}

/** Best first. The last is the least worth showing: the thing itself, or the far end of a cable. */
export function boxesFor(plan: Plan, w: Wiring, hit: Hit | null, follow: Follow, stops: Stops | null = null): Box[] {
  const { target, reach } = shapesOf(plan, w);
  const box = (things: string[], leads: string[]): Box | null => around([...things.map((id) => target.get(id)), ...leads.map((id) => reach.get(id))]);
  const lead = hit && w.leads.get(hit.type === 'lead' ? hit.id : w.things.get(hit.id)?.up?.lead ?? '');
  const self = hit?.type === 'lead' ? lead?.to.thing : hit?.id;
  const own = self ? box([self], []) : null;
  if (stops?.things.size && own) return [...withNearest(own, [...stops.things].flatMap((id) => target.get(id) ?? [])), own];
  return [
    box(follow.things, follow.leads),
    lead ? box([lead.to.thing, lead.from.thing], [lead.id]) : null,
    own,
  ].filter((b): b is Box => !!b);
}
