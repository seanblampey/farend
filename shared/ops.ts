// The only way a site's record changes: a list of small operations, checked and applied here.
// The server, the website (so edits feel instant) and the sample site all run this same code.
import { portsOf } from './faceplate.ts';
import { modelWords } from './live/names.ts';
import { describeEnd, endKey, isPanel, lookup, portInfo, templateOf, unitsHigh, whereIs, whichPort } from './lookup.ts';
import { EMPTY_NOTE, RACK_WIDTH, nowIso } from './make.ts';
import { MOST_IN_SITE, type Cable, type CableEnd, type Device, type Op, type PhotoOn, type Place, type Site, type Template } from './schema.ts';
import { PORT_KINDS, count, listOf, takesPower } from './words.ts';

export type OpProblem =
  | 'missing' // the thing it refers to is not there (any more)
  | 'exists' // that id is already used
  | 'port-busy' // there is already a cable in that jack
  | 'no-such-port' | 'needs-a-port' | 'same-port'
  | 'does-not-fit' // too tall, too wide or outside the rack
  | 'space-taken' // something is already there
  | 'ports-in-use' // changing the equipment type would strand cables
  | 'too-many'; // more than a site may hold

export class OpError extends Error {
  problem: OpProblem;
  index: number;
  constructor(problem: OpProblem, message: string, index = 0) {
    super(message);
    this.name = 'OpError';
    this.problem = problem;
    this.index = index;
  }
}

export type Applied = {
  site: Site;
  /** Running these puts everything back. */
  undo: Op[];
};

type Draft = Site & { jacks: Map<string, string> };

const pick = <T extends object>(from: T, keys: object): Partial<T> =>
  Object.fromEntries(Object.keys(keys).map((k) => [k, from[k as keyof T]])) as Partial<T>;

const gone = (what: string): OpError => new OpError('missing', `That ${what} is no longer there. Someone may have removed it.`);

function find<T extends { id: string }>(list: T[], id: string, what: string): number {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) throw gone(what);
  return i;
}

const insert = <T>(list: T[], x: T, at = list.length): void => { list.splice(at, 0, x); };

function mustBeNew(list: { id: string }[], id: string, what: string): void {
  if (list.some((x) => x.id === id)) throw new OpError('exists', `That ${what} has already been added.`);
}

const span = (d: Device, t: Template) => {
  if (d.place.type !== 'rack') return null;
  const full = t.form === 'rack';
  return {
    rackId: d.place.rackId, side: d.place.side, lo: d.place.u, hi: d.place.u + unitsHigh(t) - 1,
    left: full ? 0 : d.place.offset, right: full ? Infinity : d.place.offset + t.width, shelf: t.kind === 'shelf', full,
  };
};

/** Why a device can't go where it is asking to go, or null when it can. */
export function whyNot(site: Pick<Site, 'racks' | 'devices' | 'templates'>, d: Device): OpError | null {
  const t = site.templates[d.templateId];
  if (!t) return new OpError('missing', 'That type of equipment is not in this site yet.');
  const me = span(d, t);
  if (!me) return null;
  const rack = site.racks.find((r) => r.id === me.rackId);
  if (!rack) return new OpError('missing', 'That rack is no longer there.');
  if (me.hi > rack.units) return new OpError('does-not-fit', `${d.name} needs ${count(me.hi - me.lo + 1, 'unit')}, which runs past the top of ${rack.name}.`);
  const inside = RACK_WIDTH[rack.inches];
  if (t.width > inside + 1) return new OpError('does-not-fit', `${d.name} is too wide for ${rack.name}.`);
  if (!me.full && me.right > inside - 20) return new OpError('does-not-fit', `${d.name} would stick out past the side of ${rack.name}.`);
  for (const o of site.devices) {
    if (o.id === d.id || o.place.type !== 'rack' || o.place.rackId !== me.rackId) continue;
    const it = span(o, site.templates[o.templateId] ?? t);
    if (!it || it.side !== me.side || it.lo > me.hi || it.hi < me.lo) continue;
    if ((it.shelf && !me.full) || (me.shelf && !it.full)) continue; // small gear sits on shelves
    if (it.left >= me.right || it.right <= me.left) continue;
    return new OpError('space-taken', `${o.name} is already in unit ${Math.max(it.lo, me.lo)} of ${rack.name}.`);
  }
  return null;
}

function checkRoom(s: Draft, id: string | null | undefined): void {
  if (id && !s.rooms.some((r) => r.id === id)) throw gone('room');
}

function checkPlace(s: Draft, d: Device): void {
  if (d.place.type === 'room') checkRoom(s, d.place.roomId);
  const problem = whyNot(s, d);
  if (problem) throw problem;
}

function checkEnds(s: Draft, c: Cable): void {
  if (c.a.type !== 'port' && c.b.type !== 'port') throw new OpError('needs-a-port', 'A cable has to be plugged into at least one port we know about.');
  const keys: string[] = [];
  for (const e of [c.a, c.b]) {
    if (e.type !== 'port') continue;
    const d = s.devices.find((x) => x.id === e.deviceId);
    if (!d) throw new OpError('missing', 'The device on one end of that cable is no longer there.');
    const t = s.templates[d.templateId];
    const port = t && portsOf(t).get(e.portId);
    if (!port || (e.side === 'back' && !isPanel(d))) throw new OpError('no-such-port', `${d.name} does not have that port.`);
    const key = endKey(e.deviceId, e.portId, e.side);
    const other = s.jacks.get(key);
    if (other && other !== c.id) throw new OpError('port-busy', `${d.name} port ${d.ports[e.portId]?.label || port.label} already has a cable in it.`);
    keys.push(key);
  }
  if (keys.length === 2 && keys[0] === keys[1]) throw new OpError('same-port', 'A cable can’t have both ends in the same port.');
}

const plug = (s: Draft, c: Cable): void => { for (const e of [c.a, c.b]) if (e.type === 'port') s.jacks.set(endKey(e.deviceId, e.portId, e.side), c.id); };
const unplug = (s: Draft, c: Cable): void => { for (const e of [c.a, c.b]) if (e.type === 'port') s.jacks.delete(endKey(e.deviceId, e.portId, e.side)); };
const touches = (e: CableEnd, deviceId: string): boolean => e.type === 'port' && e.deviceId === deviceId;

/** Is the thing a photo is of really there? */
function checkSubject(s: Draft, on: PhotoOn): void {
  const device = on.type === 'device' || on.type === 'port' ? s.devices.find((d) => d.id === on.deviceId) : undefined;
  const there = on.type === 'site' || (on.type === 'rack' && s.racks.some((r) => r.id === on.rackId)) || (on.type === 'cable' && s.cables.some((c) => c.id === on.cableId))
    || (device && (on.type === 'device' || (on.type === 'port' && portsOf(s.templates[device.templateId]).has(on.portId))));
  if (!there) throw new OpError('missing', 'What that photo is of is no longer there. Someone may have removed it.');
}

type Removed = { deviceId?: string; rackId?: string; cables?: Set<string> };

function photoIsOn(on: PhotoOn, removed: Removed): boolean {
  if (on.type === 'device' || on.type === 'port') return on.deviceId === removed.deviceId;
  if (on.type === 'rack') return on.rackId === removed.rackId;
  return on.type === 'cable' && !!removed.cables?.has(on.cableId);
}

function dropPhotos(s: Draft, removed: Removed): Op[] {
  const undo: Op[] = s.photos.flatMap((photo, at) => (photoIsOn(photo.on, removed) ? [{ op: 'photo.add', photo, at }] : []));
  if (undo.length) s.photos = s.photos.filter((p) => !photoIsOn(p.on, removed));
  return undo;
}

/** The device without notes on ports its type does not have. */
function withoutStrayNotes(d: Device, t: Template): Device {
  const have = portsOf(t);
  const notes = Object.entries(d.ports);
  return notes.every(([p]) => have.has(p)) ? d : { ...d, ports: Object.fromEntries(notes.filter(([p]) => have.has(p))) };
}

/**
 * Settles a device in after its equipment type changes. Cables must still have somewhere to plug in. Notes on ports
 * it no longer has are dropped, and photos of those ports become photos of the device.
 */
function settle(s: Draft, i: number): Op[] {
  const old = s.devices[i];
  const t = s.templates[old.templateId];
  const have = portsOf(t);
  const lost = s.cables.filter((c) => [c.a, c.b].some((e) => e.type === 'port' && e.deviceId === old.id && !have.has(e.portId)));
  if (lost.length) throw new OpError('ports-in-use', `${count(lost.length, 'cable')} on ${old.name} would have nowhere to plug in. Unplug them first.`);
  s.devices[i] = withoutStrayNotes(old, t);
  const undo: Op[] = Object.entries(old.ports).flatMap(([portId, patch]) => (have.has(portId) ? [] : [{ op: 'port.update', deviceId: old.id, portId, patch }]));
  s.photos = s.photos.map((p) => {
    if (p.on.type !== 'port' || p.on.deviceId !== old.id || have.has(p.on.portId)) return p;
    undo.push({ op: 'photo.update', id: p.id, patch: { on: p.on } });
    return { ...p, on: { type: 'device', deviceId: old.id } };
  });
  return undo;
}

/** Applies one operation to the draft and returns what would undo it. */
function step(s: Draft, op: Op): Op[] {
  switch (op.op) {
    case 'site.update': {
      const undo = pick(s, op.patch);
      Object.assign(s, op.patch);
      return [{ op: 'site.update', patch: undo }];
    }
    case 'room.add': {
      mustBeNew(s.rooms, op.room.id, 'room');
      insert(s.rooms, op.room, op.at);
      return [{ op: 'room.remove', id: op.room.id }];
    }
    case 'room.update': {
      const i = find(s.rooms, op.id, 'room');
      const old = s.rooms[i];
      s.rooms[i] = { ...old, ...op.patch };
      return [{ op: 'room.update', id: op.id, patch: pick(old, op.patch) }];
    }
    case 'room.remove': {
      const i = find(s.rooms, op.id, 'room');
      const [room] = s.rooms.splice(i, 1);
      const undo: Op[] = [{ op: 'room.add', room, at: i }];
      s.racks = s.racks.map((r) => {
        if (r.roomId !== op.id) return r;
        undo.push({ op: 'rack.update', id: r.id, patch: { roomId: op.id } });
        return { ...r, roomId: null };
      });
      s.devices = s.devices.map((d) => {
        if (d.place.type !== 'room' || d.place.roomId !== op.id) return d;
        undo.push({ op: 'device.update', id: d.id, patch: { place: d.place } });
        return { ...d, place: { ...d.place, roomId: null } };
      });
      return undo;
    }
    case 'rack.add': {
      mustBeNew(s.racks, op.rack.id, 'rack');
      checkRoom(s, op.rack.roomId);
      insert(s.racks, op.rack, op.at);
      return [{ op: 'rack.remove', id: op.rack.id }];
    }
    case 'rack.update': {
      const i = find(s.racks, op.id, 'rack');
      const old = s.racks[i];
      checkRoom(s, op.patch.roomId);
      s.racks[i] = { ...old, ...op.patch };
      if (op.patch.units != null || op.patch.inches != null) {
        for (const d of s.devices) if (d.place.type === 'rack' && d.place.rackId === op.id) checkPlace(s, d);
      }
      return [{ op: 'rack.update', id: op.id, patch: pick(old, op.patch) }];
    }
    case 'rack.remove': {
      const i = find(s.racks, op.id, 'rack');
      const [rack] = s.racks.splice(i, 1);
      const undo: Op[] = [{ op: 'rack.add', rack, at: i }];
      s.devices = s.devices.map((d) => {
        if (d.place.type !== 'rack' || d.place.rackId !== op.id) return d;
        undo.push({ op: 'device.update', id: d.id, patch: { place: d.place } });
        return { ...d, place: { type: 'room', roomId: rack.roomId, spot: `Was in ${rack.name}`.slice(0, 160) } };
      });
      undo.push(...dropPhotos(s, { rackId: op.id }));
      return undo;
    }
    case 'template.put': {
      const old = s.templates[op.template.id];
      s.templates[op.template.id] = op.template;
      if (!old) return [];
      const undo: Op[] = [{ op: 'template.put', template: old }];
      s.devices.forEach((d, i) => {
        if (d.templateId !== op.template.id) return;
        undo.push(...settle(s, i));
        checkPlace(s, d);
      });
      return undo;
    }
    case 'device.add': {
      mustBeNew(s.devices, op.device.id, 'device');
      checkPlace(s, op.device);
      insert(s.devices, withoutStrayNotes(op.device, s.templates[op.device.templateId]), op.at);
      return [{ op: 'device.remove', id: op.device.id }];
    }
    case 'device.update': {
      const i = find(s.devices, op.id, 'device');
      const old = s.devices[i];
      const undo: Op[] = [{ op: 'device.update', id: op.id, patch: pick(old, op.patch) }];
      if (op.patch.kind && op.patch.kind !== old.kind && isPanel(old)) {
        const backs = s.cables.some((c) => [c.a, c.b].some((e) => e.type === 'port' && e.deviceId === op.id && e.side === 'back'));
        if (backs) throw new OpError('ports-in-use', `${old.name} still has cables punched down on the back. Unplug them first.`);
      }
      s.devices[i] = { ...old, ...op.patch };
      if (op.patch.place || op.patch.templateId) checkPlace(s, s.devices[i]);
      if (op.patch.templateId && op.patch.templateId !== old.templateId) undo.push(...settle(s, i));
      return undo;
    }
    case 'device.remove': {
      const i = find(s.devices, op.id, 'device');
      const [device] = s.devices.splice(i, 1);
      const undo: Op[] = [{ op: 'device.add', device, at: i }];
      const cables = new Set<string>();
      s.cables.forEach((cable, at) => {
        if (!touches(cable.a, op.id) && !touches(cable.b, op.id)) return;
        unplug(s, cable);
        cables.add(cable.id);
        undo.push({ op: 'cable.add', cable, at });
      });
      if (cables.size) s.cables = s.cables.filter((c) => !cables.has(c.id));
      undo.push(...dropPhotos(s, { deviceId: op.id, cables }));
      return undo;
    }
    case 'port.update': {
      const i = find(s.devices, op.deviceId, 'device');
      const d = s.devices[i];
      const t = s.templates[d.templateId];
      const old = d.ports[op.portId] ?? EMPTY_NOTE;
      if (!t || !portsOf(t).has(op.portId)) throw new OpError('no-such-port', `${d.name} does not have that port.`);
      const next = { ...old, ...op.patch };
      const ports = { ...d.ports };
      if (!next.label && !next.vlan && !next.note && !next.off) delete ports[op.portId];
      else ports[op.portId] = next;
      s.devices[i] = { ...d, ports };
      return [{ op: 'port.update', deviceId: op.deviceId, portId: op.portId, patch: pick(old, op.patch) }];
    }
    case 'cable.add': {
      mustBeNew(s.cables, op.cable.id, 'cable');
      checkEnds(s, op.cable);
      insert(s.cables, op.cable, op.at);
      plug(s, op.cable);
      return [{ op: 'cable.remove', id: op.cable.id }];
    }
    case 'cable.update': {
      const i = find(s.cables, op.id, 'cable');
      const old = s.cables[i];
      const next = { ...old, ...op.patch };
      if (op.patch.a || op.patch.b) {
        unplug(s, old);
        checkEnds(s, next);
        plug(s, next);
      }
      s.cables[i] = next;
      return [{ op: 'cable.update', id: op.id, patch: pick(old, op.patch) }];
    }
    case 'cable.remove': {
      const i = find(s.cables, op.id, 'cable');
      const [cable] = s.cables.splice(i, 1);
      unplug(s, cable);
      return [{ op: 'cable.add', cable, at: i }, ...dropPhotos(s, { cables: new Set([op.id]) })];
    }
    case 'photo.add': {
      mustBeNew(s.photos, op.photo.id, 'photo');
      checkSubject(s, op.photo.on);
      insert(s.photos, op.photo, op.at);
      return [{ op: 'photo.remove', id: op.photo.id }];
    }
    case 'photo.update': {
      const i = find(s.photos, op.id, 'photo');
      const old = s.photos[i];
      if (op.patch.on) checkSubject(s, op.patch.on);
      s.photos[i] = { ...old, ...op.patch };
      return [{ op: 'photo.update', id: op.id, patch: pick(old, op.patch) }];
    }
    case 'photo.remove': {
      const i = find(s.photos, op.id, 'photo');
      const [photo] = s.photos.splice(i, 1);
      return [{ op: 'photo.add', photo, at: i }];
    }
  }
}

/**
 * Applies operations in order and returns a new site; the one passed in is never changed.
 * All or nothing: if any operation is refused, an OpError is thrown and nothing happens.
 */
export function applyOps(site: Site, ops: Op[], at: string = nowIso()): Applied {
  const s: Draft = {
    ...site, rooms: [...site.rooms], racks: [...site.racks], templates: { ...site.templates },
    devices: [...site.devices], cables: [...site.cables], photos: [...site.photos], jacks: new Map(),
  };
  for (const c of s.cables) plug(s, c);
  const undo: Op[][] = [];
  ops.forEach((op, i) => {
    try {
      undo.push(step(s, op));
    } catch (e) {
      if (e instanceof OpError) e.index = i;
      throw e;
    }
  });
  for (const part of Object.keys(MOST_IN_SITE) as (keyof typeof MOST_IN_SITE)[]) {
    const most = MOST_IN_SITE[part];
    if (s[part].length > most) throw new OpError('too-many', `A site can hold ${most.toLocaleString('en-AU')} ${part} at most. Split it into two sites.`);
  }
  const { jacks: _jacks, ...rest } = s;
  return { site: { ...rest, version: site.version + 1, updatedAt: at }, undo: undo.reverse().flat() };
}

/** One plain sentence for the history list. Undo says it too: 'Undone: moved Till 1 to Office'. */
export function describeOps(before: Site, after: Site, ops: Op[]): string {
  const told = worthSaying(before, ops);
  if (!told.length) return 'Made some changes';
  if (told.every(isOrder)) return 'Changed the order of the racks';
  return told.length === 1 && told[0].op !== 'device.remove' ? sayOne(before, after, told[0]) : saySeveral(before, after, told, rackFor(before, ops));
}

const rackOf = (p: Place | undefined): string => (p?.type === 'rack' ? p.rackId : '');
const roomOf = (p: Place | undefined): string => (p?.type === 'room' ? p.roomId ?? '' : '');
/** Only where it stands in the row. */
const isOrder = (o: Op): boolean => o.op === 'rack.update' && Object.keys(o.patch).join() === 'order';
/** What they all have in common, or '' when they don't. */
const shared = (all: string[]): string => (all.every((x) => x === all[0]) ? all[0] ?? '' : '');

type RackFor = { into: string; outOf: string; units: number };
/** The rack that all the gear went into, or came out of, and how tall it was made for that. */
function rackFor(before: Site, ops: Op[]): RackFor {
  const moves = ops.flatMap((o) => (o.op === 'device.update' && o.patch.place ? [{ from: rackOf(lookup(before).device.get(o.id)?.place), to: rackOf(o.patch.place) }] : []));
  const into = shared(moves.map((m) => m.to));
  const outOf = into ? '' : shared(moves.map((m) => m.from));
  return { into, outOf, units: ops.reduce((n, o) => (o.op === 'rack.update' && o.id === (into || outOf) ? o.patch.units ?? n : n), 0) };
}

/** Leaves out what comes along with something else: its equipment type, the shelf under it, space for it in the rack or the row, and its own notes and photos. */
function worthSaying(before: Site, ops: Op[]): Op[] {
  const { into, outOf } = rackFor(before, ops);
  const isShelf = (o: Op): boolean => (o.op === 'device.add' ? o.device.kind : o.op === 'device.remove' ? lookup(before).device.get(o.id)?.kind : '') === 'shelf';
  const cameOrWent = ops.filter((o) => (o.op === 'device.add' || o.op === 'device.remove') && !isShelf(o)).length;
  const fresh = new Set(ops.flatMap((o) => (o.op === 'rack.add' ? o.rack.id : o.op === 'device.add' ? o.device.id : o.op === 'cable.add' ? o.cable.id : [])));
  const swapped = new Set(ops.flatMap((o) => (o.op === 'device.update' && o.patch.templateId ? o.id : [])));
  const goesWithoutSaying = (o: Op): boolean => {
    switch (o.op) {
      case 'template.put': return true;
      case 'device.add': case 'device.remove': return isShelf(o) && cameOrWent < 2; // among several it is one more device
      case 'rack.update': return isOrder(o) || (!!o.patch.units && o.id === (into || outOf));
      case 'port.update': return swapped.has(o.deviceId);
      case 'photo.add': { const { on } = o.photo; return on.type !== 'site' && fresh.has(on.type === 'rack' ? on.rackId : on.type === 'cable' ? on.cableId : on.deviceId); }
      case 'photo.update': return !!o.patch.on;
      default: return false;
    }
  };
  return [ops.filter((o) => !goesWithoutSaying(o)), ops.filter((o) => o.op !== 'template.put'), ops].find((x) => x.length) ?? [];
}

/** What to call things: by the name they have now, or the one they had if they are gone. */
function callIt(before: Site, after: Site) {
  const [was, now] = [lookup(before), lookup(after)];
  const device = (id: string): string => (now.device.get(id) ?? was.device.get(id))?.name ?? 'a device';
  const rack = (id: string): string => (now.rack.get(id) ?? was.rack.get(id))?.name ?? 'a rack';
  const room = (id: string, first = now): string => (first.room.get(id) ?? was.room.get(id) ?? now.room.get(id))?.name ?? 'a room';
  /** 'Core switch port 17', and 'the port on Till 1' so that it doesn't sound like the till itself. */
  const port = (deviceId: string, portId: string, site = after): string => {
    const [which, kind] = [whichPort(site, deviceId, portId), portInfo(site, deviceId, portId)?.kind];
    return which ? `${device(deviceId)} ${which}` : `the ${kind && takesPower(kind) ? PORT_KINDS[kind].toLowerCase() : 'port'} on ${device(deviceId)}`;
  };
  const end = (e: CableEnd): string => describeEnd(e.type === 'port' && !now.device.has(e.deviceId) ? before : after, e);
  const cable = (c: Cable | undefined): string => (c ? `the cable between ${end(c.a)} and ${end(c.b)}` : 'a cable');
  const photo = (on: PhotoOn | undefined): string => {
    const of = !on ? '' : on.type === 'site' ? 'the site' : on.type === 'rack' ? rack(on.rackId) : on.type === 'port' ? port(on.deviceId, on.portId) : on.type === 'device' ? device(on.deviceId) : cable(was.cable.get(on.cableId));
    return `a photo${of && ` of ${of}`}`;
  };
  return { was, device, rack, room, port, end, cable, photo };
}

/** 'Confirmed' or 'Flagged' when nothing else was done to them. */
function markOf(ops: Op[]): string | undefined {
  const mark = shared(ops.map((o) => ((o.op === 'device.update' || o.op === 'cable.update') && Object.keys(o.patch).every((k) => k === 'status' || k === 'flag') ? o.patch.status ?? '' : '')));
  return mark === 'confirmed' ? 'Confirmed' : mark === 'flagged' ? 'Flagged' : undefined;
}

function sayOne(before: Site, after: Site, one: Exclude<Op, { op: 'device.remove' }>): string {
  const { was, device, rack, room, port, end, cable, photo } = callIt(before, after);
  switch (one.op) {
    case 'site.update': return one.patch.name && one.patch.name !== before.name ? `Renamed the site to ${one.patch.name}` : 'Changed the site details';
    case 'room.add': return `Added the room ${one.room.name}`;
    case 'room.update': return `Renamed the room ${room(one.id, was)} to ${room(one.id)}`;
    case 'room.remove': return `Removed the room ${room(one.id)}`;
    case 'rack.add': return `Added ${one.rack.name}`;
    case 'rack.update': {
      const [it, from, { name, units, roomId }] = [rack(one.id), was.rack.get(one.id), one.patch];
      if (from && name && name !== from.name) return `Renamed ${from.name} to ${name}`;
      if (units) return `Made ${it} ${count(units, 'unit')} tall`;
      if (roomId) return `Moved ${it} to ${room(roomId)}`;
      return roomId === null && from?.roomId ? `Moved ${it} out of ${room(from.roomId)}` : `Changed ${it}`;
    }
    case 'rack.remove': return `Removed ${rack(one.id)}`;
    case 'template.put': return `Updated the equipment type ${one.template.model}`;
    case 'device.add': return `Added ${one.device.name}`;
    case 'device.update': {
      const [it, from, { name, place, templateId }] = [device(one.id), was.device.get(one.id), one.patch];
      if (from && name && name !== from.name) return `Renamed ${from.name} to ${name}`;
      if (place?.type === 'rack') return `Moved ${it} to unit ${place.u} of ${rack(place.rackId)}`;
      if (from && place && (place.roomId || place.spot)) return `Moved ${it} to ${whereIs(after, { ...from, place })}`;
      const left = place && from && (from.place.type === 'rack' ? rack(from.place.rackId) : from.place.roomId ? room(from.place.roomId) : from.place.spot);
      if (left) return `Moved ${it} out of ${left}`;
      const t = templateId && templateId !== from?.templateId ? after.templates[templateId] : undefined;
      return t ? `Changed the equipment type of ${it} to ${modelWords(t.maker, t.model)}` : `${markOf([one]) ?? 'Changed'} ${it}`;
    }
    case 'port.update': {
      const [old, label] = [was.device.get(one.deviceId)?.ports[one.portId]?.label, one.patch.label];
      if (label && label !== old) return `Labelled ${port(one.deviceId, one.portId, before)} as ${label}`;
      return `${label === '' && old ? `Took the label ${old} off` : 'Changed'} ${port(one.deviceId, one.portId)}`;
    }
    case 'cable.add': return `Connected ${end(one.cable.a)} to ${end(one.cable.b)}`;
    case 'cable.update': {
      const old = was.cable.get(one.id);
      if (!old) return 'Changed a cable';
      const [a, b, oldA, oldB] = [one.patch.a ?? old.a, one.patch.b ?? old.b, old.a, old.b].map(end);
      if (a !== oldA && b !== oldB) return `Connected ${a} to ${b} instead of ${oldA} to ${oldB}`;
      if (a !== oldA) return `Connected ${b} to ${a} instead of ${oldA}`;
      return b !== oldB ? `Connected ${a} to ${b} instead of ${oldB}` : `${markOf([one]) ?? 'Changed'} ${cable(old)}`;
    }
    case 'cable.remove': { const c = was.cable.get(one.id); return c ? `Unplugged ${end(c.a)} from ${end(c.b)}` : 'Removed a cable'; }
    case 'photo.add': return `Added ${photo(one.photo.on)}`;
    case 'photo.update': return `Changed ${one.patch.on ? '' : 'the caption on '}${photo(after.photos.find((p) => p.id === one.id)?.on)}`;
    case 'photo.remove': return `Removed ${photo(before.photos.find((p) => p.id === one.id)?.on)}`;
  }
}

const split = <T>(list: T[], isIn: (x: T) => boolean): [T[], T[]] => [list.filter(isIn), list.filter((x) => !isIn(x))];

function saySeveral(before: Site, after: Site, told: Op[], { into, outOf, units }: RackFor): string {
  const { was, device, rack, room, end } = callIt(before, after);
  const all = <K extends Op['op']>(op: K) => told.filter((o): o is Extract<Op, { op: K }> => o.op === op);
  const list = (things: string[]): string => listOf(things, things.length);
  /** One thing among others is worth its name. Several are counted. */
  const some = <T>(found: T[], word: string, name?: (x: T) => string): string[] => (found.length === 1 && name ? [name(found[0])] : found.length ? [count(found.length, word)] : []);

  const [added, leads] = [all('device.add').map((o) => o.device), all('cable.add').map((o) => o.cable)];
  if (told.length === 2 && added.length && leads.length) {
    const far = [leads[0].a, leads[0].b].filter((e) => !touches(e, added[0].id));
    if (far.length === 1) return `Added ${added[0].name} and connected it to ${end(far[0])}`;
  }

  const [gear, devices] = split(all('device.update'), (o) => !!o.patch.place);
  const [racks, others] = split(all('rack.update'), (o) => Object.keys(o.patch).join() === 'roomId');
  const moved = [...some(racks, 'rack', (o) => rack(o.id)), ...some(gear, 'device', (o) => device(o.id))];
  const to = shared([...racks.map((o) => o.patch.roomId ?? ''), ...gear.map((o) => rackOf(o.patch.place) || roomOf(o.patch.place))]);
  // A new room or rack and what went straight into it, which is also how undoing its removal looks.
  const homes = [...all('room.add').map((o) => ({ id: o.room.id, name: `the room ${o.room.name}` })), ...all('rack.add').map((o) => ({ id: o.rack.id, name: o.rack.name }))];
  if (to && to === homes[0]?.id && told.length === 1 + racks.length + gear.length) return `Added ${homes[0].name} and put ${list(moved)} in it`;
  if (gear.length === told.length) {
    const many = count(gear.length, 'device');
    const tall = units ? ` and made it ${count(units, 'unit')} tall` : '';
    if (into) return `${gear.every((o) => rackOf(was.device.get(o.id)?.place) === into) ? 'Moved' : 'Put'} ${many} in ${rack(into)}${tall}`;
    return `Moved ${many}${to && !tall ? ` to ${room(to)}` : outOf ? ` out of ${rack(outOf)}${tall}` : ''}`;
  }
  const mark = markOf(told);
  if (mark) return `${mark} ${list([...some(all('device.update'), 'device'), ...some(all('cable.update'), 'cable')])}`;

  /** 'its 24 cables' beside the one device they are all plugged into, otherwise '24 cables'. */
  const cables = (found: (Cable | undefined)[], ids: string[]): string[] => {
    const its = ids.length === 1 && found.every((c) => c && (touches(c.a, ids[0]) || touches(c.b, ids[0])));
    return some(found, 'cable', its ? () => 'cable' : undefined).map((words) => (its ? `its ${words}` : words));
  };
  const gone = all('device.remove').map((o) => o.id);
  const unplugged = new Set([...gone.flatMap((id) => was.cablesOf.get(id) ?? []), ...all('cable.remove').map((o) => was.cable.get(o.id))]);
  const alone = devices.length + others.length + all('cable.update').length + all('port.update').length === 1;
  const did = Object.entries({
    added: [...some(all('rack.add'), 'rack', (o) => o.rack.name), ...some(added, 'device', (d) => d.name), ...cables(leads, added.map((d) => d.id)), ...some(all('photo.add'), 'photo'), ...some(all('room.add'), 'room', (o) => `the room ${o.room.name}`)],
    renamed: some(all('room.update'), 'room', (o) => `the room ${room(o.id, was)}`),
    moved,
    changed: [
      ...some(devices, 'device', alone ? (o) => device(o.id) : undefined), ...some(all('cable.update'), 'cable'), ...some(all('port.update'), 'port'), ...some(others, 'rack', alone ? (o) => rack(o.id) : undefined),
      ...some(all('photo.update'), 'photo'), ...some(all('template.put'), 'equipment type'), ...(all('site.update').length ? ['the site details'] : []),
    ],
    removed: [...some(all('rack.remove'), 'rack', (o) => rack(o.id)), ...some(gone, 'device', device), ...cables([...unplugged], gone), ...some(all('photo.remove'), 'photo'), ...some(all('room.remove'), 'room', (o) => `the room ${room(o.id)}`)],
  }).filter(([, things]) => things.length).map(([verb, things]) => `${verb} ${list(things)}`);
  // 'Added 2 racks and removed 1 cable', but 'Added Till 4 and 2 cables, and changed 1 port'.
  const words = did.length === 1 ? did[0] : `${did.slice(0, -1).join(', ')}${did.some((x) => x.includes(' and ')) ? ',' : ''} and ${did.at(-1)}`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export { templateOf };
