// Turns blocks inside blocks into one flat sheet: every thing at its place, and every lead in one piece from end to end.
import type { Arrangement, Block, Level, Look, Part, Point } from './parts.ts';
import type { Shape } from './sizes.ts';
import type { Role, Wiring } from './wiring.ts';

export type Box = { x: number; y: number; w: number; h: number };
export type PlacedThing = Box & { id: string; look: Look };
export type PlacedTape = Box & { leads: string[]; text: string };
export type PlacedHeading = { id: string; text: string; detail: string; x: number; y: number; w: number; level: Level; of: string[] };
export type PlacedArea = Box & { id: string; kind: 'hub' | 'group' | 'room'; of: string[] };
export type PlacedLead = {
  id: string;
  role: Role;
  /** From the end nearer the internet to the far end. */
  points: Point[];
  long: number;
  /** How far the internet has travelled by the time it gets to the start of this lead. */
  start: number;
};
export type Plan = {
  w: number;
  h: number;
  shape: Shape;
  /** How close together leads run, where they are closest. */
  pitch: number;
  things: Map<string, PlacedThing>;
  leads: Map<string, PlacedLead>;
  tapes: PlacedTape[];
  headings: PlacedHeading[];
  areas: PlacedArea[];
  rules: { x: number; y: number; w: number }[];
  arrangement: Arrangement;
};

export function flatten(world: Block, w: Wiring, arrangement: Arrangement, pitch: number, shape: Shape): Plan {
  const plan: Plan = { w: world.w, h: world.h, shape, pitch, things: new Map(), leads: new Map(), tapes: [], headings: [], areas: [], rules: [], arrangement };
  const pieces = new Map<string, Point[][]>();
  const todo: { block: Block; x: number; y: number }[] = [{ block: world, x: 0, y: 0 }];
  for (let i = 0; i < todo.length; i++) {
    const { block, x, y } = todo[i];
    for (const p of block.parts) put(p, x, y);
  }
  function put(p: Part, x: number, y: number): void {
    if (p.type === 'block') todo.push({ block: p.block, x: x + p.x, y: y + p.y });
    else if (p.type === 'thing') plan.things.set(p.id, { id: p.id, look: p.look, x: x + p.x, y: y + p.y, w: p.w, h: p.h });
    else if (p.type === 'heading') { const { type: _, ...rest } = p; plan.headings.push({ ...rest, x: x + p.x, y: y + p.y }); }
    else if (p.type === 'area') { const { type: _, ...rest } = p; plan.areas.push({ ...rest, x: x + p.x, y: y + p.y }); }
    else if (p.type === 'rule') plan.rules.push({ x: x + p.x, y: y + p.y, w: p.w });
    else if (p.type === 'tape') {
      const leads = [p.lead, ...(p.with ?? [])];
      const text = leads.map((id) => w.leads.get(id)).map((k) => k?.from.port || k?.to.port).filter(Boolean).join(', ');
      plan.tapes.push({ leads, text, x: x + p.x, y: y + p.y - TAPE_HIGH / 2, w: p.w, h: TAPE_HIGH });
    } else {
      const points = p.points.map(([a, b]): Point => [x + a, y + b]);
      const list = pieces.get(p.lead);
      if (list) list.push(points); else pieces.set(p.lead, [points]);
    }
  }
  for (const [id, lead] of w.leads) {
    const found = pieces.get(id);
    if (!found) continue;
    let points = tidy(joinUp(found));
    const near = plan.things.get(lead.from.thing);
    if (near && away(near, points[0]) > away(near, points[points.length - 1])) points = points.reverse();
    let long = 0;
    for (let i = 1; i < points.length; i++) long += Math.abs(points[i][0] - points[i - 1][0]) + Math.abs(points[i][1] - points[i - 1][1]);
    plan.leads.set(id, { id, role: lead.role, points, long, start: 0 });
  }
  setStarts(plan, w);
  return plan;
}
export const TAPE_HIGH = 17;

const same = (a: Point, b: Point): boolean => Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01;

/** Joins pieces that meet end to end. */
function joinUp(pieces: Point[][]): Point[] {
  const rest = pieces.slice(1);
  let line = pieces[0];
  for (let found = true; found && rest.length;) {
    found = false;
    for (let i = 0; i < rest.length; i++) {
      const p = rest[i];
      const [head, tail] = [line[0], line[line.length - 1]];
      const next = same(tail, p[0]) ? [...line, ...p.slice(1)] : same(tail, p[p.length - 1]) ? [...line, ...[...p].reverse().slice(1)]
        : same(head, p[p.length - 1]) ? [...p.slice(0, -1), ...line] : same(head, p[0]) ? [...[...p].reverse().slice(0, -1), ...line] : null;
      if (!next) continue;
      line = next;
      rest.splice(i, 1);
      found = true;
      break;
    }
  }
  return line;
}

/** Drops points that are not corners. */
function tidy(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const [a, b] = [out[out.length - 2], out[out.length - 1]];
    if (b && same(b, p)) continue;
    if (a && ((a[0] === b[0] && b[0] === p[0] && (b[1] - a[1]) * (p[1] - b[1]) >= 0) || (a[1] === b[1] && b[1] === p[1] && (b[0] - a[0]) * (p[0] - b[0]) >= 0))) out[out.length - 1] = p; else out.push(p);
  }
  return out;
}

const away = (b: Box, [x, y]: Point): number => Math.max(b.x - x, x - b.x - b.w, 0) + Math.max(b.y - y, y - b.y - b.h, 0);

/** Works out how far along the wires everything is from the internet, so light can leave each switch in step. */
function setStarts(plan: Plan, w: Wiring): void {
  const reached = new Map<string, number>();
  const queue = [...w.things.values()].filter((t) => t.kind === 'internet').map((t) => t.id);
  for (const id of queue) reached.set(id, 0);
  for (let i = 0; i < queue.length; i++) {
    const at = reached.get(queue[i]) as number;
    for (const x of w.leadsOf.get(queue[i]) ?? []) {
      const lead = w.leads.get(x);
      const placed = plan.leads.get(x);
      if (!lead || !placed || lead.from.thing !== queue[i]) continue;
      placed.start = at;
      if (reached.has(lead.to.thing)) continue;
      reached.set(lead.to.thing, at + placed.long);
      queue.push(lead.to.thing);
    }
  }
}
