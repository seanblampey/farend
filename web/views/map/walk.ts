// Walking the map with the arrow keys: left goes back towards the internet, right goes on to what hangs off it, up and down go along the list.
import type { Plan } from './plan/flat.ts';
import type { Thing, Wiring } from './plan/wiring.ts';

export type Way = 'left' | 'right' | 'up' | 'down' | 'home' | 'end';

/** Everything in reading order: the internet, what it comes in to, and whatever hangs off each thing straight after it, in the order it stands on the map. */
export const readingOrder = (w: Wiring, plan: Plan): string[] => outwards(w, plan, startsInOrder(w, plan));
/** These and whatever hangs off each, straight after it. */
export function outwards(w: Wiring, plan: Plan, from: string[]): string[] {
  const out: string[] = [];
  const todo = [...from].reverse();
  for (let id = todo.pop(); id != null; id = todo.pop()) { out.push(id); todo.push(...kidsInOrder(w, plan, id).reverse()); }
  return out;
}

const thingAt = (w: Wiring, id: string): Thing => w.things.get(id) as Thing;

/** Down one column, then on to the next. */
function byPlace(plan: Plan) {
  return (a: string, b: string): number => {
    const [p, q] = [plan.things.get(a), plan.things.get(b)];
    if (!p || !q) return 0;
    return p.x < q.x + q.w && q.x < p.x + p.w ? p.y - q.y : p.x - q.x;
  };
}

/** What hangs off something, in the order it stands on the map. */
export function kidsInOrder(w: Wiring, plan: Plan, id: string): string[] {
  const t = thingAt(w, id);
  if (t.kind === 'internet') return (w.leadsOf.get(id) ?? []).map((x) => w.leads.get(x)?.to.thing as string).filter((x) => !thingAt(w, x).up && firstWayIn(w, x) === id);
  return [...t.kids].sort(byPlace(plan));
}

const firstWayIn = (w: Wiring, id: string): string | null => (w.leadsOf.get(id) ?? []).map((x) => w.leads.get(x)?.from.thing as string).find((x) => thingAt(w, x).kind === 'internet') ?? null;

/** Where the internet comes in, then everything with no recorded way to it. */
export function startsInOrder(w: Wiring, plan: Plan): string[] {
  const ways = [...w.things.values()].filter((t) => t.kind === 'internet').map((t) => t.id);
  const online = [...ways, ...w.roots.filter((id) => !firstWayIn(w, id))].sort((a, b) => (plan.things.get(a)?.y ?? 0) - (plan.things.get(b)?.y ?? 0));
  return [...online, ...[...w.islands, ...w.loose].sort(byPlace(plan))];
}

export function step(w: Wiring, plan: Plan, from: string, way: Way): string {
  const starts = startsInOrder(w, plan);
  if (!w.things.has(from)) return starts[0];
  if (way === 'home') return starts[0];
  if (way === 'end') return readingOrder(w, plan).at(-1) ?? from;
  const t = thingAt(w, from);
  const above = t.up?.id ?? (t.kind === 'internet' ? null : firstWayIn(w, from));
  const kids = kidsInOrder(w, plan, from);
  if (way === 'left') return above ?? from;
  if (way === 'right') return kids[0] ?? toTheRight(plan, from) ?? from;
  // A computer behind a desk phone is a line in the same list as the phone.
  const list = (id: string | null): string[] => (id ? kidsInOrder(w, plan, id) : starts).flatMap((k) => (thingAt(w, k).plate || thingAt(w, k).kind === 'internet' ? [k] : [k, ...kidsInOrder(w, plan, k)]));
  const host = above && !thingAt(w, above).plate && thingAt(w, above).kind !== 'internet' ? thingAt(w, above).up?.id ?? null : above;
  const all = list(host);
  const next = all[all.indexOf(from) + (way === 'down' ? 1 : -1)];
  return next ?? (way === 'down' ? kids[0] : above) ?? from;
}

/** The nearest thing further along on about the same line. */
function toTheRight(plan: Plan, from: string): string | null {
  const a = plan.things.get(from);
  if (!a) return null;
  let best: { id: string; far: number } | null = null;
  for (const b of plan.things.values()) {
    if (b.x < a.x + a.w) continue;
    const far = b.x - a.x - a.w + 3 * Math.abs(b.y + b.h / 2 - a.y - a.h / 2);
    if (!best || far < best.far) best = { id: b.id, far };
  }
  return best && best.id;
}
