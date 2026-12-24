// What the devices page knows about each device: what there is to do about it and why, how the filters count, and what choosing several can do.
import { deviceLive, mainIp, type Suggestion } from '../../../shared/live.ts';
import { canAnswer, describeEnd, endKey, lookup, portsOf, templateOf, whereIs } from '../../../shared/lookup.ts';
import type { Device, DeviceKind, Op, Rack, Site, SiteLive } from '../../../shared/schema.ts';
import { searchSite } from '../../../shared/search.ts';
import { farEnd, networkMap } from '../../../shared/trace.ts';
import { DEVICE_KINDS, count, isPowerPort, takesPower } from '../../../shared/words.ts';
import { fillRack, inRackOrder, sayFilled } from '../rack/fill.ts';
import { byWords, sift, tally } from './lists.ts';
import { isWanted, todoOptions, type Want } from './todo.ts';

/** Why there is something to do about a device. */
export type DeviceTodo =
  | { why: 'flagged'; text: string }
  | { why: 'quiet'; since: string }
  | { why: 'finding'; text: string; fault: boolean }
  | { why: 'confirm' };
/** The reasons in words, most pressing first. */
export const DEVICE_TODO: Record<DeviceTodo['why'], string> = { flagged: 'Flagged', quiet: 'Gone quiet', finding: 'Worth a look', confirm: 'To confirm' };

export type DeviceRow = {
  id: string;
  d: Device;
  where: string;
  /** The room it is in, or the room its rack is in. */
  roomId: string | null;
  /** What is written down, or what the network says when nobody has written one. */
  ip: string;
  ipSeen: boolean;
  /** 'Core switch port 17' and 'through Patch panel A port 17'. */
  into: { main: string; more: string };
  /** null for things that never answer, such as a shelf: there is nothing to say about them right now and nothing to watch. */
  now: 'up' | 'quiet' | 'unknown' | null;
  /** Every reason there is, most pressing first. */
  todo: DeviceTodo[];
};

/** What a device is plugged into: its way to the internet if it has one, otherwise the only port it has, otherwise where its power comes from. */
export function pluggedInto(site: Site, d: Device): { main: string; more: string } {
  const none = { main: '', more: '' };
  if (d.kind === 'patch-panel') return none; // everything goes through it, so it isn't plugged into any one thing
  const map = networkMap(site);
  const up = map.way.get(d.id);
  let portId = up ? (up.link.a.deviceId === d.id ? up.link.a : up.link.b).portId : map.entries.get(d.id)?.portId;
  if (!portId) {
    const ports = [...portsOf(templateOf(site, d)).values()];
    const { cableAt } = lookup(site);
    const network = ports.filter((p) => !isPowerPort(p.kind));
    const inUse = network.filter((p) => cableAt.has(endKey(d.id, p.id)));
    // With no way to the internet written down, nobody can say which of a switch's cables is the one feeding it.
    portId = (!inUse.length ? ports.find((p) => takesPower(p.kind)) : inUse.length === 1 || !DEVICE_KINDS[d.kind].forwards ? inUse[0] : undefined)?.id;
  }
  if (!portId) return none;
  const { title, detail, run: { end } } = farEnd(site, { deviceId: d.id, portId });
  if (end.type === 'open') return { main: title, more: '' };
  return { main: end.type === 'port' ? describeEnd(site, { ...end, side: 'front' }) : title, more: /through .*$/.exec(detail)?.[0] ?? '' };
}

export function deviceRows(site: Site, live: SiteLive, findings: Suggestion[]): DeviceRow[] {
  const l = lookup(site);
  const found = new Map<string, Suggestion[]>();
  for (const f of findings) {
    const id = f.about.type === 'device' ? f.about.id : f.about.type === 'port' ? f.about.deviceId : null;
    if (id) found.set(id, [...(found.get(id) ?? []), f]);
  }
  return site.devices.map((d) => {
    const { state, host } = deviceLive(site, live, d.id);
    const isMissed = state === 'quiet' && d.watch;
    const finding = found.get(d.id)?.find((f) => !(isMissed && f.kind === 'quiet')); // they come most important first
    const todo: DeviceTodo[] = [
      ...(d.status === 'flagged' ? [{ why: 'flagged', text: d.flag } as const] : []),
      ...(isMissed && host ? [{ why: 'quiet', since: host.lastSeen } as const] : []),
      ...(finding ? [{ why: 'finding', text: finding.title, fault: finding.tone === 'fault' } as const] : []),
      ...(d.status === 'to-confirm' ? [{ why: 'confirm' } as const] : []),
    ];
    return {
      id: d.id, d, where: whereIs(site, d), roomId: d.place.type === 'room' ? d.place.roomId : l.rack.get(d.place.rackId)?.roomId ?? null,
      ip: d.ip || (host ? mainIp(host) : ''), ipSeen: !d.ip && !!host?.ips.length, into: pluggedInto(site, d), now: canAnswer(d, templateOf(site, d)) ? state : null, todo,
    };
  });
}

/* ------------------------------------------------------------------ finding one */

/** Things that answered the question: best first for devices in the record, and separately what is on the network but not in it. */
export type Matches = { rank: Map<string, number>; strangers: { key: string; title: string; detail: string }[] };

/** null when nothing has been typed. */
export function matchDevices(site: Site, live: SiteLive, q: string): Matches | null {
  if (!q.trim()) return null;
  const rank = new Map<string, number>();
  const strangers: Matches['strangers'] = [];
  // 'core 17' names a port, and so its device. A bare '17' would bring up everything that has a port 17.
  const ports = /\p{L}/u.test(q);
  for (const hit of searchSite(site, live, q, Infinity)) {
    if (hit.type === 'host') strangers.push({ key: hit.id, title: hit.title, detail: hit.detail });
    else if ((hit.type === 'device' || (ports && hit.type === 'port')) && !rank.has(hit.id)) rank.set(hit.id, rank.size);
  }
  return { rank, strangers };
}

/** Stands for 'no room yet' where a room's id would be. */
export const NOWHERE = '-';
export type DeviceFilter = { q: string; kind: DeviceKind | null; room: string | null; todo: Want<DeviceTodo['why']> };
export const EVERY_DEVICE: DeviceFilter = { q: '', kind: null, room: null, todo: null };

/** The rows that are left, best match first while something is typed, and what each filter would leave if it were chosen. */
export function siftDevices(site: Site, rows: DeviceRow[], f: DeviceFilter, found: Matches | null) {
  const { rows: left, but } = sift(found ? rows.filter((r) => found.rank.has(r.id)) : rows, {
    kind: (r) => !f.kind || r.d.kind === f.kind,
    room: (r) => !f.room || (r.roomId ?? NOWHERE) === f.room,
    todo: (r) => isWanted(r, f.todo),
  });
  if (found) left.sort((a, b) => (found.rank.get(a.id) as number) - (found.rank.get(b.id) as number));
  const kinds = tally(but.kind, (r) => r.d.kind);
  const rooms = tally(but.room, (r) => r.roomId ?? NOWHERE);
  // The one that is chosen stays on offer even when the last of them has just been moved or removed.
  const here = new Set([...rows.map((r) => r.d.kind), ...(f.kind ? [f.kind] : [])]);
  const placed = new Set([...rows.map((r) => r.roomId ?? NOWHERE), ...(f.room ? [f.room] : [])]);
  return {
    rows: left,
    kinds: [...here].map((k) => ({ value: k, label: DEVICE_KINDS[k].many, count: kinds.get(k) ?? 0 })).sort((a, b) => byWords(a.label, b.label)),
    rooms: [
      ...site.rooms.filter((r) => placed.has(r.id)).map((r) => ({ value: r.id, label: r.name, count: rooms.get(r.id) ?? 0 })).sort((a, b) => byWords(a.label, b.label)),
      ...(placed.has(NOWHERE) ? [{ value: NOWHERE, label: 'No room yet', count: rooms.get(NOWHERE) ?? 0 }] : []),
    ],
    todo: todoOptions(rows, but.todo, DEVICE_TODO, f.todo),
  };
}

/* ------------------------------------------------------------------ changing several at once */

/** What to do, and the message once it is done. No ops means there was nothing left to do. */
export type Bulk = { ops: Op[]; said: string };
const devices = (n: number): string => count(n, 'device');

export function confirmDevices(rows: DeviceRow[]): Bulk {
  const ops = rows.filter(({ d }) => d.status !== 'confirmed' || d.flag).map(({ id }): Op => ({ op: 'device.update', id, patch: { status: 'confirmed', flag: '' } }));
  return { ops, said: `${devices(ops.length)} confirmed` };
}

export function watchDevices(rows: DeviceRow[], on: boolean): Bulk {
  const ops = rows.filter(({ d, now }) => now && d.watch !== on).map(({ id }): Op => ({ op: 'device.update', id, patch: { watch: on } }));
  return { ops, said: on ? `Watching ${devices(ops.length)}` : `No longer watching ${devices(ops.length)}` };
}

/** Whatever is in the room already stays exactly where it is, with the note of where to look for it. */
export function moveDevices(rows: DeviceRow[], room: { id: string; name: string }): Bulk {
  const ops = rows.filter(({ d }) => d.place.type !== 'room' || d.place.roomId !== room.id)
    .map(({ id }): Op => ({ op: 'device.update', id, patch: { place: { type: 'room', roomId: room.id, spot: '' } } }));
  return { ops, said: `${devices(ops.length)} moved to ${room.name}` };
}

/** Into the free units of a rack, in the order most people rack things. What is in there already stays where it is. `nothing` is why nothing is left to do. */
export function rackDevices(site: Site, rows: DeviceRow[], rack: Rack): Bulk & { nothing: string } {
  const gear = inRackOrder(site, rows.flatMap(({ d }) => (d.place.type === 'rack' && d.place.rackId === rack.id ? [] : [d])));
  const fill = fillRack(site, rack.id, gear);
  const isFull = gear.length > 0 && fill.left.length === gear.length;
  return { ops: isFull ? [] : fill.ops, said: sayFilled(rack.name, gear, fill), nothing: isFull ? `There is no room for ${gear.length === 1 ? 'it' : 'any of them'} in ${rack.name}` : `They are all in ${rack.name} already` };
}

export function removeDevices(site: Site, rows: DeviceRow[]): Bulk {
  const { cablesOf } = lookup(site);
  const cables = new Set(rows.flatMap((r) => (cablesOf.get(r.id) ?? []).map((c) => c.id))).size;
  return { ops: rows.map(({ id }): Op => ({ op: 'device.remove', id })), said: `${devices(rows.length)}${cables ? ` and ${count(cables, 'cable')}` : ''} removed` };
}
