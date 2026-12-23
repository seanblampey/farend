// Where a device is being put, while someone is still deciding. Keeps the rack answer and the room answer, so changing your mind loses nothing.
import { lookup } from '../../../../shared/lookup.ts';
import type { Device, DeviceKind, Op, Place, Room, Site, Template } from '../../../../shared/schema.ts';
import { shelfOps } from './groundwork.ts';
import { bestSpot, fitsAround, inOrder, inRackPlace, sameSpot, spotsIn, type RackSide, type Spot } from './spots.ts';

export type Choice = {
  where: 'rack' | 'room';
  rackId: string | null;
  side: RackSide;
  /** null while there is nowhere in that rack for it. */
  at: Pick<Spot, 'u' | 'offset'> | null;
  /** Put a shelf in with small gear that would have nothing under it. */
  shelf: boolean;
  /** May be a room that is being added along with the device. null when nobody is sure yet. */
  room: Room | null;
  spot: string;
};

/** Things that live out in the building even when they would fit in a rack. */
const OUT = new Set<DeviceKind>(['access-point', 'camera', 'phone', 'computer', 'laptop', 'mobile', 'printer', 'tv', 'speaker', 'till', 'controller', 'sensor', 'door', 'iot']);
const belongsOutside = (t: Template, kind: DeviceKind = t.kind): boolean => t.form === 'wall' || t.form === 'ceiling' || (OUT.has(kind) && t.form !== 'rack');

/** The first rack, starting with the ones someone is looking at, that has room for it. */
function rackFor(site: Site, t: Template, side: RackSide, likely: (string | null | undefined)[]): string | null {
  const racks = inOrder(site.racks);
  const tries = [...likely.filter((id): id is string => racks.some((r) => r.id === id)), ...racks.map((r) => r.id)];
  return tries.find((id) => spotsIn(site, id, t, side).length > 0) ?? tries[0] ?? null;
}

type Hints = {
  place?: Place;
  /** Racks on screen or selected, most likely first. */
  racks?: (string | null | undefined)[];
  /** What it is, when the equipment is only drawn as something similar. */
  kind?: DeviceKind;
};

export function startPlace(site: Site, t: Template, { place, racks = [], kind = t.kind }: Hints = {}): Choice {
  const side = place?.type === 'rack' ? place.side : 'front';
  const rackId = place?.type === 'rack' && lookup(site).rack.has(place.rackId) ? place.rackId : rackFor(site, t, side, racks);
  const room = place?.type === 'room' ? lookup(site).room.get(place.roomId ?? '') ?? null : null;
  const near = place?.type === 'rack' && place.rackId === rackId ? place.u : undefined;
  // Someone who picks an empty unit, and then a camera too tall for it, means it for a room after all.
  const asPicked = place?.type === 'rack' && fitsAround(site, place, t);
  return {
    where: place?.type === 'room' || ((!rackId || belongsOutside(t, kind)) && !asPicked) ? 'room' : 'rack', rackId, side,
    at: rackId ? bestSpot(spotsIn(site, rackId, t, side), t, near) : null, shelf: true, room, spot: place?.type === 'room' ? place.spot : '',
  };
}

/** The place a recorded device is in now. */
export function placeNow(site: Site, d: Device, t: Template): Choice {
  const start = startPlace(site, t, { place: d.place });
  return d.place.type === 'rack' ? { ...start, where: 'rack', at: { u: d.place.u, offset: d.place.offset }, shelf: false } : start;
}

/** After changing the rack, the side or the equipment: stays put if it can, otherwise goes to the closest place that works. */
export function resettle(site: Site, c: Choice, t: Template, self = ''): Choice {
  const spots = c.rackId ? spotsIn(site, c.rackId, t, c.side, self) : [];
  return { ...c, at: spots.find((x) => sameSpot(x, c.at)) ?? bestSpot(spots, t, c.at?.u) };
}

export const spotNow = (site: Site, c: Choice, t: Template, self = ''): Spot | null =>
  (c.rackId && spotsIn(site, c.rackId, t, c.side, self).find((x) => sameSpot(x, c.at))) || null;

export function toPlace(c: Choice): Place | null {
  if (c.where === 'room') return { type: 'room', roomId: c.room?.id ?? null, spot: c.spot.trim() };
  return c.rackId && c.at ? inRackPlace(c.rackId, c.at, c.side) : null;
}

/** The site with the new room already in it, so a camera there can be called 'Keg store camera'. */
export const withRoom = (site: Site, room: Room | null = null): Site => (room && !lookup(site).room.has(room.id) ? { ...site, rooms: [...site.rooms, room] } : site);

/** What has to go in before the device does: a new room, or a shelf for it to stand on. */
export function placeOps(site: Site, c: Choice, t: Template, self = ''): Op[] {
  if (c.where === 'room') return c.room && !lookup(site).room.has(c.room.id) ? [{ op: 'room.add', room: c.room }] : [];
  const place = toPlace(c);
  return place && c.shelf && spotNow(site, c, t, self)?.bare ? shelfOps(site, place) : [];
}
