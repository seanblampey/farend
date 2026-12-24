// Puts cables in order along the way they are followed, and along the way the internet travels, so light can run down one
// cable and carry on into the next.
import type { Cable, CableEnd } from '../../shared/schema.ts';

/** Where one cable sits along a followed run, in millimetres. `way` is 1 when the run goes from its end a to its end b. */
export type Stretch = { start: number; length: number; way: 1 | -1 };
export type Walk = { cables: Map<string, Stretch>; /** How far along each device is reached. */ devices: Map<string, number>; total: number };

/** What crossing a piece of equipment counts for, so light seems to pass through it. */
const ACROSS = 70;
const spot = (e: CableEnd): string => (e.type === 'port' ? `device ${e.deviceId}` : `${e.type} ${e.text}`);

/** Lays the cables of a run end to end, starting from the open end of the first one. Branches start where they leave the run. */
export function walkRun(cables: Cable[], lengthOf: (cableId: string) => number): Walk {
  const out: Walk = { cables: new Map(), devices: new Map(), total: 0 };
  const reached = new Map<string, number>();
  const arrive = (e: CableEnd, at: number): void => {
    if (!reached.has(spot(e))) reached.set(spot(e), at);
    if (e.type === 'port' && !out.devices.has(e.deviceId)) out.devices.set(e.deviceId, at);
  };
  const left = [...cables];
  while (left.length) {
    let i = left.findIndex((c) => reached.has(spot(c.a)) || reached.has(spot(c.b)));
    let way: 1 | -1 = 1;
    if (i < 0) {
      // Start at whichever end leads nowhere else.
      i = 0;
      const others = new Set(left.slice(1).flatMap((c) => [spot(c.a), spot(c.b)]));
      if (others.has(spot(left[0].a)) && !others.has(spot(left[0].b))) way = -1;
      arrive(way === 1 ? left[0].a : left[0].b, 0);
    } else if (!reached.has(spot(left[i].a))) way = -1;
    const [c] = left.splice(i, 1);
    const [near, far] = way === 1 ? [c.a, c.b] : [c.b, c.a];
    const from = reached.get(spot(near)) ?? 0;
    const start = from > 0 ? from + ACROSS : 0;
    const length = lengthOf(c.id);
    out.cables.set(c.id, { start, length, way });
    arrive(far, start + length);
    out.total = Math.max(out.total, start + length);
  }
  return out;
}

/** How far each cable is from where the internet comes in. `flow` says which end that is, as in shared/trace.ts. */
export function fromInternet(cables: Cable[], flow: Map<string, 1 | -1>, lengthOf: (cableId: string) => number): Map<string, number> {
  // Panel jacks only join their own two cables, so ports are told apart; equipment joins everything plugged into it.
  const seen = new Map<string, Set<string>>();
  for (const c of cables) for (const e of [c.a, c.b]) if (e.type === 'port') (seen.get(e.deviceId) ?? seen.set(e.deviceId, new Set()).get(e.deviceId)!).add(e.side);
  const isThrough = (e: CableEnd): boolean => e.type === 'port' && seen.get(e.deviceId)?.has('back') === true;
  const key = (e: CableEnd): string => (e.type === 'port' && isThrough(e) ? `${spot(e)} ${e.portId}` : spot(e));
  const leaving = new Map<string, Cable[]>();
  const ends = new Map<string, [CableEnd, CableEnd]>();
  const fed = new Set<string>();
  for (const c of cables) {
    const f = flow.get(c.id);
    if (!f) continue;
    const [near, far] = f === 1 ? [c.a, c.b] : [c.b, c.a];
    ends.set(c.id, [near, far]);
    fed.add(key(far));
    const list = leaving.get(key(near));
    if (list) list.push(c); else leaving.set(key(near), [c]);
  }
  const out = new Map<string, number>();
  const queue: [string, number][] = [...leaving.keys()].filter((k) => !fed.has(k)).map((k) => [k, 0]);
  const done = new Set<string>();
  for (const [at, far] of queue) {
    if (done.has(at)) continue;
    done.add(at);
    for (const c of leaving.get(at) ?? []) {
      if (out.has(c.id)) continue;
      const from = far ? far + ACROSS : 0;
      out.set(c.id, from);
      queue.push([key(ends.get(c.id)![1]), from + lengthOf(c.id)]);
    }
  }
  for (const id of ends.keys()) if (!out.has(id)) out.set(id, 0);
  return out;
}
