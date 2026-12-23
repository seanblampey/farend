// Puts gear that was found on the network into a rack, in the order most people rack it. It is a start to put right, not a claim about where things are.
import { lookup, templateOf } from '../../../shared/lookup.ts';
import { applyOps } from '../../../shared/ops.ts';
import type { Device, DeviceKind, Op, Site } from '../../../shared/schema.ts';
import { shelfOps } from '../edit/gear/groundwork.ts';
import { bestSpot, inRackPlace, spotsIn } from '../edit/gear/spots.ts';

/** From the top down as far as the recorder. The rest is heavy and goes in from the bottom up. */
const ORDER: DeviceKind[] = ['patch-panel', 'switch', 'firewall', 'router', 'modem', 'recorder', 'pdu', 'ups', 'storage', 'server'];

/** Gear that usually stands in a rack, that nobody has given a place yet. The busiest switch comes first, because the rest hang off it. */
export function unracked(site: Site): Device[] {
  const { cablesOf } = lookup(site);
  const busy = (d: Device): number => cablesOf.get(d.id)?.length ?? 0;
  return site.devices
    .filter((d) => d.place.type === 'room' && !d.place.roomId && !d.place.spot && ORDER.includes(d.kind) && ['rack', 'desktop'].includes(templateOf(site, d).form))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || busy(b) - busy(a) || a.name.localeCompare(b.name, 'en-AU', { numeric: true }));
}

/** One change that puts all of these in the rack, with a shelf under anything small. What doesn't fit is left where it was. */
export function fillRack(site: Site, rackId: string, gear: Device[]): { ops: Op[]; left: Device[] } {
  const ops: Op[] = [];
  const left: Device[] = [];
  let now = site;
  for (const d of gear) {
    const t = templateOf(now, d);
    const spot = bestSpot(spotsIn(now, rackId, t), t);
    if (!spot) { left.push(d); continue; }
    const place = inRackPlace(rackId, spot, 'front');
    const next: Op[] = [...(spot.bare ? shelfOps(now, place) : []), { op: 'device.update', id: d.id, patch: { place } }];
    now = applyOps(now, next).site;
    ops.push(...next);
  }
  return { ops, left };
}
