// Lays the leads between a piece of gear and everything hanging under it: along a tray, then down a riser beside each stack.
//
//   [ switch ]           leads leave the bottom edge,
//    ||||||||            run along the tray, each on a line of its own,
//   ==========           then turn down the riser of the stack they belong to
//   ||[a]  ||[c]         and right, into the thing they are plugged into.
//   |-[b]  |-[d]
//
// Leads are put in order from the far end back to the plug, so the ones that make up the tree never cross each other.
// Second ways round are slotted in wherever they cross the least.
import { clashes, putInOrder, type Lane } from './lanes.ts';
import type { Block, Dock, Part, Point } from './parts.ts';
import { settle } from './settle.ts';

/** Something leads leave from the bottom of. */
export type Top = {
  /** The stretch of its bottom edge that leads can leave from. */
  from: number;
  to: number;
  /** That edge, measured from the top of the field: 0 or less. */
  y: number;
  leads: string[];
  /** Where each one leaves, when that is already settled. */
  fixed?: Map<string, number>;
  /** How far right the last one may move to line up with what hangs under it. */
  give?: number;
};

export type Field = {
  pitch: number;
  /** Between blocks in a stack, and between stacks. */
  gap: number;
  gutter: number;
  /** Left to right. */
  tops: Top[];
  stacks: Block[][];
  /** Leads that carry on out of the bottom, in order, and the stack whose left side each one goes down. */
  through?: Map<string, number>;
  /** Where the first riser starts. */
  indent: number;
  /** Slide everything right to sit under this point, as long as it stays inside `most`. */
  under?: { x: number; most: number };
  /** Shift stacks sideways to stand right under what they hang from, when that makes the whole map a better shape. `above` is the height already taken. */
  fit?: { aspect: number; above: number; /** What was shifted last time. */ was?: Shifts };
};

/** Which stacks were pushed along, then how far the last top moved: kept with the rest of the arrangement. */
export type Shifts = string[][];

export type Laid = {
  w: number;
  h: number;
  docks: Dock[];
  /** Where each lead that carries on comes out of the bottom. */
  through: Map<string, number>;
  /** How far the last top moved. */
  moved: number;
  shifts: Shifts;
  parts: Part[];
  /** Lower is better: size, shape and how far leads have to run sideways. For choosing between two ways of laying out the same things. */
  cost: number;
};

const OVER_LANES = 13;
const UNDER_LANES = 16;
/** From the last lead in a riser to what it turns into. */
const RISER_PAD = 11;

/** How wide a riser is with this many leads in it. */
export const riserWidth = (leads: number, pitch: number): number => (leads ? (leads - 1) * pitch + RISER_PAD : 0);

/** One end of a lead, as far as this field can see. */
type Spot =
  | { kind: 'top'; x: number; y: number }
  | { kind: 'dock'; stack: number; x: number; y: number }
  | { kind: 'through'; stack: number; x: number }
  | { kind: 'out'; x: number };

/** What each lead touches in a field. */
export type Ends = {
  docks: Map<string, { stack: number; y: number }[]>;
  tops: Map<string, number[]>;
  through: Map<string, number>;
  /** The height of each stack. */
  heights: number[];
  /** The leads in each riser, left to right. */
  risers: string[][];
};

export const push = <K, V>(map: Map<K, V[]>, key: K, value: V): void => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]); };

function findEnds(f: Field): Ends {
  const docks: Ends['docks'] = new Map();
  const heights = f.stacks.map((stack, s) => {
    let y = 0;
    for (const b of stack) { for (const d of b.docks) push(docks, d.lead, { stack: s, y: y + d.y }); y += b.h + f.gap; }
    return Math.max(0, y - f.gap);
  });
  const tops: Ends['tops'] = new Map();
  f.tops.forEach((t, i) => { for (const lead of t.leads) push(tops, lead, i); });
  const through = f.through ?? new Map<string, number>();
  // The lead that goes furthest down is furthest left, so none has to cross another to turn in.
  const risers: { lead: string; low: number }[][] = f.stacks.map(() => []);
  if (through.size && !risers.length) risers.push([]);
  for (const [lead, spots] of docks) for (const s of new Set(spots.map((d) => d.stack))) {
    if (s === 0 && spots.length === 1 && !tops.has(lead) && !through.has(lead)) continue; // straight out: the left edge is right there
    if (s === through.get(lead)) continue; // already on its way down this riser
    risers[s].push({ lead, low: Math.max(...spots.filter((d) => d.stack === s).map((d) => d.y)) });
  }
  const order = risers.map((r, s) => [...[...through].filter(([, stack]) => stack === s).map(([lead]) => lead), ...r.sort((a, b) => b.low - a.low).map((t) => t.lead)]);
  return { docks, tops, through, heights, risers: order };
}

/** Leads that only pass by go down beside the stack they come out of, or else beside the one given. */
export const passing = (stacks: Block[][], leads: string[], beside: (lead: string) => number): Map<string, number> => new Map(leads.map((lead) => {
  const own = stacks.findIndex((stack) => stack.some((b) => b.docks.some((d) => d.lead === lead)));
  return [lead, own < 0 ? Math.max(0, beside(lead)) : own];
}));

/** The leads into some stacks from outside, in the order they stand side by side in the risers. */
export function riserOrder(stacks: Block[][], gap: number): string[] {
  return findEnds({ pitch: 1, gap, gutter: 0, tops: [{ from: 0, to: 0, y: 0, leads: stacks.flatMap((s) => s.flatMap((b) => b.docks.map((d) => d.lead))) }], stacks, indent: 0 }).risers.flat();
}

export function layField(f: Field, off = new Set<number>()): Laid {
  const { pitch } = f;
  const ends = findEnds(f);
  const { place, exits, moved, shifts, cost } = settle(f, ends, off);

  const spots = new Map<string, Spot[]>();
  for (const [lead, all] of ends.docks) for (const d of all) push(spots, lead, { kind: 'dock', stack: d.stack, y: d.y, x: place.track[d.stack].get(lead) ?? 0 });
  for (const [lead, stack] of ends.through) push(spots, lead, { kind: 'through', stack, x: place.track[stack].get(lead) as number });
  f.tops.forEach((t, i) => { for (const lead of t.leads) push(spots, lead, { kind: 'top', x: exits[i].get(lead) as number, y: t.y }); });
  const joins = [...spots].map(([lead, s]) => ({ lead, ends: s.length > 1 ? s : [...s, { kind: 'out', x: 0 } as const] }));

  const lanes = putInOrder(joins.flatMap(({ lead, ends: [a, b] }) => laneFor(lead, a, b)), pitch);
  const wrong = clashes(lanes).flatMap((p) => place.track.flatMap((track, s) => (!off.has(s) && p.downs.includes(track.get(p.lead) ?? NaN) ? [s] : [])));
  if (wrong.length) return layField(f, new Set([...off, ...wrong]));
  const laneY = new Map(lanes.map((x) => [x.lead, OVER_LANES + x.level * pitch]));
  // Each stack comes up as high as the leads passing over it allow.
  const fed = f.tops.some((t) => t.leads.length);
  const straightOut = joins.some(({ lead, ends: [, b] }) => b.kind === 'out' && !laneY.has(lead));
  const top = ends.risers.map((_, s) => {
    const left = s || !straightOut ? place.left[s] : 0;
    const over = lanes.filter((x) => x.l < place.right[s] + pitch && x.r > left - pitch);
    return over.length ? OVER_LANES + Math.max(...over.map((x) => x.level)) * pitch + UNDER_LANES : fed ? UNDER_LANES : 0;
  });
  const h = Math.max(0, ...top.map((y, s) => y + (ends.heights[s] ?? 0)), ...lanes.map((x) => OVER_LANES + (x.level + 1) * pitch));

  const parts: Part[] = [];
  const docks: Dock[] = [];
  for (const { lead, ends: [a, b] } of joins) {
    const y = laneY.get(lead);
    if (a.kind === 'dock' && b.kind === 'out' && y == null) {
      parts.push({ type: 'run', lead, points: [[place.content[0], top[0] + a.y], [0, top[0] + a.y]] });
      docks.push({ lead, y: top[0] + a.y });
      continue;
    }
    const turn = (x: number): Point[] => (y == null ? [] : [[x, y]]);
    const half = (e: Spot): Point[] => {
      if (e.kind === 'out') return turn(0);
      if (e.kind === 'top') return [[e.x, e.y], ...turn(e.x)];
      if (e.kind === 'through') return [[e.x, h], ...turn(e.x)];
      return [[place.content[e.stack], top[e.stack] + e.y], [e.x, top[e.stack] + e.y], ...turn(e.x)];
    };
    if (b.kind === 'out') docks.push({ lead, y: y as number });
    parts.push({ type: 'run', lead, points: [...half(a), ...half(b).reverse()] });
  }
  f.stacks.forEach((stack, s) => {
    let y = top[s];
    for (const block of stack) { parts.push({ type: 'block', block, x: place.content[s], y }); y += block.h + f.gap; }
  });
  const through = new Map([...ends.through].map(([lead, stack]) => [lead, place.track[stack].get(lead) as number]));
  return { w: place.right.at(-1) ?? 0, h, docks, through, moved, shifts, parts, cost };
}

/** The stretch of tray a lead needs, or none when it can go straight. */
function laneFor(lead: string, a: Spot, b: Spot): Lane[] {
  const below = (e: Spot): e is Extract<Spot, { stack: number }> => e.kind === 'dock' || e.kind === 'through';
  if (below(a) && below(b) && a.stack === b.stack) return [];
  if (a.kind === 'dock' && a.stack === 0 && b.kind === 'out') return [];
  if ((a.kind === 'top') !== (b.kind === 'top') && (below(a) || below(b)) && a.x === b.x) return [];
  const xs = (test: (e: Spot) => boolean): number[] => [a, b].filter(test).map((e) => e.x);
  return [{ lead, l: Math.min(a.x, b.x), r: Math.max(a.x, b.x), ups: xs((e) => e.kind === 'top'), downs: xs(below), level: 0 }];
}
