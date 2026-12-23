// What the map has to draw, before anything has a position: the things, the leads between them, and which thing hangs off which.
import { lookup, portInfo, portName, portsOf, templateOf } from '../../../../shared/lookup.ts';
import type { Cable, Device, DeviceKind, Site } from '../../../../shared/schema.ts';
import { followFrom, isNetworkRun, networkMap, type Link } from '../../../../shared/trace.ts';
import { DEVICE_KINDS } from '../../../../shared/words.ts';

/** 'internet' is where a cable comes in from the street; 'place' is a far end known only in words, such as a wall jack. */
export type ThingKind = DeviceKind | 'internet' | 'place';

export type Thing = {
  id: string;
  name: string;
  kind: ThingKind;
  /** null for the internet and for places. */
  device: Device | null;
  /** The cable that ends here, for the internet and for places. */
  cableId: string | null;
  room: string;
  /** Gear that other things hang off gets a plate. Everything else is a line of text at the end of a cable. */
  plate: boolean;
  /** The thing it hangs off, and the lead between them. */
  up: { id: string; lead: string } | null;
  /** What hangs off it, in the order of its own ports. */
  kids: string[];
};

/**
 * feed: on the way to the internet. aside: a real cable that leads somewhere the internet is not recorded.
 * spare: joins a second way in. round: a second way round between the same gear. also: a second lead to something at the end.
 */
export type Role = 'feed' | 'aside' | 'spare' | 'round' | 'also';

export type End = { thing: string; portId: string | null; /** What is printed on the port, or ''. */ port: string };
export type Lead = {
  id: string;
  role: Role;
  /** `from` is the end nearer the internet. */
  from: End;
  to: End;
  /** Every cable in the run, in order from `from`. Patch panels are folded away. */
  cables: string[];
  color: string;
  /** One of its cables has been flagged. */
  look: boolean;
};

export type Room = { id: string; name: string };
export type Wiring = {
  things: Map<string, Thing>;
  leads: Map<string, Lead>;
  leadsOf: Map<string, string[]>;
  /** Everything the internet comes in through, biggest network first. */
  roots: string[];
  /** Cabled together, with no recorded way to the internet. The first thing in each. */
  islands: string[];
  /** Nothing plugged in at all. */
  loose: string[];
  /** In the order the site keeps them. */
  rooms: Room[];
};

export const NO_ROOM: Room = { id: '-', name: 'No room yet' };
/** Far ends known only in words are not in a room, so they are listed together. */
const PLACES: Room = { id: 'places', name: 'Wall jacks and other places' };
const NOT_ON_A_NETWORK = new Set<DeviceKind>(['patch-panel', 'cable-manager', 'shelf', 'blank']);
const FIRST_IN_LINE: DeviceKind[] = ['modem', 'router', 'firewall', 'switch'];
const passesOn = (kind: ThingKind): boolean => kind === 'internet' || (kind !== 'place' && FIRST_IN_LINE.includes(kind));

const cache = new WeakMap<Site, Wiring>();

/** Reads the wiring out of the record. Built once for each version of a site. */
export function wiringOf(site: Site): Wiring {
  const hit = cache.get(site);
  if (hit) return hit;
  const w = read(site);
  cache.set(site, w);
  return w;
}

function read(site: Site): Wiring {
  const l = lookup(site);
  const m = networkMap(site);
  const w: Wiring = { things: new Map(), leads: new Map(), leadsOf: new Map(), roots: [], islands: [], loose: [], rooms: [] };
  const rooms = roomsOf(site);
  const add = (t: Omit<Thing, 'plate' | 'up' | 'kids'>): Thing => {
    const thing: Thing = { ...t, plate: false, up: null, kids: [] };
    w.things.set(t.id, thing);
    return thing;
  };
  for (const d of site.devices) {
    if (NOT_ON_A_NETWORK.has(d.kind) || (d.kind === 'pdu' && ![...portsOf(templateOf(site, d)).values()].some((p) => p.kind === 'rj45'))) continue;
    add({ id: d.id, name: d.name, kind: d.kind, device: d, cableId: null, room: rooms.of(d) });
  }
  const connect = (id: string, role: Role, from: End, to: End, cables: string[]): Lead => {
    const run = cables.map((c) => l.cable.get(c) as Cable);
    const lead: Lead = { id, role, from, to, cables, color: run[0].color, look: run.some((c) => c.status === 'flagged') };
    w.leads.set(id, lead);
    for (const e of [from, to]) { const list = w.leadsOf.get(e.thing); if (list) list.push(id); else w.leadsOf.set(e.thing, [id]); }
    return lead;
  };
  const portAt = (e: { deviceId: string; portId: string }): End => ({ thing: e.deviceId, portId: e.portId, port: portName(site, e.deviceId, e.portId) });
  const hang = (parent: string, child: string, lead: string): void => {
    (w.things.get(child) as Thing).up = { id: parent, lead };
    w.things.get(parent)?.kids.push(child);
  };

  // Where the internet comes in, and far ends known only in words.
  const waysIn = new Map<string, Lead[]>();
  const words: { lead: Lead; at: string }[] = [];
  for (const c of site.cables) for (const e of [c.a, c.b]) {
    if (e.type !== 'port' || !w.things.has(e.deviceId) || !portInfo(site, e.deviceId, e.portId)) continue;
    const run = followFrom(site, e);
    if (!isNetworkRun(site, run)) continue;
    if (run.end.type === 'internet') {
      const id = `internet.${c.id}`;
      add({ id, name: run.end.text, kind: 'internet', device: null, cableId: run.cables[run.cables.length - 1], room: (w.things.get(e.deviceId) as Thing).room });
      const lead = connect(id, 'feed', { thing: id, portId: null, port: '' }, portAt(e), [...run.cables].reverse());
      waysIn.set(e.deviceId, [...(waysIn.get(e.deviceId) ?? []), lead]);
    } else if (run.end.type === 'place') {
      const id = `place.${c.id}`;
      const last = run.cables[run.cables.length - 1];
      add({ id, name: run.end.text, kind: 'place', device: null, cableId: last, room: PLACES.id });
      words.push({ lead: connect(id, 'feed', portAt(e), { thing: id, portId: null, port: '' }, run.cables), at: e.deviceId });
    }
  }

  // The way the internet spreads, exactly as the rest of Farend works it out.
  const inTree = new Set<string>();
  const join = (k: Link, from: string, role: Role): string => {
    const [near, far] = k.a.deviceId === from ? [k.a, k.b] : [k.b, k.a];
    connect(k.id, role, portAt(near), portAt(far), near === k.a ? k.cables : [...k.cables].reverse());
    return far.deviceId;
  };
  for (const [id, up] of m.parent) {
    if (!w.things.has(id)) continue;
    if (up && w.things.has(up.deviceId)) { inTree.add(up.link.id); join(up.link, up.deviceId, 'feed'); hang(up.deviceId, id, up.link.id); } else w.roots.push(id);
  }
  // Things behind gear that does not pass the internet on, such as cameras plugged into a recorder, still hang where they are plugged in.
  const placed = new Set([...m.parent.keys()]);
  const spread = (from: string[], role: Role): void => {
    for (let i = 0; i < from.length; i++) for (const k of m.linksOf.get(from[i]) ?? []) {
      const next = k.a.deviceId === from[i] ? k.b.deviceId : k.a.deviceId;
      if (placed.has(next) || !w.things.has(next)) continue;
      placed.add(next);
      inTree.add(k.id);
      join(k, from[i], role);
      hang(from[i], next, k.id);
      from.push(next);
    }
  };
  spread([...placed], 'aside');
  for (const d of [...site.devices].sort((a, b) => rank(a, m.linksOf) - rank(b, m.linksOf))) {
    if (placed.has(d.id) || !w.things.has(d.id) || !m.linksOf.has(d.id)) continue;
    placed.add(d.id);
    w.islands.push(d.id);
    spread([d.id], 'aside');
  }
  for (const { lead, at } of words) {
    if (!placed.has(at)) { placed.add(at); w.islands.push(at); }
    if (!m.parent.has(at)) lead.role = 'aside';
    hang(at, lead.to.thing, lead.id);
  }
  for (const [id, t] of w.things) if (t.device && !placed.has(id)) w.loose.push(id);

  // Whatever is left joins things that already have a place.
  const loops = new Set(m.extra.map((k) => k.id));
  for (const k of m.links) {
    if (inTree.has(k.id) || !w.things.has(k.a.deviceId) || !w.things.has(k.b.deviceId)) continue;
    const both = [k.a, k.b].every((e) => DEVICE_KINDS[(l.device.get(e.deviceId) as Device).kind].forwards);
    const nearA = (m.depth.get(k.a.deviceId) ?? 99) <= (m.depth.get(k.b.deviceId) ?? 99);
    // Gear with a line of its own hangs off nothing, but its main way can still be through something else: a fibre box on its first port, with a backup straight into the second.
    const isMain = [k.a, k.b].some((e) => m.way.get(e.deviceId)?.link === k);
    join(k, (nearA ? k.a : k.b).deviceId, isMain ? 'feed' : loops.has(k.id) ? 'round' : !both ? 'also' : m.parent.has(k.a.deviceId) ? 'spare' : 'round');
  }
  for (const [id, leads] of waysIn) for (const lead of leads) if (m.way.get(id) || lead.to.portId !== m.entries.get(id)?.portId) lead.role = 'spare';

  sortKids(site, w);
  markPlates(w);
  const sizes = new Map(w.roots.map((id) => [id, sizeOf(w, id)]));
  w.roots.sort((a, b) => (sizes.get(b) as number) - (sizes.get(a) as number));
  const used = new Set([...w.things.values()].map((t) => t.room));
  w.rooms = rooms.all.filter((r) => used.has(r.id));
  return w;
}

/** Rooms in the site's own order. Gear in a rack that has no room yet goes under the rack's name. */
function roomsOf(site: Site): { all: Room[]; of: (d: Device) => string } {
  const l = lookup(site);
  const all: Room[] = [...site.rooms, ...site.racks.filter((r) => !r.roomId || !l.room.has(r.roomId)).map((r) => ({ id: `rack.${r.id}`, name: r.name })), PLACES, NO_ROOM];
  return {
    all,
    of: (d) => {
      if (d.place.type === 'room') return d.place.roomId && l.room.has(d.place.roomId) ? d.place.roomId : NO_ROOM.id;
      const rack = l.rack.get(d.place.rackId);
      return !rack ? NO_ROOM.id : rack.roomId && l.room.has(rack.roomId) ? rack.roomId : `rack.${rack.id}`;
    },
  };
}

/** Which thing a group with no internet should start from: internet boxes, routers, firewalls, switches, then whatever has the most cables. */
function rank(d: Device, linksOf: Map<string, Link[]>): number {
  const i = FIRST_IN_LINE.indexOf(d.kind);
  return (i < 0 ? 100_000 : i * 10_000) - Math.min(9_999, linksOf.get(d.id)?.length ?? 0);
}

function sortKids(site: Site, w: Wiring): void {
  const order = (t: Thing, kid: string): number => {
    const lead = w.leads.get((w.things.get(kid)?.up as { lead: string }).lead) as Lead;
    const port = lead.from.portId && t.device ? portsOf(templateOf(site, t.device)).get(lead.from.portId) : undefined;
    return port ? templateOf(site, t.device as Device).groups.indexOf(port.group) * 1000 + port.index : 1e6;
  };
  for (const t of w.things.values()) {
    if (t.kids.length < 2) continue;
    const at = new Map(t.kids.map((k) => [k, order(t, k)]));
    t.kids.sort((a, b) => (at.get(a) as number) - (at.get(b) as number));
  }
}

/** More leads than this to the one thing behind it would not fit under the icon of a line of text, so it gets a plate too. */
const MOST_BEHIND = 6;

/** Works outwards from the ends, so a long chain can't run out of stack. */
function markPlates(w: Wiring): void {
  const between = (a: string, b: string): number => (w.leadsOf.get(b) ?? []).filter((x) => { const l = w.leads.get(x) as Lead; return l.from.thing === a || l.to.thing === a; }).length;
  const order: string[] = [...w.roots, ...w.islands];
  for (let i = 0; i < order.length; i++) order.push(...(w.things.get(order[i]) as Thing).kids);
  for (const id of order.reverse()) {
    const t = w.things.get(id) as Thing;
    const kids = t.kids.map((k) => w.things.get(k) as Thing);
    t.plate = passesOn(t.kind) || t.kids.length > 1 || kids.some((k) => k.plate || k.kids.length > 0 || between(id, k.id) > MOST_BEHIND);
  }
  for (const id of [...w.roots, ...w.islands]) (w.things.get(id) as Thing).plate = true;
  for (const id of w.loose) { const t = w.things.get(id) as Thing; t.plate = passesOn(t.kind); }
}

const leadsOn = (w: Wiring, id: string): Lead[] => (w.leadsOf.get(id) ?? []).map((x) => w.leads.get(x) as Lead);
/** The lead a thing gets out to the internet by, whether it hangs off that or not. */
export const wayOut = (w: Wiring, id: string): Lead | undefined => { const up = w.things.get(id)?.up; return up ? w.leads.get(up.lead) : leadsOn(w, id).find((k) => k.role === 'feed' && k.to.thing === id); };
/** The line from the street that a thing is drawn behind: its main one, when it has several. */
export function streetLead(w: Wiring, id: string): Lead | undefined {
  const lines = leadsOn(w, id).filter((k) => w.things.get(k.from.thing)?.kind === 'internet');
  return lines.find((k) => k.role === 'feed') ?? lines[0];
}

/** How many things hang off this one, itself included. */
export function sizeOf(w: Wiring, id: string): number {
  const all = [id];
  for (let i = 0; i < all.length; i++) all.push(...(w.things.get(all[i]) as Thing).kids);
  return all.length;
}
