// Where a device that is being dragged would go: the rack under the pointer, the nearest unit, and for small gear a tidy
// place along the shelf. It only works out answers; the site itself is changed by the page.
import { RACK_UNIT, RACK_WIDTH } from '../../shared/make.ts';
import { templateOf, unitsHigh } from '../../shared/lookup.ts';
import { whyNot } from '../../shared/ops.ts';
import type { Device, Site } from '../../shared/schema.ts';
import { placeDevice, shelfOffset, unitY, type DeviceSpot, type Layout, type RackSpot } from './layout.ts';
import { hitPlane, type Ray } from './pick.ts';
import { clamp } from './vec.ts';

export type Slot = { rackId: string; u: number; offset: number };
export type Landing = Slot & { ok: boolean; /** What it would look like there. */ spot: DeviceSpot };

/** Small gear lands on every fifth millimetre, or right beside its neighbour when it is close. */
const STEP = 5;
const CLOSE = 12;
const APART = 6;

/** Where on the device the pointer took hold, from the middle of the bottom of its front. */
export function holdOf(ray: Ray, d: DeviceSpot): { x: number; y: number } | null {
  const hit = hitPlane(ray, d.at[2]);
  return hit && { x: hit.at[0] - d.at[0], y: hit.at[1] - d.at[1] };
}

/** The rack the pointer is over, judged on each rack's own front, or the nearest one. */
function rackUnder(ray: Ray, l: Layout, d: DeviceSpot): { rack: RackSpot; x: number; y: number } | null {
  const front = (r: RackSpot): number => (d.face === 1 ? r.z : r.back + 62);
  const inset = d.at[2] - front(d.rack);
  let best: { rack: RackSpot; x: number; y: number; off: number } | null = null;
  for (const rack of l.racks) {
    const hit = hitPlane(ray, front(rack) + inset);
    if (!hit) continue;
    const off = Math.max(0, Math.abs(hit.at[0] - rack.x) - rack.outer) + Math.max(0, rack.bottom - hit.at[1], hit.at[1] - rack.top);
    if (!best || off < best.off) best = { rack, x: hit.at[0], y: hit.at[1], off };
  }
  return best;
}

/** The place along the shelf nearest to `want`, given where its neighbours stand. */
export function alongShelf(want: number, width: number, most: number, taken: { from: number; to: number }[]): number {
  let at = clamp(Math.round(want / STEP) * STEP, 0, most);
  let near = CLOSE;
  for (const t of taken) for (const edge of [t.to + APART, t.from - APART - width]) {
    if (edge < 0 || edge > most || Math.abs(edge - want) >= near) continue;
    near = Math.abs(edge - want); at = edge;
  }
  return at;
}

/** Where the device lands if it is let go now, and whether it may. */
export function landing(site: Site, l: Layout, d: DeviceSpot, hold: { x: number; y: number }, ray: Ray): Landing | null {
  const under = rackUnder(ray, l, d);
  if (!under || d.device.place.type !== 'rack') return null;
  const { rack } = under;
  const t = templateOf(site, d.device);
  const [x, y] = [under.x - hold.x, under.y - hold.y];
  const u = clamp(Math.round((y - unitY(rack, 1)) / RACK_UNIT) + 1, 1, Math.max(1, rack.rack.units - unitsHigh(t) + 1));
  const { side } = d.device.place;
  let offset = 0;
  if (t.form !== 'rack') {
    const most = Math.max(0, RACK_WIDTH[rack.rack.inches] - 20 - t.width);
    const taken = site.devices.flatMap((o) => {
      if (o.id === d.device.id || o.place.type !== 'rack' || o.place.rackId !== rack.rack.id || o.place.side !== side) return [];
      const other = templateOf(site, o);
      return other.form === 'rack' || o.place.u > u || o.place.u + unitsHigh(other) <= u ? [] : [{ from: o.place.offset, to: o.place.offset + other.width }];
    });
    const want = shelfOffset(rack.half, t.width, (x - rack.x) * d.face);
    const was = d.device.place;
    // Put back where it came from, it goes back exactly.
    offset = was.rackId === rack.rack.id && was.u === u && Math.abs(want - was.offset) < STEP ? was.offset : alongShelf(want, t.width, most, taken);
  }
  const moved: Device = { ...d.device, place: { type: 'rack', rackId: rack.rack.id, u, side, offset } };
  return { rackId: rack.rack.id, u, offset, ok: whyNot(site, moved) === null, spot: placeDevice(site, rack, moved) };
}
