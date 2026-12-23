// What can be plugged in where: the facts behind choosing each end of a cable.
import { usualCable, whyNotJoin } from '../../../../shared/joins.ts';
import { portLive, spareOn, spareWords } from '../../../../shared/live.ts';
import { endKey, isPanel, lookup, networkPorts, portInfo, portName, portsOf, templateOf, type Side } from '../../../../shared/lookup.ts';
import { portEnd } from '../../../../shared/make.ts';
import type { Cable, CableEnd, CableKind, Device, DeviceKind, PortKind, Site, SiteLive } from '../../../../shared/schema.ts';
import { followFrom } from '../../../../shared/trace.ts';
import { count, isPowerPort, takesPower } from '../../../../shared/words.ts';

type JackEnd = Extract<CableEnd, { type: 'port' }>;

/** Things at the end of a building's fixed wiring, so their cables come in at the back of a patch panel. The import goes by the same list. */
const OUT_THERE = new Set<DeviceKind>(['access-point', 'camera', 'phone', 'printer', 'computer', 'laptop', 'mobile', 'tv', 'speaker', 'till', 'controller', 'sensor', 'door', 'iot']);

export type Jack = {
  id: string;
  /** What is written on its label, or printed on the device when nobody has labelled it. */
  name: string;
  printed: string;
  kind: PortKind;
  /** The cable already in it. */
  cable: Cable | null;
  /** The cable being moved is in it, so it is free for that one. */
  own: boolean;
  /** The plug on the other end won't go in here, and why. */
  misfit: string | null;
  /** The other end of this same cable is already in it. */
  other: boolean;
  /** Marked as turned off on purpose. */
  off: boolean;
};
export const isOpen = (j: Jack): boolean => !j.cable && !j.misfit && !j.other;

const kindAt = (site: Site, e: CableEnd | null): PortKind | undefined => (e?.type === 'port' ? portInfo(site, e.deviceId, e.portId)?.kind : undefined);
const sameJack = (e: CableEnd | null, deviceId: string, portId: string, side: Side): boolean => e?.type === 'port' && e.deviceId === deviceId && e.portId === portId && e.side === side;

/** Every jack on one side of a device, in printed order. `mine` is the cable being moved, whose own jacks count as free. */
export function jacksOf(site: Site, d: Device, side: Side, other: CableEnd | null, mine = ''): Jack[] {
  const at = isPanel(d) ? side : 'front';
  const far = kindAt(site, other);
  return [...portsOf(templateOf(site, d)).values()].map((p) => {
    const cable = lookup(site).cableAt.get(endKey(d.id, p.id, at));
    const own = !!cable && cable.id === mine;
    return {
      id: p.id, name: portName(site, d.id, p.id), printed: p.label || p.id, kind: p.kind, cable: (!own && cable) || null, own,
      misfit: far ? whyNotJoin(p.kind, far) : null, other: sameJack(other, d.id, p.id, at), off: d.ports[p.id]?.off === true,
    };
  });
}

/** The side of a panel this lead most likely goes in: the building's cables land on the back, and patch leads go in the front. */
export function usualSide(site: Site, panel: Device, other: CableEnd | null, mine = ''): Side {
  const far = other?.type === 'port' ? lookup(site).device.get(other.deviceId) : undefined;
  const usual: Side = other?.type === 'port' && isPanel(far) ? other.side : other && (!far || OUT_THERE.has(far.kind)) ? 'back' : 'front';
  if (jacksOf(site, panel, usual, other, mine).some(isOpen)) return usual;
  const back: Side = usual === 'front' ? 'back' : 'front';
  return jacksOf(site, panel, back, other, mine).some(isOpen) ? back : usual;
}

/** The end someone means by naming a port, on whichever side of a panel is free. null when it can't be used. */
export function endFor(site: Site, d: Device, portId: string, other: CableEnd | null, mine = ''): JackEnd | null {
  const first = isPanel(d) ? usualSide(site, d, other, mine) : 'front';
  const sides: Side[] = isPanel(d) ? [first, first === 'front' ? 'back' : 'front'] : ['front'];
  const side = sides.find((x) => jacksOf(site, d, x, other, mine).some((j) => j.id === portId && isOpen(j)));
  return side ? (portEnd(d.id, portId, side) as JackEnd) : null;
}

/** What to say beside a port that was found by name. */
export function portLine(site: Site, live: SiteLive, d: Device, portId: string, other: CableEnd | null, mine = ''): string {
  const end = endFor(site, d, portId, other, mine);
  const jacks = jacksOf(site, d, end?.side ?? 'front', other, mine).filter((j) => j.id === portId);
  if (!end) return jacks.some((j) => !j.misfit) ? 'Already used' : 'Doesn’t fit';
  const r = sortOut(site, live, d, jacks);
  return easyOnes(r).length ? 'Free' : inWords(r);
}

/** The only jack this lead could go in, so there is nothing to ask. null when there is a choice, or it is taken. */
export function onlyJack(site: Site, d: Device, other: CableEnd | null, mine = ''): JackEnd | null {
  const fits = jacksOf(site, d, 'front', other, mine).filter((j) => !j.misfit);
  return fits.length === 1 && isOpen(fits[0]) && !isPanel(d) ? (portEnd(d.id, fits[0].id) as JackEnd) : null;
}

/** The jack that already leads to a port: its own cable runs to a patch panel with nothing in the other side yet. */
export function wayTo(site: Site, d: Device, portId: string, other: CableEnd | null, mine = ''): JackEnd | null {
  const { end } = isPanel(d) ? { end: null } : followFrom(site, { deviceId: d.id, portId });
  const panel = end?.type === 'open' && end.deviceId !== d.id ? lookup(site).device.get(end.deviceId) : undefined;
  if (end?.type !== 'open' || !panel) return null;
  return jacksOf(site, panel, end.side, other, mine).some((j) => j.id === end.portId && isOpen(j)) ? (portEnd(end.deviceId, end.portId, end.side) as JackEnd) : null;
}

/** The first free jack after one that was just used, going round to the start if need be, so forty leads can go in one after another. */
export function nextJack(jacks: Jack[], after: string, r: Room): string | null {
  const from = jacks.findIndex((j) => j.id === after) + 1;
  const power = isPowerPort(jacks[from - 1]?.kind ?? 'rj45');
  const [easy, round] = [new Set(easyOnes(r)), [...jacks.slice(from), ...jacks.slice(0, from)].filter((j) => isPowerPort(j.kind) === power)];
  return (round.find((j) => easy.has(j)) ?? round.find(isOpen))?.id ?? null;
}

/** The jacks a plug could go in, by how they stand. */
export type Room = {
  /** What people mean by free ports, and the plug-in slots beside them. Counted by the engine, so every page says the same. */
  free: Jack[];
  slots: Jack[];
  /** Sockets for something else, such as a console, or the port for managing it. */
  rest: Jack[];
  power: Jack[];
  /** Where the cable being moved is now. */
  own: Jack[];
  off: Jack[];
  /** Two sockets with one port between them, and the other one is in use. */
  shared: Jack[];
  /** Nothing recorded, but a switch can see something plugged in. */
  seen: Jack[];
};
const NETWORK = new Set<PortKind>(['rj45', 'sfp', 'qsfp', 'fiber']);
export function sortOut(site: Site, live: SiteLive, d: Device, jacks: Jack[]): Room {
  const room: Room = { free: [], slots: [], rest: [], power: [], own: [], off: [], shared: [], seen: [] };
  const spare = spareOn(site, live, d);
  const [ports, slots] = [spare.ports, spare.slots].map((x) => new Set(x.map((p) => p.id)));
  const standing = (j: Jack): keyof Room => {
    if (j.own) return 'own';
    if (isPanel(d)) return 'free'; // each side of a panel has its own lead
    const now = portLive(site, live, d.id, j.id).state;
    if (now === 'up') return 'seen';
    if (j.off || now === 'off') return 'off';
    if (isPowerPort(j.kind)) return 'power';
    if (ports.has(j.id) || slots.has(j.id)) return ports.has(j.id) ? 'free' : 'slots';
    return NETWORK.has(j.kind) && portInfo(site, d.id, j.id)?.group.role !== 'management' ? 'shared' : 'rest';
  };
  for (const j of jacks.filter(isOpen)) room[standing(j)].push(j);
  return room;
}
/** The ones to use without a second thought. */
export const easyOnes = (r: Room): Jack[] => [...r.free, ...r.slots, ...r.rest, ...r.power];
/** How the others stand, when there are no easy ones. */
const inWords = (r: Room): string => (r.own.length ? 'Where it was' : r.seen.length ? 'In use, not in the record' : r.off.length ? 'Turned off' : r.shared.length ? 'Shares a port in use' : '');

/** '25 free ports, all with PoE, and 2 free SFP slots', as the side panel says it. '' when there are none. */
export function roomWords(site: Site, d: Device, r: Room): string {
  const ports = (list: Jack[]) => list.flatMap((j) => portInfo(site, d.id, j.id) ?? []);
  const outlets = r.power.filter((j) => j.kind === 'outlet').length;
  return spareWords({ ports: ports(r.free), slots: ports(r.slots) })
    || (r.rest.length ? count(r.rest.length, 'unused port') : '')
    || (outlets ? count(outlets, 'free outlet') : r.power.length ? count(r.power.length, 'free power inlet') : '');
}

/** The jacks left for this lead. The power inlet on a switch doesn't count unless it is power that is being plugged in. */
export function roomOn(site: Site, live: SiteLive, d: Device, other: CableEnd | null, mine = ''): Room {
  const all = jacksOf(site, d, isPanel(d) ? usualSide(site, d, other, mine) : 'front', other, mine);
  const data = all.filter((j) => !isPowerPort(j.kind) && !j.misfit);
  return sortOut(site, live, d, data.length ? data : all);
}
export const isFull = (r: Room): boolean => !easyOnes(r).length && !r.own.length && !r.off.length && !r.seen.length;
/** Whether the device this end is on has another jack for it. If not, the question is which device, not which jack. */
export function hasOther(site: Site, live: SiteLive, at: JackEnd, other: CableEnd | null, mine = ''): boolean {
  const d = lookup(site).device.get(at.deviceId);
  const power = isPowerPort(kindAt(site, at) ?? 'rj45');
  return !!d && (['front', 'back'] as const).some((side) => !isFull({ ...sortOut(site, live, d, jacksOf(site, d, side, other, mine).filter((j) => isPowerPort(j.kind) === power)), own: [] }));
}
/** What to say about the room on a device, beside its name. `other` is what the lead is already plugged into. */
export function roomLine(site: Site, d: Device, r: Room, other: CableEnd | null = null): string {
  const [t, far] = [templateOf(site, d), kindAt(site, other)];
  const fits = far ? [...portsOf(t).values()].filter((p) => !whyNotJoin(p.kind, far)) : networkPorts(t);
  if (far && !fits.length) return far === 'outlet' ? 'No power socket' : takesPower(far) ? 'No power outlets' : 'Nothing fits';
  const only = fits.length === 1;
  if (isFull(r)) return only ? 'Already plugged in' : 'Nothing free';
  if (only && easyOnes(r).length) return 'Free';
  return (r.free.length ? count(r.free.length, 'free port') : roomWords(site, d, r)) || inWords(r);
}

/** Everything with a jack in it, the likeliest first: the same rack for a patch lead, the building for the back of a panel. */
export function likely(site: Site, live: SiteLive, other: CableEnd | null, mine = ''): Device[] {
  const l = lookup(site);
  const near = other?.type === 'port' ? l.device.get(other.deviceId) : undefined;
  const wall = other?.type === 'port' && isPanel(near) && other.side === 'back';
  const rackOf = (d: Device | undefined): string => (d?.place.type === 'rack' ? d.place.rackId : '');
  const rank = (d: Device): number => {
    if (d.id === near?.id) return 8;
    if (isFull(roomOn(site, live, d, other, mine))) return 9;
    if (wall) return !OUT_THERE.has(d.kind) ? 3 : l.cablesOf.has(d.id) ? 1 : 0; // nothing plugged in at all is the best guess
    return !rackOf(d) ? 3 : rackOf(d) === rackOf(near) ? 0 : 1;
  };
  const inOrder = [...site.racks.flatMap((r) => l.inRack.get(r.id) ?? []), ...[...l.loose].sort((a, b) => a.name.localeCompare(b.name, 'en-AU', { numeric: true }))];
  return inOrder.filter((d) => portsOf(templateOf(site, d)).size > 0).map((d) => ({ d, rank: rank(d) })).sort((a, b) => a.rank - b.rank).map((x) => x.d);
}

/** Why a chosen end can't be used any more: someone else may have changed the site while the window was open. */
export function troubleAt(site: Site, e: CableEnd | null, mine = ''): 'gone' | 'taken' | null {
  if (e?.type !== 'port') return null;
  if (!portInfo(site, e.deviceId, e.portId)) return 'gone';
  const cable = lookup(site).cableAt.get(endKey(e.deviceId, e.portId, e.side));
  return cable && cable.id !== mine ? 'taken' : null;
}

/** Why these two can't be joined by one cable, or null when they can. */
export function misfit(site: Site, a: CableEnd | null, b: CableEnd | null): string | null {
  const [x, y] = [kindAt(site, a), kindAt(site, b)];
  if (a && b && !x && !y) return 'One end has to be a jack on something in the record.';
  return x && y ? whyNotJoin(x, y) : null;
}

/** The cable most people would reach for between these two. */
export function usualBetween(site: Site, a: CableEnd | null, b: CableEnd | null): CableKind {
  const [x, y] = [kindAt(site, a), kindAt(site, b)];
  const known = x ?? y;
  if (!known) return 'cat6';
  // An SFP slot with a wall or the street on the other end is taking fibre, not a short direct attach lead.
  const unknown = known === 'sfp' || known === 'qsfp' ? 'fiber' : known;
  return usualCable(x ?? unknown, y ?? unknown);
}

const family = (k: CableKind): string => (k.startsWith('cat') || k === 'phone' || k === 'console' ? 'copper' : k.startsWith('fiber') ? 'fibre' : k);
/** False when a type makes no sense for these ports, such as a power lead in a network port. Cat 5e in place of Cat 6 is fine. */
export const suits = (kind: CableKind, usual: CableKind): boolean => kind === 'other' || usual === 'other' || family(kind) === family(usual);
