// The only way a site's record changes: a list of small operations, checked and applied here.
// The server, the website (so edits feel instant) and the sample site all run this same code.
import { portCount, portsOf } from './faceplate.ts';
import { endKey, isPanel, templateOf, unitsHigh } from './lookup.ts';
import { EMPTY_NOTE, RACK_WIDTH, nowIso } from './make.ts';
import { MOST_IN_SITE, MOST_PORTS, MOST_TYPES, type Cable, type Device, type Op, type Photo, type PhotoOn, type Place, type Site, type Template } from './schema.ts';
import { count } from './words.ts';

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

type Part = keyof typeof MOST_IN_SITE;
type Item<P extends Part> = Site[P][number];
/** A site being changed. Everything in it can be found without going through all of it, however long the list of changes is. */
type Draft = Site & {
  by: { [P in Part]: Map<string, Item<P>> };
  /** By endKey(): which cable is in that jack. */
  jacks: Map<string, string>;
  cablesOf: Map<string, Set<string>>;
  inRack: Map<string, Map<string, Device>>;
  /** By subjectOf(). */
  photosOf: Map<string, Set<string>>;
  /** How much there has been to go through so far. */
  looks: number;
};

/**
 * The most to go through for one list of changes. Bringing in the biggest site there can be needs a hundredth of this. A few
 * hundred bytes can ask for far more, such as a new size, thousands of times over, for a type that every device is.
 */
const MOST_LOOKS = 10_000_000;
function look(s: Draft, things: number): void {
  s.looks += things;
  if (s.looks > MOST_LOOKS) throw new OpError('too-many', 'That is too much to change in one go. Do it in a few smaller steps.');
}

const pick = <T extends object>(from: T, keys: object): Partial<T> =>
  Object.fromEntries(Object.keys(keys).map((k) => [k, from[k as keyof T]])) as Partial<T>;

const gone = (what: string): OpError => new OpError('missing', `That ${what} is no longer there. Someone may have removed it.`);

function find<P extends Part>(s: Draft, part: P, id: string, what: string): Item<P> {
  const x = s.by[part].get(id);
  if (!x) throw gone(what);
  return x;
}

function mustBeNew(s: Draft, part: Part, id: string, what: string): void {
  if (s.by[part].has(id)) throw new OpError('exists', `That ${what} has already been added.`);
}

function insert<P extends Part>(s: Draft, part: P, x: Item<P>, at?: number): void {
  const list = s[part] as Item<P>[];
  list.splice(at ?? list.length, 0, x);
  s.by[part].set(x.id, x);
}

function swap<P extends Part>(s: Draft, part: P, old: Item<P>, next: Item<P>): void {
  const list = s[part] as Item<P>[];
  list[list.indexOf(old)] = next;
  s.by[part].set(next.id, next);
}

/** Takes one thing out and says where it was. */
function take<P extends Part>(s: Draft, part: P, x: Item<P>): number {
  const list = s[part] as Item<P>[];
  const at = list.indexOf(x);
  list.splice(at, 1);
  s.by[part].delete(x.id);
  return at;
}

const into = (sets: Map<string, Set<string>>, key: string, id: string): void => { const set = sets.get(key); if (set) set.add(id); else sets.set(key, new Set([id])); };

/** Writes down which rack a device is in, or that it isn't in it any more. */
function stand(s: Draft, d: Device): void {
  if (d.place.type !== 'rack') return;
  const others = s.inRack.get(d.place.rackId);
  if (others) others.set(d.id, d); else s.inRack.set(d.place.rackId, new Map([[d.id, d]]));
}
const lift = (s: Draft, d: Device): void => { if (d.place.type === 'rack') s.inRack.get(d.place.rackId)?.delete(d.id); };

function changeDevice(s: Draft, old: Device, next: Device): void {
  if (old === next) return;
  swap(s, 'devices', old, next);
  if (old.place !== next.place) lift(s, old);
  stand(s, next);
}

const span = (d: Device, t: Template) => {
  if (d.place.type !== 'rack') return null;
  const full = t.form === 'rack';
  return {
    rackId: d.place.rackId, side: d.place.side, lo: d.place.u, hi: d.place.u + unitsHigh(t) - 1,
    left: full ? 0 : d.place.offset, right: full ? Infinity : d.place.offset + t.width, shelf: t.kind === 'shelf', full,
  };
};

/** Why a device can't go where it is asking to go, or null when it can. `others` is whatever could be in its way. */
export function whyNot(site: Pick<Site, 'racks' | 'devices' | 'templates'>, d: Device, others: Iterable<Device> = site.devices): OpError | null {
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
  for (const o of others) {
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
  if (id && !s.by.rooms.has(id)) throw gone('room');
}

function checkPlace(s: Draft, d: Device): void {
  if (d.place.type === 'room') checkRoom(s, d.place.roomId);
  const others = d.place.type === 'rack' ? s.inRack.get(d.place.rackId) : undefined;
  look(s, others?.size ?? 0);
  const problem = whyNot(s, d, others?.values() ?? []);
  if (problem) throw problem;
}

function checkEnds(s: Draft, c: Cable): void {
  if (c.a.type !== 'port' && c.b.type !== 'port') throw new OpError('needs-a-port', 'A cable has to be plugged into at least one port we know about.');
  const keys: string[] = [];
  for (const e of [c.a, c.b]) {
    if (e.type !== 'port') continue;
    const d = s.by.devices.get(e.deviceId);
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

const plug = (s: Draft, c: Cable): void => { for (const e of [c.a, c.b]) if (e.type === 'port') { s.jacks.set(endKey(e.deviceId, e.portId, e.side), c.id); into(s.cablesOf, e.deviceId, c.id); } };
const unplug = (s: Draft, c: Cable): void => { for (const e of [c.a, c.b]) if (e.type === 'port') { s.jacks.delete(endKey(e.deviceId, e.portId, e.side)); s.cablesOf.get(e.deviceId)?.delete(c.id); } };
const cablesOn = (s: Draft, deviceId: string): Cable[] => [...(s.cablesOf.get(deviceId) ?? [])].flatMap((id) => s.by.cables.get(id) ?? []);

/** Is the thing a photo is of really there? */
function checkSubject(s: Draft, on: PhotoOn): void {
  const device = on.type === 'device' || on.type === 'port' ? s.by.devices.get(on.deviceId) : undefined;
  const there = on.type === 'site' || (on.type === 'rack' && s.by.racks.has(on.rackId)) || (on.type === 'cable' && s.by.cables.has(on.cableId))
    || (device && (on.type === 'device' || (on.type === 'port' && portsOf(s.templates[device.templateId]).has(on.portId))));
  if (!there) throw new OpError('missing', 'What that photo is of is no longer there. Someone may have removed it.');
}

/** What a photo goes away with: the device, the rack or the cable it is of. */
const subjectOf = (on: PhotoOn): string => {
  switch (on.type) {
    case 'device': case 'port': return `device ${on.deviceId}`;
    case 'rack': return `rack ${on.rackId}`;
    case 'cable': return `cable ${on.cableId}`;
    case 'site': return 'site';
  }
};
const hang = (s: Draft, p: Photo): void => into(s.photosOf, subjectOf(p.on), p.id);
const unhang = (s: Draft, p: Photo): void => { s.photosOf.get(subjectOf(p.on))?.delete(p.id); };
const photosOn = (s: Draft, subject: string): Photo[] => [...(s.photosOf.get(subject) ?? [])].flatMap((id) => s.by.photos.get(id) ?? []);

/** Takes out several things at once and says where each of them was, first to last. */
function takeAll<P extends Part>(s: Draft, part: P, all: Item<P>[]): { x: Item<P>; at: number }[] {
  const list = s[part] as Item<P>[];
  const found = all.map((x) => ({ x, at: list.indexOf(x) })).sort((a, b) => a.at - b.at);
  for (const { x } of found) take(s, part, x);
  return found;
}

/** Takes away the photos of things that are gone. */
function dropPhotos(s: Draft, subjects: string[]): Op[] {
  const photos = subjects.flatMap((x) => photosOn(s, x));
  for (const p of photos) unhang(s, p);
  return takeAll(s, 'photos', photos).map(({ x: photo, at }) => ({ op: 'photo.add', photo, at }));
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
function settle(s: Draft, old: Device): Op[] {
  const t = s.templates[old.templateId];
  const have = portsOf(t);
  const cables = cablesOn(s, old.id);
  look(s, 4 * cables.length);
  const lost = cables.filter((c) => [c.a, c.b].some((e) => e.type === 'port' && e.deviceId === old.id && !have.has(e.portId)));
  if (lost.length) throw new OpError('ports-in-use', `${count(lost.length, 'cable')} on ${old.name} would have nowhere to plug in. Unplug them first.`);
  changeDevice(s, old, withoutStrayNotes(old, t));
  const undo: Op[] = Object.entries(old.ports).flatMap(([portId, patch]) => (have.has(portId) ? [] : [{ op: 'port.update', deviceId: old.id, portId, patch }]));
  for (const p of photosOn(s, `device ${old.id}`)) {
    if (p.on.type !== 'port' || have.has(p.on.portId)) continue;
    undo.push({ op: 'photo.update', id: p.id, patch: { on: p.on } });
    swap(s, 'photos', p, { ...p, on: { type: 'device', deviceId: old.id } });
  }
  return undo;
}

/** Whether every port of one type is on the other too, going by its groups. */
const keepsPorts = (old: Template, now: Template): boolean => old.groups.every((g) => now.groups.some((x) => x.id === g.id && x.count >= g.count));
const sameSize = (a: Template, b: Template): boolean => a.form === b.form && a.units === b.units && a.width === b.width && a.height === b.height && (a.kind === 'shelf') === (b.kind === 'shelf');

/** Applies one operation to the draft and returns what would undo it. */
function step(s: Draft, op: Op): Op[] {
  switch (op.op) {
    case 'site.update': {
      const undo = pick(s, op.patch);
      Object.assign(s, op.patch);
      return [{ op: 'site.update', patch: undo }];
    }
    case 'room.add': {
      mustBeNew(s, 'rooms', op.room.id, 'room');
      insert(s, 'rooms', op.room, op.at);
      return [{ op: 'room.remove', id: op.room.id }];
    }
    case 'room.update': {
      const old = find(s, 'rooms', op.id, 'room');
      swap(s, 'rooms', old, { ...old, ...op.patch });
      return [{ op: 'room.update', id: op.id, patch: pick(old, op.patch) }];
    }
    case 'room.remove': {
      const room = find(s, 'rooms', op.id, 'room');
      const undo: Op[] = [{ op: 'room.add', room, at: take(s, 'rooms', room) }];
      for (const r of s.racks.filter((x) => x.roomId === op.id)) {
        undo.push({ op: 'rack.update', id: r.id, patch: { roomId: op.id } });
        swap(s, 'racks', r, { ...r, roomId: null });
      }
      for (const d of s.devices.filter((x) => x.place.type === 'room' && x.place.roomId === op.id)) {
        undo.push({ op: 'device.update', id: d.id, patch: { place: d.place } });
        changeDevice(s, d, { ...d, place: { ...d.place, roomId: null } as Place });
      }
      return undo;
    }
    case 'rack.add': {
      mustBeNew(s, 'racks', op.rack.id, 'rack');
      checkRoom(s, op.rack.roomId);
      insert(s, 'racks', op.rack, op.at);
      return [{ op: 'rack.remove', id: op.rack.id }];
    }
    case 'rack.update': {
      const old = find(s, 'racks', op.id, 'rack');
      checkRoom(s, op.patch.roomId);
      swap(s, 'racks', old, { ...old, ...op.patch });
      if (op.patch.units != null || op.patch.inches != null) {
        const inside = [...(s.inRack.get(op.id)?.values() ?? [])];
        look(s, inside.length);
        // What is in it already isn't in each other's way, so this is only about the rack.
        for (const d of inside) { const problem = whyNot(s, d, []); if (problem) throw problem; }
      }
      return [{ op: 'rack.update', id: op.id, patch: pick(old, op.patch) }];
    }
    case 'rack.remove': {
      const rack = find(s, 'racks', op.id, 'rack');
      const undo: Op[] = [{ op: 'rack.add', rack, at: take(s, 'racks', rack) }];
      for (const d of [...(s.inRack.get(op.id)?.values() ?? [])]) {
        undo.push({ op: 'device.update', id: d.id, patch: { place: d.place } });
        changeDevice(s, d, { ...d, place: { type: 'room', roomId: rack.roomId, spot: `Was in ${rack.name}`.slice(0, 160) } });
      }
      undo.push(...dropPhotos(s, [`rack ${op.id}`]));
      return undo;
    }
    case 'template.put': {
      const old = s.templates[op.template.id];
      s.templates[op.template.id] = op.template;
      if (!old) return [];
      const undo: Op[] = [{ op: 'template.put', template: old }];
      const [portsStay, sizeStays] = [keepsPorts(old, op.template), sameSize(old, op.template)];
      if (portsStay && sizeStays) return undo;
      const all = s.devices.filter((d) => d.templateId === op.template.id);
      look(s, 4 * (all.length + portCount(op.template)));
      for (const d of all) {
        if (!portsStay) undo.push(...settle(s, d));
        if (!sizeStays) checkPlace(s, d);
      }
      return undo;
    }
    case 'device.add': {
      mustBeNew(s, 'devices', op.device.id, 'device');
      checkPlace(s, op.device);
      const device = withoutStrayNotes(op.device, s.templates[op.device.templateId]);
      insert(s, 'devices', device, op.at);
      stand(s, device);
      return [{ op: 'device.remove', id: device.id }];
    }
    case 'device.update': {
      const old = find(s, 'devices', op.id, 'device');
      const undo: Op[] = [{ op: 'device.update', id: op.id, patch: pick(old, op.patch) }];
      if (op.patch.kind && op.patch.kind !== old.kind && isPanel(old)) {
        const backs = cablesOn(s, op.id).some((c) => [c.a, c.b].some((e) => e.type === 'port' && e.deviceId === op.id && e.side === 'back'));
        if (backs) throw new OpError('ports-in-use', `${old.name} still has cables punched down on the back. Unplug them first.`);
      }
      const next = { ...old, ...op.patch };
      if (op.patch.place || op.patch.templateId) checkPlace(s, next);
      changeDevice(s, old, next);
      if (op.patch.templateId && op.patch.templateId !== old.templateId) undo.push(...settle(s, next));
      return undo;
    }
    case 'device.remove': {
      const device = find(s, 'devices', op.id, 'device');
      const undo: Op[] = [{ op: 'device.add', device, at: take(s, 'devices', device) }];
      lift(s, device);
      const cables = cablesOn(s, op.id);
      for (const c of cables) unplug(s, c);
      undo.push(...takeAll(s, 'cables', cables).map(({ x: cable, at }): Op => ({ op: 'cable.add', cable, at })));
      undo.push(...dropPhotos(s, [`device ${op.id}`, ...cables.map((c) => `cable ${c.id}`)]));
      return undo;
    }
    case 'port.update': {
      const d = find(s, 'devices', op.deviceId, 'device');
      const t = s.templates[d.templateId];
      const old = d.ports[op.portId] ?? EMPTY_NOTE;
      if (!t || !portsOf(t).has(op.portId)) throw new OpError('no-such-port', `${d.name} does not have that port.`);
      const next = { ...old, ...op.patch };
      const ports = { ...d.ports };
      if (!next.label && !next.vlan && !next.note && !next.off) delete ports[op.portId];
      else ports[op.portId] = next;
      changeDevice(s, d, { ...d, ports });
      return [{ op: 'port.update', deviceId: op.deviceId, portId: op.portId, patch: pick(old, op.patch) }];
    }
    case 'cable.add': {
      mustBeNew(s, 'cables', op.cable.id, 'cable');
      checkEnds(s, op.cable);
      insert(s, 'cables', op.cable, op.at);
      plug(s, op.cable);
      return [{ op: 'cable.remove', id: op.cable.id }];
    }
    case 'cable.update': {
      const old = find(s, 'cables', op.id, 'cable');
      const next = { ...old, ...op.patch };
      if (op.patch.a || op.patch.b) {
        unplug(s, old);
        checkEnds(s, next);
        plug(s, next);
      }
      swap(s, 'cables', old, next);
      return [{ op: 'cable.update', id: op.id, patch: pick(old, op.patch) }];
    }
    case 'cable.remove': {
      const cable = find(s, 'cables', op.id, 'cable');
      unplug(s, cable);
      return [{ op: 'cable.add', cable, at: take(s, 'cables', cable) }, ...dropPhotos(s, [`cable ${op.id}`])];
    }
    case 'photo.add': {
      mustBeNew(s, 'photos', op.photo.id, 'photo');
      checkSubject(s, op.photo.on);
      insert(s, 'photos', op.photo, op.at);
      hang(s, op.photo);
      return [{ op: 'photo.remove', id: op.photo.id }];
    }
    case 'photo.update': {
      const old = find(s, 'photos', op.id, 'photo');
      if (op.patch.on) checkSubject(s, op.patch.on);
      const next = { ...old, ...op.patch };
      swap(s, 'photos', old, next);
      unhang(s, old);
      hang(s, next);
      return [{ op: 'photo.update', id: op.id, patch: pick(old, op.patch) }];
    }
    case 'photo.remove': {
      const photo = find(s, 'photos', op.id, 'photo');
      unhang(s, photo);
      return [{ op: 'photo.add', photo, at: take(s, 'photos', photo) }];
    }
  }
}

/**
 * Applies operations in order and returns a new site; the one passed in is never changed.
 * All or nothing: if any operation is refused, an OpError is thrown and nothing happens.
 */
export function applyOps(site: Site, ops: Op[], at: string = nowIso()): Applied {
  const byId = <T extends { id: string }>(list: T[]): Map<string, T> => new Map(list.map((x) => [x.id, x]));
  const s: Draft = {
    ...site, rooms: [...site.rooms], racks: [...site.racks], templates: { ...site.templates },
    devices: [...site.devices], cables: [...site.cables], photos: [...site.photos],
    by: { rooms: byId(site.rooms), racks: byId(site.racks), devices: byId(site.devices), cables: byId(site.cables), photos: byId(site.photos) },
    jacks: new Map(), cablesOf: new Map(), inRack: new Map(), photosOf: new Map(), looks: 0,
  };
  for (const c of s.cables) plug(s, c);
  for (const d of s.devices) stand(s, d);
  for (const p of s.photos) hang(s, p);
  const undo: Op[][] = [];
  ops.forEach((op, i) => {
    try {
      undo.push(step(s, op));
    } catch (e) {
      if (e instanceof OpError) e.index = i;
      throw e;
    }
  });
  const tooMany = (what: string, most: number, things: string): OpError => new OpError('too-many', `${what} ${most.toLocaleString('en-AU')} ${things} at most. Split it into two sites.`);
  for (const part of Object.keys(MOST_IN_SITE) as Part[]) if (s[part].length > MOST_IN_SITE[part]) throw tooMany('A site can hold', MOST_IN_SITE[part], part);
  if (Object.keys(s.templates).length > MOST_TYPES) throw tooMany('A site can keep', MOST_TYPES, 'types of equipment');
  const ports = new Map(Object.values(s.templates).map((t) => [t.id, portCount(t)]));
  if (s.devices.reduce((n, d) => n + (ports.get(d.templateId) ?? 0), 0) > MOST_PORTS) throw tooMany('All the gear in a site can have', MOST_PORTS, 'ports');
  const { by: _by, jacks: _jacks, cablesOf: _cablesOf, inRack: _inRack, photosOf: _photosOf, looks: _looks, ...rest } = s;
  return { site: { ...rest, version: site.version + 1, updatedAt: at }, undo: undo.reverse().flat() };
}
