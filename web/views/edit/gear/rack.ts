// What the rack window works out: a first name, the usual sizes, where a rack stands in the row, and what a smaller rack would push out.
import { lookup, templateOf } from '../../../../shared/lookup.ts';
import type { Op, Rack, RackKind, Room, Site } from '../../../../shared/schema.ts';
import { capital } from '../../../../shared/words.ts';
import { changes, readName, tryOut } from './checks.ts';
import { nextName } from './names.ts';
import { inOrder } from './spots.ts';

/** The size each kind usually comes in. */
export const USUAL_SIZE: Record<RackKind, Pick<Rack, 'units' | 'depth'>> = {
  floor: { units: 24, depth: 800 }, wall: { units: 9, depth: 450 }, open: { units: 24, depth: 500 }, shelf: { units: 8, depth: 300 },
};
const WORD: Record<RackKind, string> = { floor: 'rack', wall: 'cabinet', open: 'frame', shelf: 'shelves' };

/** 'Main rack' for the first one, then named after its room: 'Packaging hall cabinet'. */
export function suggestRack(site: Site, kind: RackKind, room: Room | null): string {
  const word = WORD[kind];
  // 'Comms cupboard rack' says nothing that 'Main rack' doesn't.
  const where = room && !/\b(comms?|cupboard|rack|server|network|data)\b/i.test(room.name) ? room.name : 'Main';
  const name = `${where} ${word}`;
  const taken = site.racks.map((r) => r.name);
  return taken.some((x) => x.trim().toLowerCase() === name.toLowerCase()) ? nextName(where === 'Main' ? capital(word) : name, taken) : name;
}

/** To the right of every other rack. */
export const lastOrder = (racks: Rack[]): number => (racks.length ? Math.max(...racks.map((r) => r.order)) + 1 : 0);

/** The row with one rack taken out and put back in at another place, counting from 0 on the left. */
export function rowWith(racks: Rack[], rack: Rack, at: number): Rack[] {
  const row = inOrder(racks).filter((r) => r.id !== rack.id);
  row.splice(at, 0, rack);
  return row;
}
export const placeInRow = (racks: Rack[], rack: Rack): number => inOrder(racks).filter((r) => r.id !== rack.id && (r.order < rack.order || (r.order === rack.order && racks.indexOf(r) < racks.findIndex((x) => x.id === rack.id)))).length;

/** The order number that puts a rack there, and changes to its neighbours only when there is no number left between them. */
export function orderAt(racks: Rack[], rack: Rack, at: number): { order: number; ops: Op[] } {
  const row = rowWith(racks, rack, at);
  const [left, right] = [row[at - 1]?.order, row[at + 1]?.order];
  const order = left === undefined ? (right === undefined ? 0 : right - 1) : right === undefined ? left + 1 : (left + right) / 2;
  if ((left === undefined || order > left) && (right === undefined || order < right)) return { order, ops: [] };
  return { order: at, ops: row.flatMap((r, i) => (r.id === rack.id || r.order === i ? [] : [{ op: 'rack.update' as const, id: r.id, patch: { order: i } }])) };
}

export type RackSlips = Partial<Record<'name' | 'units' | 'inches', string>>;

/** What stops the rack from being this size, beside the answer that causes it. */
export function sizeTrouble(site: Site, before: Rack, size: Pick<Rack, 'units' | 'inches'>): RackSlips {
  const say = (patch: Partial<Rack>): string | undefined => tryOut(site, [{ op: 'rack.update', id: before.id, patch }])?.message;
  const inches = size.inches === before.inches ? undefined : say({ inches: size.inches });
  const units = size.units === before.units ? undefined : say({ units: size.units });
  return { ...(units && { units }), ...(inches && { inches }) };
}

/** Gear that would stick out of the back, or ''. Worth saying, but nobody has to change the rack for it. */
export function sticksOut(site: Site, rackId: string, depth: number): string {
  const deep = (lookup(site).inRack.get(rackId) ?? []).map((d) => ({ d, t: templateOf(site, d) })).filter((x) => x.t.depth > depth).sort((a, b) => b.t.depth - a.t.depth)[0];
  return deep ? `${deep.d.name} is ${Math.round(deep.t.depth / 10)} cm deep, so it sticks out.` : '';
}

export type RackForm = { rack: Rack; room: Room | null; at: number };
export type RackReady = { ops: Op[]; slips?: undefined } | { slips: RackSlips };

/** The changes that add a rack, or put right the one that was there. */
export function rackOps(site: Site, { rack, room, at }: RackForm, before: Rack | null): RackReady {
  const name = readName(rack.name, 'the rack');
  const slips: RackSlips = { ...(name.error && { name: name.error }), ...(before && sizeTrouble(site, before, rack)) };
  if (Object.keys(slips).length) return { slips };
  // Staying where it was keeps its number, even when that number is shared with another rack.
  const row = before && placeInRow(site.racks, before) === at ? { order: before.order, ops: [] } : orderAt(site.racks, rack, at);
  const after: Rack = { ...rack, name: name.value, roomId: room?.id ?? null, order: row.order, notes: rack.notes };
  const first: Op[] = room && !lookup(site).room.has(room.id) ? [{ op: 'room.add', room }] : [];
  if (!before) return { ops: [...first, { op: 'rack.add', rack: after }, ...row.ops] };
  const patch = changes(before, after);
  return { ops: Object.keys(patch).length ? [...first, { op: 'rack.update', id: before.id, patch }, ...row.ops] : row.ops };
}
