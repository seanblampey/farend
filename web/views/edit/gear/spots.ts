// Where a piece of equipment can go in a rack. Every place offered here has been through whyNot(), so none of them is refused later.
import { lookup, templateOf, unitsHigh } from '../../../../shared/lookup.ts';
import { RACK_WIDTH, makeDevice } from '../../../../shared/make.ts';
import { whyNot } from '../../../../shared/ops.ts';
import type { Device, DeviceKind, Place, Rack, Site, Template } from '../../../../shared/schema.ts';
import { DEVICE_KINDS, count } from '../../../../shared/words.ts';

export type RackPlace = Extract<Place, { type: 'rack' }>;
export type RackSide = RackPlace['side'];
/** `bare`: small gear with nothing recorded under it, so a shelf should go in with it. */
export type Spot = { u: number; offset: number; bare: boolean };

/** Millimetres kept clear of the rails, and between two things on one shelf. */
const EDGE = 24;
const GAP = 12;

export const inRackPlace = (rackId: string, s: Pick<Spot, 'u' | 'offset'>, side: RackSide): RackPlace => ({ type: 'rack', rackId, u: s.u, offset: s.offset, side });

/** Racks from left to right, the way the site shows them. */
export const inOrder = (racks: Rack[]): Rack[] => [...racks].sort((a, b) => a.order - b.order);

/** Every place it fits, top to bottom and then left to right. `self` is the device being moved, which can't be in its own way. */
export function spotsIn(site: Site, rackId: string, t: Template, side: RackSide = 'front', self = ''): Spot[] {
  const rack = lookup(site).rack.get(rackId);
  if (!rack) return [];
  // Only what is in this rack matters, which keeps this quick on a site with thousands of devices.
  const known = { racks: [rack], devices: lookup(site).inRack.get(rackId) ?? [], templates: { ...site.templates, [t.id]: t } };
  const fits = (u: number, offset: number): boolean =>
    !whyNot(known, makeDevice({ id: self || 'the-one-being-placed', name: 'It', kind: t.kind, templateId: t.id, place: { type: 'rack', rackId, u, offset, side } }));
  const high = unitsHigh(t);
  const out: Spot[] = [];
  if (t.form === 'rack') {
    for (let u = rack.units - high + 1; u >= 1; u--) if (fits(u, 0)) out.push({ u, offset: 0, bare: false });
    return out;
  }
  const inside = RACK_WIDTH[rack.inches];
  const others = (lookup(site).inRack.get(rackId) ?? []).filter((d) => d.id !== self && d.place.type === 'rack' && d.place.side === side);
  const shelfAt = new Set(others.filter((d) => templateOf(site, d).kind === 'shelf').map((d) => (d.place as RackPlace).u));
  for (let u = rack.units - high + 1; u >= 1; u--) {
    const held = shelfAt.has(u) || rack.kind === 'shelf';
    // The gaps left between whatever small gear is already standing at this height.
    const standing = others.flatMap((d) => {
      const it = templateOf(site, d);
      const p = d.place as RackPlace;
      return it.form !== 'rack' && p.u <= u + high - 1 && p.u + unitsHigh(it) - 1 >= u ? [{ from: p.offset, to: p.offset + it.width }] : [];
    }).sort((a, b) => a.from - b.from);
    let from = 0;
    for (const next of [...standing, { from: inside - 20, to: inside }]) {
      const room = next.from - from - t.width;
      if (room >= 0) {
        const start = from === 0 ? Math.min(EDGE, room) : from + Math.min(GAP, room);
        const offset = Math.round(start * 10) / 10;
        if (fits(u, offset)) out.push({ u, offset, bare: !held });
        if (!held) break; // one offer is plenty where there is no shelf yet
      }
      from = Math.max(from, next.to);
    }
  }
  return out;
}

/** Gear heavy enough to belong at the bottom, so the rack doesn't tip. */
const HEAVY = new Set<DeviceKind>(['ups', 'server', 'storage']);

/** The place to start from: over the unit someone picked, else a gap on a shelf, else low for heavy gear and high for the rest. */
export function bestSpot(spots: Spot[], t: Template, near?: number): Spot | null {
  if (!spots.length) return null;
  const high = unitsHigh(t);
  const ready = spots.filter((x) => !x.bare);
  if (near != null) {
    const far = (x: Spot): number => (near >= x.u && near < x.u + high ? 0 : Math.min(Math.abs(x.u - near), Math.abs(x.u + high - 1 - near)));
    return [...spots].sort((a, b) => far(a) - far(b) || Number(a.bare) - Number(b.bare) || Math.abs(a.u - near) - Math.abs(b.u - near))[0];
  }
  const from = ready.length ? ready : spots;
  return HEAVY.has(t.kind) && t.form === 'rack' ? from[from.length - 1] : from[0];
}

/** Where to put another one after the last: beside it while there is room on that shelf, otherwise straight below. */
export const spotAfter = (spots: Spot[], t: Template, last: Pick<Spot, 'u' | 'offset'>): Spot | null =>
  (t.form !== 'rack' && spots.find((x) => x.u === last.u && !x.bare)) || bestSpot(spots, t, last.u - 1);

/** The place the mouse is over, in units from the bottom and millimetres from the left. null when nothing it could take is there. */
export function spotAt(spots: Spot[], t: Template, unit: number, mm: number): Spot | null {
  const high = unitsHigh(t);
  const over = spots.filter((x) => unit >= x.u && unit < x.u + high);
  const middle = (x: Spot): number => Math.abs(x.u + (high - 1) / 2 - unit) * 1000 + (t.form === 'rack' ? 0 : Math.abs(x.offset + t.width / 2 - mm));
  return over.sort((a, b) => middle(a) - middle(b))[0] ?? null;
}

export const sameSpot = (a: Pick<Spot, 'u' | 'offset'> | null, b: Pick<Spot, 'u' | 'offset'> | null): boolean => a === b || (!!a && !!b && a.u === b.u && a.offset === b.offset);

/** The next place up (-1) or down (1) the list from where it is now, even if it is now somewhere that is not on offer. */
export function stepSpot(spots: Spot[], now: Pick<Spot, 'u' | 'offset'> | null, by: 1 | -1): Spot | null {
  const i = spots.findIndex((x) => sameSpot(x, now));
  if (i >= 0) return spots[i + by] ?? null;
  if (!now) return spots[0] ?? null;
  return by > 0 ? spots.find((x) => x.u < now.u) ?? null : spots.findLast((x) => x.u > now.u) ?? null;
}

export const unitWords = (u: number, high: number): string => (high > 1 ? `Units ${u} to ${u + high - 1}` : `Unit ${u}`);

/** Shelves and cable tidies hardly ever get a name of their own, so it is 'a shelf' rather than 'Shelf'. */
const called = (d: Device): string => (d.name === DEVICE_KINDS[d.kind].one && ['shelf', 'cable-manager', 'blank'].includes(d.kind) ? `a ${d.name.toLowerCase()}` : d.name);

/** What it will be next to, for someone looking at the real rack: 'just above Camera recorder'. */
export function besideWords(site: Site, place: RackPlace, t: Template, self = ''): string {
  const others = (lookup(site).inRack.get(place.rackId) ?? []).filter((d) => d.id !== self && d.place.type === 'rack' && d.place.side === place.side);
  const at = (d: Device): RackPlace => d.place as RackPlace;
  if (t.form !== 'rack') {
    const level = others.filter((d) => at(d).u === place.u && templateOf(site, d).form !== 'rack').sort((a, b) => at(a).offset - at(b).offset);
    const left = level.findLast((d) => at(d).offset < place.offset);
    const right = level.find((d) => at(d).offset > place.offset);
    if (left && right) return `between ${called(left)} and ${called(right)}`;
    if (left) return `right of ${called(left)}`;
    if (right) return `left of ${called(right)}`;
  }
  const top = place.u + unitsHigh(t) - 1;
  const above = others.find((d) => templateOf(site, d).form === 'rack' && at(d).u === top + 1);
  const below = others.find((d) => templateOf(site, d).form === 'rack' && at(d).u + unitsHigh(templateOf(site, d)) === place.u);
  if (above && below) return above.name === below.name ? `between two ${DEVICE_KINDS[above.kind].many.toLowerCase()}` : `between ${called(above)} and ${called(below)}`;
  if (above) return `just under ${called(above)}`;
  return below ? `just above ${called(below)}` : '';
}

/** Why a whole rack has nowhere for it, in words that say what to do next. '' when it does fit somewhere. */
export function whyNowhere(site: Site, rack: Rack, t: Template, side: RackSide, self = ''): string {
  if (spotsIn(site, rack.id, t, side, self).length) return '';
  const inside = RACK_WIDTH[rack.inches];
  if (t.width > (t.form === 'rack' ? inside + 1 : inside - 20)) return `It is ${Math.round(t.width / 10)} cm wide, and ${rack.name} only has room for ${Math.round((t.form === 'rack' ? inside : inside - 20) / 10)} cm.`;
  const high = unitsHigh(t);
  if (high > rack.units) return `It needs ${count(high, 'unit')}, and ${rack.name} only has ${rack.units}.`;
  return high > 1 ? `${rack.name} doesn’t have ${count(high, 'unit')} free in a row${side === 'rear' ? ' at the back' : ''}.` : `${rack.name} has no free unit${side === 'rear' ? ' at the back' : ''}.`;
}

/** Can it go here at all? Used to show only what fits an empty space somebody picked. */
export const fitsAround = (site: Site, place: RackPlace, t: Template): boolean =>
  spotsIn(site, place.rackId, t, place.side).some((x) => place.u >= x.u && place.u < x.u + unitsHigh(t));
