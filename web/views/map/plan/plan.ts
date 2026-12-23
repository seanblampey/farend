// The whole map, worked out from the record alone: where every thing stands and the way every lead takes.
import type { Site } from '../../../../shared/schema.ts';
import { cutRows, hubBlock, making, thing, type Making } from './blocks.ts';
import { layField } from './field.ts';
import { flatten, type Plan } from './flat.ts';
import { pack } from './pack.ts';
import { at, type Arrangement, type Block, type Part } from './parts.ts';
import { pitchFor, SIZES, type Shape } from './sizes.ts';
import { roomBlocks } from './by-room.ts';
import { systemBlock } from './trunk.ts';
import { sizeOf, wiringOf } from './wiring.ts';

export type { Plan } from './flat.ts';

export type Ask = {
  by: 'cable' | 'room';
  shape: Shape;
  /** The arrangement of the last plan, so small changes stay small. */
  keep?: Arrangement;
};

export function planMap(site: Site, ask: Ask): Plan {
  const w = wiringOf(site);
  const z = SIZES[ask.shape];
  const m = making(w, z, ask.keep ?? {});
  const pitch = [...w.leadsOf.values()].reduce((least, leads) => Math.min(least, pitchFor(z, leads.length)), z.pitch);
  return flatten(ask.by === 'room' ? byRoom(m) : byCable(m), w, m.now, pitch, ask.shape);
}

export const NO_WAY = 'No way to the internet recorded';

function byCable(m: Making): Block {
  const { w } = m;
  const drawn = new Set<string>();
  const big = w.islands.filter((id) => sizeOf(w, id) > 12);
  const rows = w.loose.filter((id) => !thing(w, id).plate);
  const small = [
    ...w.islands.filter((id) => !big.includes(id)).map((id) => hubBlock(m, id)),
    ...w.loose.filter((id) => thing(w, id).plate).map((id) => hubBlock(m, id)),
    ...w.rooms.flatMap((r) => { const here = rows.filter((id) => thing(w, id).room === r.id); return here.length ? cutRows(m, `apart/${r.id}`, r.name, here, 0) : []; }),
  ];
  // What stands apart goes underneath and takes some of the height, so the rest is laid out a little wider to make up for it.
  const below = small.length ? 110 + Math.min(300, Math.max(...small.map((b) => b.h))) : 0;
  const systems = w.roots.flatMap((root) => (drawn.has(root) ? [] : [systemBlock(m, root, drawn, { blocks: [], through: [], below })]));
  return apart(m, stackUp(m, systems, 72), big.map((id) => systemBlock(m, id, drawn)), small, [...w.islands, ...w.loose]);
}

function byRoom(m: Making): Block {
  const rooms = roomBlocks(m);
  const wide = (b: Block): boolean => b.w > 700;
  return apart(m, stackUp(m, rooms.main, 48), rooms.apart.filter(wide), rooms.apart.filter((b) => !wide(b)), rooms.things);
}

/** One above the other. Leads between separate networks run down the left side of them all. */
function stackUp(m: Making, blocks: Block[], gap: number): Block {
  const laid = layField({ pitch: m.z.pitch, gap, gutter: 0, tops: [], stacks: blocks.length ? [blocks] : [], indent: 0 });
  return { key: 'main', w: laid.w, h: laid.h, docks: laid.docks, parts: laid.parts };
}

/** Whatever has no recorded way to the internet stands apart, under a plain heading. */
function apart(m: Making, main: Block, big: Block[], small: Block[], things: string[]): Block {
  if (!big.length && !small.length) return main;
  const { z } = m;
  const tall = z.shape === 'tall';
  const parts: Part[] = [];
  let y = main.h ? main.h + 64 : 0;
  let width = Math.max(main.w, tall ? 330 : 420);
  parts.push({ type: 'heading', id: 'apart', text: NO_WAY, detail: '', x: 0, y, w: width, level: 1, of: things });
  const from = y - 32;
  y += 46;
  const blocks = stackUp(m, big, 48);
  if (big.length) { parts.push(at(blocks, 0, y)); width = Math.max(width, blocks.w); y += blocks.h + 48; }
  if (small.length) {
    const stacks = pack(small, { gap: z.gap, gutter: z.gutter + 14, pitch: z.pitch, aspect: tall ? 0.01 : Math.max(2.4, width / 420), most: tall ? 1 : undefined, keep: m.keep.apart });
    m.now.apart = stacks.map((s) => s.map((b) => b.key));
    const laid = layField({ pitch: z.pitch, gap: z.gap, gutter: z.gutter + 14, tops: [], stacks, indent: 0 });
    parts.push(at({ key: '', w: laid.w, h: laid.h, docks: [], parts: laid.parts }, 0, y));
    width = Math.max(width, laid.w);
    y += laid.h;
  } else y -= 48;
  if (main.h) parts.push({ type: 'rule', x: 0, y: from, w: width });
  return { ...main, w: width, h: y, parts: [...main.parts, ...parts] };
}
