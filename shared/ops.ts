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

function find<T extends { id: string }>(list: T[], id: string, what: string): number {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) throw new OpError('missing', `That ${what} is no longer there. Someone may have removed it.`);
  return i;
}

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

function checkPlace(s: Draft, d: Device): void {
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

function photoIsOn(on: PhotoOn, gone: { deviceId?: string; rackId?: string; cables: Set<string> }): boolean {
  if (on.type === 'device' || on.type === 'port') return on.deviceId === gone.deviceId;
  if (on.type === 'rack') return on.rackId === gone.rackId;
  return on.type === 'cable' && gone.cables.has(on.cableId);
}

function dropPhotos(s: Draft, gone: { deviceId?: string; rackId?: string; cables: Set<string> }): Op[] {
  const dropped = s.photos.filter((p) => photoIsOn(p.on, gone));
  if (dropped.length) s.photos = s.photos.filter((p) => !dropped.includes(p));
  return dropped.map((photo) => ({ op: 'photo.add', photo }));
}

/** Ports that must keep existing because a cable, a note or a photo depends on them. */
function portsNeeded(s: Draft, deviceId: string): Set<string> {
  const need = new Set<string>();
  for (const c of s.cables) for (const e of [c.a, c.b]) if (e.type === 'port' && e.deviceId === deviceId) need.add(e.portId);
  return need;
}

function checkTemplateStillFits(s: Draft, d: Device, t: Template): void {
  const have = portsOf(t);
  const lost = [...portsNeeded(s, d.id)].filter((p) => !have.has(p));
  if (lost.length) throw new OpError('ports-in-use', `${count(lost.length, 'cable')} on ${d.name} would have nowhere to plug in. Unplug them first.`);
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
      s.rooms.push(op.room);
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
      const undo: Op[] = [{ op: 'room.add', room }];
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
      s.racks.push(op.rack);
      return [{ op: 'rack.remove', id: op.rack.id }];
    }
    case 'rack.update': {
      const i = find(s.racks, op.id, 'rack');
      const old = s.racks[i];
      s.racks[i] = { ...old, ...op.patch };
      if (op.patch.units != null || op.patch.inches != null) {
        for (const d of s.devices) if (d.place.type === 'rack' && d.place.rackId === op.id) checkPlace(s, d);
      }
      return [{ op: 'rack.update', id: op.id, patch: pick(old, op.patch) }];
    }
    case 'rack.remove': {
      const i = find(s.racks, op.id, 'rack');
      const [rack] = s.racks.splice(i, 1);
      const undo: Op[] = [{ op: 'rack.add', rack }];
      s.devices = s.devices.map((d) => {
        if (d.place.type !== 'rack' || d.place.rackId !== op.id) return d;
        undo.push({ op: 'device.update', id: d.id, patch: { place: d.place } });
        return { ...d, place: { type: 'room', roomId: rack.roomId, spot: `Was in ${rack.name}`.slice(0, 160) } };
      });
      undo.push(...dropPhotos(s, { rackId: op.id, cables: new Set() }));
      return undo;
    }
    case 'template.put': {
      const old = s.templates[op.template.id];
      s.templates[op.template.id] = op.template;
      if (!old) return [];
      for (const d of s.devices) {
        if (d.templateId !== op.template.id) continue;
        checkTemplateStillFits(s, d, op.template);
        checkPlace(s, d);
      }
      return [{ op: 'template.put', template: old }];
    }
    case 'device.add': {
      mustBeNew(s.devices, op.device.id, 'device');
      checkPlace(s, op.device);
      s.devices.push(op.device);
      return [{ op: 'device.remove', id: op.device.id }];
    }
    case 'device.update': {
      const i = find(s.devices, op.id, 'device');
      const old = s.devices[i];
      const next = { ...old, ...op.patch };
      if (op.patch.templateId && op.patch.templateId !== old.templateId) {
        const t = s.templates[op.patch.templateId];
        if (!t) throw new OpError('missing', 'That type of equipment is not in this site yet.');
        checkTemplateStillFits(s, old, t);
      }
      if (op.patch.kind && op.patch.kind !== old.kind && isPanel(old)) {
        const backs = s.cables.some((c) => [c.a, c.b].some((e) => e.type === 'port' && e.deviceId === op.id && e.side === 'back'));
        if (backs) throw new OpError('ports-in-use', `${old.name} still has cables punched down on the back. Unplug them first.`);
      }
      s.devices[i] = next;
      if (op.patch.place || op.patch.templateId) checkPlace(s, next);
      return [{ op: 'device.update', id: op.id, patch: pick(old, op.patch) }];
    }
    case 'device.remove': {
      const i = find(s.devices, op.id, 'device');
      const [device] = s.devices.splice(i, 1);
      const undo: Op[] = [{ op: 'device.add', device }];
      const gone = s.cables.filter((c) => touches(c.a, op.id) || touches(c.b, op.id));
      if (gone.length) {
        s.cables = s.cables.filter((c) => !gone.includes(c));
        for (const cable of gone) { unplug(s, cable); undo.push({ op: 'cable.add', cable }); }
      }
      undo.push(...dropPhotos(s, { deviceId: op.id, cables: new Set(gone.map((c) => c.id)) }));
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
      s.cables.push(op.cable);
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
      return [{ op: 'cable.add', cable }, ...dropPhotos(s, { cables: new Set([op.id]) })];
    }
    case 'photo.add': {
      mustBeNew(s.photos, op.photo.id, 'photo');
      s.photos.push(op.photo);
      return [{ op: 'photo.remove', id: op.photo.id }];
    }
    case 'photo.update': {
      const i = find(s.photos, op.id, 'photo');
      const old = s.photos[i];
      s.photos[i] = { ...old, ...op.patch };
      return [{ op: 'photo.update', id: op.id, patch: pick(old, op.patch) }];
    }
    case 'photo.remove': {
      const i = find(s.photos, op.id, 'photo');
      const [photo] = s.photos.splice(i, 1);
      return [{ op: 'photo.add', photo }];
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
  const one = ops.length === 1 ? ops[0] : null;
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
    const parts = kinds.map(([opName, word]) => [ops.filter((o) => o.op === opName).length, word] as const).filter(([n]) => n > 0).map(([n, w]) => count(n, w));
    return parts.length ? `${verb} ${parts.join(' and ')}` : '';
  };
  const parts = [
    tally('added', [['rack.add', 'rack'], ['device.add', 'device'], ['cable.add', 'cable'], ['photo.add', 'photo']]),
    tally('changed', [['device.update', 'device'], ['cable.update', 'cable'], ['port.update', 'port'], ['rack.update', 'rack']]),
    tally('removed', [['rack.remove', 'rack'], ['device.remove', 'device'], ['cable.remove', 'cable'], ['photo.remove', 'photo']]),
  ].filter(Boolean).join(', ');
  return parts ? parts[0].toUpperCase() + parts.slice(1) : 'Made some changes';
}

export { templateOf };
