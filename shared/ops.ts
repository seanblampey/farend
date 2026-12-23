// The only way a site's record changes: a list of small operations, checked and applied here.
// The server, the website (so edits feel instant) and the sample site all run this same code.
import { portsOf } from './faceplate.ts';
import { describeEnd, endKey, isPanel, lookup, templateOf, unitsHigh } from './lookup.ts';
import { EMPTY_NOTE, RACK_WIDTH, nowIso } from './make.ts';
import type { Cable, CableEnd, Device, Op, PhotoOn, Site, Template } from './schema.ts';
import { count } from './words.ts';

export type OpProblem =
  | 'missing' // the thing it refers to is not there (any more)
  | 'exists' // that id is already used
  | 'port-busy' // there is already a cable in that jack
  | 'no-such-port' | 'needs-a-port' | 'same-port'
  | 'does-not-fit' // too tall, too wide or outside the rack
  | 'space-taken' // something is already there
  | 'ports-in-use'; // changing the equipment type would strand cables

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
  const { jacks: _jacks, ...rest } = s;
  return { site: { ...rest, version: site.version + 1, updatedAt: at }, undo: undo.reverse().flat() };
}

/** One plain sentence for the history list. */
export function describeOps(before: Site, after: Site, ops: Op[]): string {
  /** Racks that gear went into, and how tall each one was made for it. */
  const into = new Set(ops.map((o) => (o.op === 'device.update' && o.patch.place?.type === 'rack' ? o.patch.place.rackId : '')));
  const grown = new Map(ops.flatMap((o) => (o.op === 'rack.update' && o.patch.units && into.has(o.id) ? [[o.id, o.patch.units] as const] : [])));
  // An equipment type or a shelf that comes along with something else goes without saying.
  const main = ops.filter((o) => o.op !== 'template.put' && !(o.op === 'device.add' && o.device.kind === 'shelf') && !(o.op === 'rack.update' && grown.has(o.id)));
  const told = main.length ? main : ops;
  const one = told.length === 1 ? told[0] : null;
  const was = lookup(before);
  const now = lookup(after);
  const dev = (id: string): string => now.device.get(id)?.name ?? was.device.get(id)?.name ?? 'a device';
  if (one) {
    switch (one.op) {
      case 'site.update': return one.patch.name && one.patch.name !== before.name ? `Renamed the site to ${one.patch.name}` : 'Changed the site details';
      case 'room.add': return `Added the room ${one.room.name}`;
      case 'room.update': return `Renamed a room to ${one.patch.name ?? ''}`.trim();
      case 'room.remove': return `Removed the room ${was.room.get(one.id)?.name ?? ''}`.trim();
      case 'rack.add': return `Added ${one.rack.name}`;
      case 'rack.update': return `Changed ${now.rack.get(one.id)?.name ?? 'a rack'}`;
      case 'rack.remove': return `Removed ${was.rack.get(one.id)?.name ?? 'a rack'}`;
      case 'template.put': return `Updated the equipment type ${one.template.model}`;
      case 'device.add': return `Added ${one.device.name}`;
      case 'device.update': {
        const from = was.device.get(one.id);
        if (from && one.patch.name && one.patch.name !== from.name) return `Renamed ${from.name} to ${one.patch.name}`;
        if (one.patch.place?.type === 'rack') return `Moved ${dev(one.id)} to unit ${one.patch.place.u} of ${now.rack.get(one.patch.place.rackId)?.name ?? 'the rack'}`;
        if (one.patch.place) return `Moved ${dev(one.id)}`;
        if (one.patch.status === 'confirmed') return `Confirmed ${dev(one.id)}`;
        if (one.patch.status === 'flagged') return `Flagged ${dev(one.id)}`;
        return `Changed ${dev(one.id)}`;
      }
      case 'device.remove': return `Removed ${dev(one.id)}`;
      case 'port.update': return `Changed ${describeEnd(after, { type: 'port', deviceId: one.deviceId, portId: one.portId, side: 'front' })}`;
      case 'cable.add': return `Connected ${describeEnd(after, one.cable.a)} to ${describeEnd(after, one.cable.b)}`;
      case 'cable.update': {
        const c = now.cable.get(one.id);
        const what = c ? `the cable from ${describeEnd(after, c.a)} to ${describeEnd(after, c.b)}` : 'a cable';
        return one.patch.status === 'confirmed' ? `Confirmed ${what}` : `Changed ${what}`;
      }
      case 'cable.remove': {
        const c = was.cable.get(one.id);
        return c ? `Unplugged ${describeEnd(before, c.a)} from ${describeEnd(before, c.b)}` : 'Removed a cable';
      }
      case 'photo.add': return 'Added a photo';
      case 'photo.update': return 'Changed a photo’s caption';
      case 'photo.remove': return 'Removed a photo';
    }
  }
  const tally = (verb: string, kinds: [string, string][]): string => {
    const parts = kinds.map(([opName, word]) => [told.filter((o) => o.op === opName), word] as const).filter(([all]) => all.length > 0)
      // One device among other things is worth its name.
      .map(([all, word]) => (all.length === 1 && all[0].op === 'device.add' ? all[0].device.name : all.length === 1 && all[0].op === 'device.remove' ? dev(all[0].id) : count(all.length, word)));
    return parts.length ? `${verb} ${parts.join(' and ')}` : '';
  };
  const sentence = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);
  const ups = told.filter((o) => o.op === 'device.update');
  if (ups.length && ups.length === told.length) {
    const many = count(ups.length, 'device');
    const rackNow = (o: (typeof ups)[number]): string => (o.patch.place?.type === 'rack' ? o.patch.place.rackId : '');
    const rackWas = (o: (typeof ups)[number]): string => { const p = was.device.get(o.id)?.place; return p?.type === 'rack' ? p.rackId : ''; };
    const rackId = rackNow(ups[0]);
    const tall = grown.get(rackId);
    if (rackId && ups.every((o) => rackNow(o) === rackId)) return `${ups.every((o) => rackWas(o) === rackId) ? 'Moved' : 'Put'} ${many} in ${now.rack.get(rackId)?.name ?? 'the rack'}${tall ? ` and made it ${count(tall, 'unit')} tall` : ''}`;
    if (ups.every((o) => o.patch.place)) return `Moved ${many}`;
  }
  const marks = told.map((o) => (o.op === 'device.update' || o.op === 'cable.update' ? o.patch.status : undefined));
  const mark = marks[0] === 'confirmed' ? 'confirmed' : marks[0] === 'flagged' ? 'flagged' : '';
  if (mark && marks.every((m) => m === mark)) return sentence(tally(mark, [['device.update', 'device'], ['cable.update', 'cable']]));
  const parts = [
    tally('added', [['rack.add', 'rack'], ['device.add', 'device'], ['cable.add', 'cable'], ['photo.add', 'photo']]),
    tally('changed', [['device.update', 'device'], ['cable.update', 'cable'], ['port.update', 'port'], ['rack.update', 'rack']]),
    tally('removed', [['rack.remove', 'rack'], ['device.remove', 'device'], ['cable.remove', 'cable'], ['photo.remove', 'photo']]),
  ].filter(Boolean).join(', ');
  return parts ? sentence(parts) : 'Made some changes';
}

export { templateOf };
