// Puts gear that was found on the network into a rack, in the order most people rack it. It is a start to put right, not a claim about where things are.
import { once } from '../../../shared/live/remember.ts';
import { lookup, templateOf } from '../../../shared/lookup.ts';
import { FIRST_RACK } from '../../../shared/make.ts';
import { applyOps } from '../../../shared/ops.ts';
import type { Device, DeviceKind, Op, Rack, Site } from '../../../shared/schema.ts';
import { count } from '../../../shared/words.ts';
import { shelfOps } from '../edit/gear/groundwork.ts';
import { USUAL_SIZE } from '../edit/gear/rack.ts';
import { bestSpot, inRackPlace, spotsIn } from '../edit/gear/spots.ts';

/** From the top down as far as the recorder. The rest is heavy and goes in from the bottom up. */
const ORDER: DeviceKind[] = ['patch-panel', 'switch', 'firewall', 'router', 'modem', 'recorder', 'pdu', 'ups', 'storage', 'server'];

/** The order it goes in. The busiest switch comes first, because the rest hang off it, and what hardly ever stands in a rack comes last. */
export function inRackOrder(site: Site, gear: Device[]): Device[] {
  const { cablesOf } = lookup(site);
  const busy = (d: Device): number => cablesOf.get(d.id)?.length ?? 0;
  const turn = (d: Device): number => (ORDER.includes(d.kind) ? ORDER.indexOf(d.kind) : ORDER.length);
  return [...gear].sort((a, b) => turn(a) - turn(b) || busy(b) - busy(a) || a.name.localeCompare(b.name, 'en-AU', { numeric: true }));
}

/**
 * Gear that usually stands in a rack, that nobody has given a place yet. A switch made for a rack counts too when all that is known is its room, as
 * from a spreadsheet, and that room has a rack in it. Something small may well stand on a desk in there.
 */
export const unracked = once((site: Site): Device[] => {
  const withRack = new Set(site.racks.map((r) => r.roomId));
  return inRackOrder(site, site.devices.filter((d) => {
    if (d.place.type !== 'room' || d.place.spot || !ORDER.includes(d.kind)) return false;
    const { form } = templateOf(site, d);
    return form === 'rack' ? !d.place.roomId || withRack.has(d.place.roomId) : form === 'desktop' && !d.place.roomId;
  }));
});
/** The ones of these that can go in a rack without leaving the room somebody has said they are in. */
export const goesIn = (rack: Rack, gear: Device[]): Device[] => gear.filter((d) => d.place.type !== 'room' || !d.place.roomId || d.place.roomId === rack.roomId);

/** One change that puts all of these in the rack, with a shelf under anything small. What doesn't fit is left where it was. */
function pack(site: Site, rackId: string, gear: Device[]): { ops: Op[]; left: Device[] } {
  const ops: Op[] = [];
  const left: Device[] = [];
  /** Sizes there is no room for. The rack only gets fuller, so there won't be any for the next one either. */
  const full = new Set<string>();
  let now = site;
  for (const d of gear) {
    const t = templateOf(now, d);
    const size = [t.form, t.units, t.width, t.height].join('/');
    const spot = full.has(size) ? null : bestSpot(spotsIn(now, rackId, t), t);
    if (!spot) { full.add(size); left.push(d); continue; }
    const place = inRackPlace(rackId, spot, 'front');
    const next: Op[] = [...(spot.bare ? shelfOps(now, place) : []), { op: 'device.update', id: d.id, patch: { place } }];
    now = applyOps(now, next).site;
    ops.push(...next);
  }
  return { ops, left };
}

/** The heights racks are sold in. Past the tallest that hangs on a wall they stand on the floor. */
const HEIGHTS = [9, 12, 15, 18, 22, 24, 27, 32, 36, 42, 45, 48];
const TALLEST_ON_A_WALL = 22;
/** The rack a new site starts with, until somebody changes its size or puts something in it. */
const isGuess = (site: Site, r: Rack): boolean => r.kind === FIRST_RACK.kind && r.units === FIRST_RACK.units && !lookup(site).inRack.get(r.id)?.length;

export type Fill = { ops: Op[]; left: Device[]; /** How tall the rack is now, when it had to be taller than Farend had guessed. */ units?: number };

/** Puts all of these in the rack. A rack somebody has measured stays as it is, but one that was only ever a guess grows until they fit. */
export function fillRack(site: Site, rackId: string, gear: Device[]): Fill {
  const rack = lookup(site).rack.get(rackId);
  let best: Fill = pack(site, rackId, gear);
  if (!rack || !isGuess(site, rack)) return best;
  for (const units of HEIGHTS.filter((n) => n > rack.units)) {
    if (!best.left.length) break;
    const grow: Op = { op: 'rack.update', id: rackId, patch: units > TALLEST_ON_A_WALL ? { units, kind: 'floor', depth: USUAL_SIZE.floor.depth } : { units } };
    const { ops, left } = pack(applyOps(site, [grow]).site, rackId, gear);
    if (left.length < best.left.length) best = { ops: [grow, ...ops], left, units };
  }
  return best;
}

/** 'Router and a shelf put in Main rack', '8 devices and 2 shelves put in Main rack, which is now 12 units tall. 1 didn’t fit'. */
export function sayFilled(rack: string, gear: Device[], { ops, left, units }: Fill): string {
  const went = gear.filter((d) => !left.includes(d));
  const shelves = ops.filter((o) => o.op === 'device.add').length;
  return `${went.length === 1 ? went[0].name : count(went.length, 'device')}${shelves ? ` and ${shelves === 1 ? 'a shelf' : count(shelves, 'shelf', 'shelves')}` : ''} put in ${rack}${units ? `, which is now ${units} units tall` : ''}${left.length ? `. ${left.length.toLocaleString('en-AU')} didn’t fit` : ''}`;
}

/** Whether none of these can go in any of the racks as they are. */
export const nowhereToGo = (site: Site, gear: Device[]): boolean =>
  gear.length > 0 && site.racks.every((r) => goesIn(r, gear).every((d) => !spotsIn(site, r.id, templateOf(site, d)).length));
