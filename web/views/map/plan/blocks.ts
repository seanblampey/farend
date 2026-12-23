// The two kinds of block on the map: a list of things in one room, and a switch with everything that hangs off it.
import { layField, passing, type Laid } from './field.ts';
import { pack } from './pack.ts';
import { at, type Arrangement, type Block, type Dock, type Part } from './parts.ts';
import { pitchFor, rowWidth, TAPE_GAP, tapeWidth, titleWidth, type Sizes } from './sizes.ts';
import type { Lead, Thing, Wiring } from './wiring.ts';

export type Making = {
  w: Wiring;
  z: Sizes;
  /** How things were arranged last time, and how they are arranged now. */
  keep: Arrangement;
  now: Arrangement;
  /** Is `id` the same as `top`, or somewhere under it? */
  under: (id: string, top: string) => boolean;
  /** What is drawn hanging off a piece of gear. By room, that is only what shares its room. */
  kidsOf: (id: string) => string[];
  /** Lists are headed with the name of their room, unless a frame around them already says it. */
  byRoom: boolean;
  /** Leads that carry on down to other rooms, from left to right. */
  down: Map<string, number>;
};

export function making(w: Wiring, z: Sizes, keep: Arrangement): Making {
  // Number everything on the way in and on the way out, so 'is this under that' is two comparisons.
  const first = new Map<string, number>();
  const last = new Map<string, number>();
  let n = 0;
  for (const root of [...w.roots, ...w.islands, ...w.loose]) {
    const path: { id: string; next: number }[] = [{ id: root, next: 0 }];
    first.set(root, n++);
    for (let step = path.at(-1); step; step = path.at(-1)) {
      const kid = thing(w, step.id).kids[step.next++];
      if (kid) { first.set(kid, n++); path.push({ id: kid, next: 0 }); } else { last.set(step.id, n); path.pop(); }
    }
  }
  return {
    w, z, keep, now: {}, kidsOf: (id) => thing(w, id).kids, byRoom: false, down: new Map(),
    under: (id, top) => { const a = first.get(id); return a != null && a >= (first.get(top) as number) && a < (last.get(top) as number); },
  };
}

export const thing = (w: Wiring, id: string): Thing => w.things.get(id) as Thing;
export const leadOf = (w: Wiring, id: string): Lead => w.leads.get(id) as Lead;
export const farSide = (lead: Lead, id: string): string => (lead.from.thing === id ? lead.to.thing : lead.from.thing);
/** What the tape at one end of a lead says: the port at the other end. */
export const tapeText = (lead: Lead, at: string): string => (lead.from.thing === at ? lead.to : lead.from).port;

/** Leads that come into a thing from outside what hangs off it, the one from the internet's side first. */
export function comingIn(m: Making, id: string): string[] {
  const feed = thing(m.w, id).up?.lead;
  return (m.w.leadsOf.get(id) ?? []).filter((x) => !m.under(farSide(leadOf(m.w, x), id), id)).sort((a, b) => (a === feed ? -1 : b === feed ? 1 : a.localeCompare(b)));
}
/** Leads to whatever hangs off it. */
export const goingOut = (m: Making, id: string): string[] => (m.w.leadsOf.get(id) ?? []).filter((x) => m.under(farSide(leadOf(m.w, x), id), id));

export const tapeFor = (m: Making, ids: string[]): number => Math.max(0, ...ids.flatMap((id) => comingIn(m, id).map((x) => tapeWidth(tapeText(leadOf(m.w, x), id)))));

export const PLATE_EDGE = 14;
/** Wide enough for its name and for every lead, and for the ones that drop straight down to keep clear of the ones that turn off. */
export const plateWidth = (z: Sizes, name: string, leads = 0): number => Math.max(titleWidth(z, name), Math.ceil((leads + 3) * pitchFor(z, leads) + 2 * PLATE_EDGE));
export const plateHeight = (z: Sizes, docks: number): number => Math.max(z.plateHigh, z.line + (docks - 1) * z.dock + 17);

/* ------------------------------------------------------------------ rows */

/** Where a row's icon sits, for a cable that leaves from under it. */
const ICON_MIDDLE = 26;
const MOST_ROWS = 24;

/** Things at the ends of leads, under the name of the room they are in. */
export function rowsBlock(m: Making, key: string, title: string, detail: string, ids: string[], tape: number): Block {
  const { z, w } = m;
  const inset = tape ? tape + TAPE_GAP : 0;
  const parts: Part[] = [];
  const docks: Dock[] = [];
  /** Where the tape goes on a row that hangs off the row above it. */
  const inner = inset + ICON_MIDDLE + 14;
  const width = Math.max(inset + (title ? rowWidth(z, `${title}${detail}`) - 24 : z.least), ...ids.flatMap((id) => [
    inset + rowWidth(z, thing(w, id).name), ...thing(w, id).kids.map((kid) => { const own = tapeFor(m, [kid]); return inner + (own ? own + TAPE_GAP : 0) + rowWidth(z, thing(w, kid).name); }),
  ]));
  let y = title ? z.heading : 0;
  const all: string[] = [];
  /** `host` is the row it plugs in through, for a computer behind a desk phone. */
  const row = (id: string, x: number, own: number, host = ''): void => {
    const leads = comingIn(m, id);
    const local = leads.filter((x) => farSide(leadOf(w, x), id) === host);
    const h = z.row + Math.max(0, leads.length - 1) * z.dock;
    const from = y;
    const start = x + (own ? own + TAPE_GAP : 0);
    all.push(id);
    parts.push({ type: 'thing', id, look: 'row', x: start, y, w: width - start, h });
    [...local, ...leads.filter((x) => !local.includes(x))].forEach((lead, i) => {
      const line = y + z.row / 2 + i * z.dock;
      if (tapeText(leadOf(w, lead), id)) parts.push({ type: 'tape', lead, x, y: line, w: own });
      parts.push({ type: 'run', lead, points: [[x, line], [x + own + 5, line]] });
      if (i < local.length) {
        // Straight down from under the row above, the lowest one furthest left.
        const under = inset + ICON_MIDDLE - i * Math.min(8, ICON_MIDDLE / local.length);
        parts.push({ type: 'run', lead, points: [[under, hostLine + 10], [under, line], [x, line]] });
      } else {
        docks.push({ lead, y: line });
        if (x > 0) parts.push({ type: 'run', lead, points: [[0, line], [x, line]] });
      }
    });
    y += h;
    hostLine = from + z.row / 2;
  };
  let hostLine = 0;
  for (const id of ids) {
    row(id, 0, tape);
    const line = hostLine;
    for (const kid of thing(w, id).kids) { hostLine = line; row(kid, inner, tapeFor(m, [kid]), id); }
  }
  if (title) parts.push({ type: 'heading', id: key, text: title, detail, x: inset, y: 0, w: width - inset, level: 3, of: all });
  parts.push({ type: 'area', id: key, kind: 'group', x: 0, y: 0, w: width, h: y, of: all });
  return { key, w: width, h: y, docks, parts };
}

/** Long lists are cut into pieces, so they can stand side by side. */
export function cutRows(m: Making, key: string, title: string, ids: string[], tape: number): Block[] {
  if (ids.length <= MOST_ROWS + 4) return [rowsBlock(m, key, title, '', ids, tape)];
  const n = Math.ceil(ids.length / MOST_ROWS);
  const port = (id: string): string => { const up = thing(m.w, id).up; return up ? tapeText(leadOf(m.w, up.lead), id) : ''; };
  return Array.from({ length: n }, (_, i) => {
    const some = ids.slice(i * MOST_ROWS, (i + 1) * MOST_ROWS);
    const [a, b] = [port(some[0]), port(some[some.length - 1])];
    return rowsBlock(m, `${key}/${i}`, title, a && b && a !== b ? `${a} to ${b}` : '', some, tape);
  });
}

/* ------------------------------------------------------------------ hubs */

/** What hangs off a piece of gear, as blocks: a list for each room, and a block for each piece of gear that has things of its own. */
export function kidBlocks(m: Making, id: string, kids = m.kidsOf(id)): { lists: Block[]; hubs: Block[] } {
  const { w } = m;
  const rows = kids.filter((k) => !thing(w, k).plate);
  const tape = tapeFor(m, rows);
  const lists = m.byRoom ? (rows.length ? cutRows(m, `${id}/here`, '', rows, tape) : []) : w.rooms.flatMap((room) => {
    const here = rows.filter((k) => thing(w, k).room === room.id);
    return here.length ? cutRows(m, `${id}/${room.id}`, room.name, here, tape) : [];
  });
  const hubs = kids.filter((k) => thing(w, k).plate).map((k) => hubBlock(m, k));
  for (const b of [...lists, ...hubs]) b.from = id;
  return { lists, hubs };
}

/** What else goes under a plate besides its own things: other blocks, leads that carry on down and out, and how much there is still to come below that. */
export type More = { blocks: Block[]; through: string[]; below: number };

/** A plate, with everything that hangs off it underneath. */
export function hubBlock(m: Making, id: string, more?: More): Block {
  const { z } = m;
  const coming = comingIn(m, id);
  const turn = (lead: string): number => m.down.get(lead) ?? 1e6;
  const leaving = goingOut(m, id).sort((a, b) => turn(a) - turn(b));
  const pitch = pitchFor(z, leaving.length);
  const tape = tapeFor(m, [id]);
  const x = tape ? tape + TAPE_GAP + 2 : coming.length ? 12 : 0;
  const w = plateWidth(z, thing(m.w, id).name, leaving.length);
  const h = plateHeight(z, coming.length);
  const parts: Part[] = [{ type: 'thing', id, look: 'plate', x, y: 0, w, h }];
  const docks: Dock[] = [];
  coming.forEach((lead, i) => {
    const y = z.line + i * z.dock;
    docks.push({ lead, y });
    parts.push({ type: 'run', lead, points: [[0, y], [x, y]] });
    if (tape && tapeText(leadOf(m.w, lead), id)) parts.push({ type: 'tape', lead, x: 0, y, w: tape });
  });
  const { lists, hubs } = kidBlocks(m, id);
  const key = `hub/${id}`;
  const tall = z.shape === 'tall';
  const stacks = pack([...lists, ...hubs, ...(more?.blocks ?? [])], { gap: z.gap, gutter: z.gutter, pitch, aspect: tall ? 0.01 : 1.15, above: h + 30 + (more?.below ?? 0), most: tall ? 1 : undefined, keep: m.keep[key] });
  if (stacks.length) m.now[key] = stacks.map((s) => s.map((b) => b.key));
  // Leads that turn off to the left come first along the bottom edge, so the rest start past them and drop straight down.
  const inside = new Set([...stacks.flatMap((s) => s.flatMap((b) => b.docks.map((d) => d.lead))), ...(more?.through ?? [])]);
  const turning = leaving.filter((lead) => !inside.has(lead)).length;
  const laid = layField({
    pitch, gap: z.gap, gutter: z.gutter, tops: [{ from: x + PLATE_EDGE, to: x + w - PLATE_EDGE, y: 0, leads: leaving }], stacks,
    indent: x + PLATE_EDGE + pitch * (1 + Math.min(turning, tall ? 0 : 12)), through: passing(stacks, more?.through ?? [], () => 0),
  });
  return under({ key, w: Math.max(x + w, laid.w), h, docks, parts }, laid, { id, kind: 'hub', of: everything(m, id) });
}

/** Puts a field underneath whatever it hangs from. */
export function under(top: Block, laid: Laid, area?: { id: string; kind: 'hub' | 'room'; of: string[] }): Block {
  const block: Block = {
    ...top, w: Math.max(top.w, laid.w), h: top.h + laid.h, through: laid.through,
    docks: [...top.docks, ...laid.docks.map((d) => ({ ...d, y: d.y + top.h }))],
    parts: [...top.parts, at({ key: '', w: laid.w, h: laid.h, docks: [], parts: laid.parts }, 0, top.h)],
  };
  if (area) block.parts.unshift({ type: 'area', ...area, x: 0, y: 0, w: block.w, h: block.h });
  return block;
}

export function everything(m: Making, id: string): string[] {
  const all = [id];
  for (let i = 0; i < all.length; i++) all.push(...m.kidsOf(all[i]));
  return all;
}
