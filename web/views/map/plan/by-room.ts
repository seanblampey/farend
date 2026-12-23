// The other way to see the map: a frame for each room, with the room the internet comes in at the top and the rooms it feeds underneath.
import { cutRows, hubBlock, leadOf, tapeFor, thing, under, type Making, type More } from './blocks.ts';
import { layField, passing, riserOrder, type Top } from './field.ts';
import { heightOf, pack } from './pack.ts';
import { at, type Block, type Part } from './parts.ts';
import { pitchFor } from './sizes.ts';
import { systemBlock } from './trunk.ts';
import type { Wiring } from './wiring.ts';

const TITLE = 46;
const EDGE = 16;
/** Frames keep things apart by themselves, so they can stand closer together than bare columns. */
const GUTTER = 24;
/** Rooms fed from different gear stand side by side, up to this many. */
const MOST_FEEDERS = 4;

export type Rooms = {
  /** Rooms the internet comes in to, each with every room below it. */
  main: Block[];
  /** Rooms with nothing in them that has a recorded way to the internet. */
  apart: Block[];
  things: string[];
};

export function roomBlocks(all: Making): Rooms {
  const { w, z } = all;
  // Outwards from the internet, so a room always hangs from one that was reached before it.
  const order = [...w.roots, ...w.islands];
  for (let i = 0; i < order.length; i++) order.push(...thing(w, order[i]).kids);
  const roomOf = new Map<string, string>();
  const above = new Map<string, string | null>();
  /** The gear in the room above that each room hangs from. */
  const feeder = new Map<string, string>();
  for (const id of order) {
    const { up, room } = thing(w, id);
    // A computer that plugs in through a desk phone is drawn with the phone.
    const here = up && !thing(w, up.id).plate ? roomOf.get(up.id) as string : room;
    roomOf.set(id, here);
    if (above.has(here)) continue;
    above.set(here, up ? roomOf.get(up.id) as string : null);
    if (up) feeder.set(here, up.id);
  }
  const place = new Map(inTurn(w, [...w.roots, ...w.islands]).map((id, i) => [id, i]));
  for (const id of w.loose) roomOf.set(id, thing(w, id).room);
  const m: Making = { ...all, byRoom: true, kidsOf: (id) => thing(w, id).kids.filter((k) => roomOf.get(k) === roomOf.get(id)) };
  const isIn = new Map<string, string[]>();
  for (const id of [...order, ...w.loose]) { const list = isIn.get(roomOf.get(id) as string); if (list) list.push(id); else isIn.set(roomOf.get(id) as string, [id]); }
  const drawn = new Set<string>();

  const blockFor = (room: string): Block => {
    const things = isIn.get(room) as string[];
    const inside = new Set(things);
    const tall = z.shape === 'tall';
    // In the order of the gear they hang from, so their leads don't have to cross.
    const turn = (r: string): number => (place.get(feeder.get(r) as string) as number) * (tall ? -1 : 1);
    const hung = w.rooms.filter((r) => above.get(r.id) === room).map((r) => r.id).sort((a, b) => turn(a) - turn(b));
    const feeders = new Set(hung.map((r) => feeder.get(r)));
    const below = hung.map((r) => ({ ...blockFor(r), from: feeders.size > MOST_FEEDERS ? '' : feeder.get(r) }));
    const pitch = pitchFor(z, Math.max(1, ...things.map((id) => w.leadsOf.get(id)?.length ?? 0)));
    const nested = above.get(room) != null;
    const key = `rooms/${room}`;
    const gap = z.gap + 6;
    // About how big this room will be, to know how much width there is to fill underneath.
    const draft = below.length ? contents(m, room, things, [], new Set(drawn), roomOf, 0) : null;
    const stacks = pack(below, { gap, gutter: GUTTER, pitch, aspect: nested ? 1.15 : z.aspect, above: TITLE + (draft?.h ?? 0) + 80, least: (draft?.w ?? 0) + 2 * EDGE, low: true, most: tall ? 1 : undefined, keep: m.keep[key] });
    if (below.length) m.now[key] = stacks.map((s) => s.map((b) => b.key));
    stacks.forEach(sameWidth);
    // Leads to the rooms underneath leave through the bottom of the frame, in the order the rooms stand in.
    const down = riserOrder(stacks, gap).filter((lead, i, list) => list.indexOf(lead) === i && isOne(stacks, lead) && [leadOf(w, lead).from.thing, leadOf(w, lead).to.thing].some((id) => inside.has(id)));
    const box = frame(m, room, contents(m, room, things, down, drawn, roomOf, Math.max(0, ...stacks.map((s) => heightOf(s, gap)))), things, pitch);
    if (!below.length) return box;
    const exits = box.through ?? new Map<string, number>();
    const top: Top = { from: 0, to: box.w, y: 0, leads: down, fixed: exits };
    const laid = layField({ pitch, gap, gutter: GUTTER, tops: [top], stacks, indent: 0, fit: { aspect: tall ? 0.01 : z.aspect, above: box.h, was: m.keep[`shift/${key}`] } });
    m.now[`shift/${key}`] = laid.shifts;
    // Nearly as wide as the rooms underneath: make it line up with them.
    if (box.w > laid.w * 0.7) widen(box, laid.w);
    return { ...under({ ...box, through: undefined }, laid), through: undefined };
  };

  const roots = w.rooms.filter((r) => above.has(r.id) && above.get(r.id) === null).map((r) => r.id).sort((a, b) => order.indexOf((isIn.get(a) as string[])[0]) - order.indexOf((isIn.get(b) as string[])[0]));
  const online = new Set(w.roots);
  const isMain = (room: string): boolean => (isIn.get(room) as string[]).some((id) => online.has(id));
  const idle = w.rooms.filter((r) => isIn.has(r.id) && !above.has(r.id)).map((r) => r.id);
  const main = roots.filter(isMain).map(blockFor);
  const apart: Rooms = { main, apart: [], things: [] };
  for (const room of [...roots.filter((r) => !isMain(r)), ...idle]) {
    const block = blockFor(room);
    // A cable to a room that is on the internet's side keeps it with the rest, even with no recorded way out of its own.
    if (block.docks.length) main.push(block); else { apart.apart.push(block); apart.things.push(...isIn.get(room) as string[]); }
  }
  return apart;
}

/** Everything outwards from some things, each followed by all that hangs off it. */
function inTurn(w: Wiring, from: string[]): string[] {
  const out: string[] = [];
  const todo = [...from].reverse();
  for (let id = todo.pop(); id != null; id = todo.pop()) { out.push(id); todo.push(...[...thing(w, id).kids].reverse()); }
  return out;
}

/** Does this lead come in to only one of these? */
const isOne = (stacks: Block[][], lead: string): boolean => stacks.flat().reduce((n, b) => n + b.docks.filter((d) => d.lead === lead).length, 0) === 1;

/** What is in one room, before the frame goes round it. */
function contents(all: Making, room: string, things: string[], down: string[], drawn: Set<string>, roomOf: Map<string, string>, below: number): Block {
  const m: Making = { ...all, down: new Map(down.map((lead, i) => [lead, i])) };
  const { w, z } = m;
  const loose = new Set(w.loose);
  // What nothing else in this room holds up.
  const first = things.filter((id) => { const { up } = thing(w, id); return !loose.has(id) && (!up || roomOf.get(up.id) !== room); });
  const roots = first.filter((id) => w.roots.includes(id));
  const plates = first.filter((id) => thing(w, id).plate && !roots.includes(id));
  const rows = first.filter((id) => !thing(w, id).plate);
  const feeders = [...new Set(rows.map((id) => thing(w, id).up?.id as string))];
  const tape = tapeFor(m, rows);
  const lists = feeders.flatMap((from) => cutRows(m, `${room}/from/${from}`, feeders.length > 1 ? `From ${thing(w, from).name}` : '', rows.filter((id) => thing(w, id).up?.id === from), tape));
  const lead = [...plates].sort((a, b) => (w.leadsOf.get(b)?.length ?? 0) - (w.leadsOf.get(a)?.length ?? 0))[0];
  const main = roots[0] ?? lead;
  const idle = things.filter((id) => loose.has(id));
  const idleRows = idle.filter((id) => !thing(w, id).plate);
  // Set in by as much as the list it stands under, so the names line up.
  const inset = main ? tapeFor(m, m.kidsOf(main).filter((id) => !thing(w, id).plate)) : tape;
  const spare = [...idle.filter((id) => thing(w, id).plate).map((id) => hubBlock(m, id)), ...(idleRows.length ? cutRows(m, `${room}/loose`, first.length ? 'No cable recorded' : '', idleRows, inset) : [])];
  const others: Block[] = [];
  const more: More = { blocks: others, through: down, below };
  if (roots.length) {
    // A backup way in may be drawn as part of another, so the first is drawn before asking what is left.
    drawn.add(main);
    const rest = roots.slice(1);
    const taken = new Set(drawn);
    systemBlock(m, main, taken);
    // One of these may turn out to back up another of them, and then it is drawn already.
    for (const id of rest) if (!taken.has(id) && !drawn.has(id)) others.push(systemBlock(m, id, drawn));
  }
  others.push(...plates.filter((id) => id !== main).map((id) => hubBlock(m, id)), ...lists, ...spare);
  if (roots.length) return systemBlock(m, main, drawn, more);
  if (main) return hubBlock(m, main, more);
  const stacks = pack(others, { gap: z.gap, gutter: z.gutter, pitch: z.pitch, aspect: z.shape === 'tall' ? 0.01 : 1.15, above: TITLE, most: z.shape === 'tall' ? 1 : undefined });
  const laid = layField({ pitch: z.pitch, gap: z.gap, gutter: z.gutter, tops: [], stacks, indent: 0, through: passing(stacks, down, () => 0) });
  return { key: '', w: laid.w, h: laid.h, docks: laid.docks, parts: laid.parts, through: laid.through };
}

/** Frames that stand one above the other line up on both sides. */
function sameWidth(stack: Block[]): void {
  const wide = Math.max(...stack.map((b) => (b.parts[0] as Frame).w));
  for (const b of stack) widen(b, wide);
}
/** The frame is the first part of every room. */
type Frame = Extract<Part, { type: 'area' }>;
function widen(room: Block, to: number): void {
  const line = room.parts[0] as Frame;
  room.parts[0] = { ...line, w: Math.max(line.w, to) };
  room.w = Math.max(room.w, to);
}

/** A room: its name, and a line round everything in it. */
function frame(m: Making, room: string, inner: Block, of: string[], pitch: number): Block {
  const name = m.w.rooms.find((r) => r.id === room)?.name ?? '';
  // Whole steps, so leads line up on both sides of the frame.
  const left = Math.round(EDGE / pitch) * pitch;
  const w = Math.max(left + inner.w + EDGE, name.length * 8.6 + 2 * EDGE);
  const h = TITLE + inner.h + EDGE;
  const parts: Part[] = [
    { type: 'area', id: room, kind: 'room', x: 0, y: 0, w, h, of },
    { type: 'heading', id: `room/${room}`, text: name, detail: '', x: left, y: 8, w: w - left - EDGE, level: 2, of },
    at(inner, left, TITLE),
  ];
  for (const d of inner.docks) parts.push({ type: 'run', lead: d.lead, points: [[0, TITLE + d.y], [left, TITLE + d.y]] });
  const through = new Map([...(inner.through ?? [])].map(([lead, x]) => [lead, left + x]));
  for (const [lead, x] of through) parts.push({ type: 'run', lead, points: [[x, TITLE + inner.h], [x, h]] });
  return { key: `room/${room}`, w, h, docks: inner.docks.map((d) => ({ ...d, y: TITLE + d.y })), parts, through };
}
