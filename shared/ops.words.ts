// What History says about each change. Undo says the same words: 'Undone: moved Till 1 to Office'.
import { modelWords } from './live/names.ts';
import { describeEnd, lookup, portInfo, unitAt, whereIs, whichPort } from './lookup.ts';
import type { Cable, CableEnd, Op, PhotoOn, Place, Site } from './schema.ts';
import { CABLE_KINDS, DEVICE_KINDS, PORT_KINDS, RACK_KINDS, capital, count, isUsualJacket, jacketName, listOf, midSentence, speedText, takesPower, wattsText } from './words.ts';

/** One plain sentence, for whoever reads it next month. */
export function describeOps(before: Site, after: Site, ops: Op[]): string {
  const told = worthSaying(before, ops);
  if (!told.length) return 'Made some changes';
  if (told.every(isOrder)) return 'Changed the order of the racks';
  return told.length === 1 && told[0].op !== 'device.remove' ? sayOne(before, after, told[0]) : saySeveral(before, after, told, rackFor(before, ops));
}

const rackOf = (p: Place | undefined): string => (p?.type === 'rack' ? p.rackId : '');
const roomOf = (p: Place | undefined): string => (p?.type === 'room' ? p.roomId ?? '' : '');
const touches = (e: CableEnd, deviceId: string): boolean => e.type === 'port' && e.deviceId === deviceId;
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

/** Starts with the end somebody can walk up to: 'Router WAN 1 to the internet', whichever way round it was written down. */
const ends = ({ a, b }: Pick<Cable, 'a' | 'b'>): [CableEnd, CableEnd] => (a.type !== 'port' && b.type === 'port' ? [b, a] : [a, b]);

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
  const end = (e: CableEnd): string => {
    if (e.type === 'internet') return /^(the )?internet$/i.test(e.text) ? 'the internet' : `the internet (${e.text})`;
    return describeEnd(e.type === 'port' && !now.device.has(e.deviceId) ? before : after, e);
  };
  const cable = (c: Cable | undefined): string => (c ? `the cable between ${ends(c).map(end).join(' and ')}` : 'a cable');
  const photo = (on: PhotoOn | undefined): string => {
    const of = !on ? '' : on.type === 'site' ? 'the site' : on.type === 'rack' ? rack(on.rackId) : on.type === 'port' ? port(on.deviceId, on.portId) : on.type === 'device' ? device(on.deviceId) : cable(was.cable.get(on.cableId));
    return `a photo${of && ` of ${of}`}`;
  };
  return { was, device, rack, room, port, end, cable, photo };
}

/* ------------------------------------------------------------------ what was written down */

/** By what it is called in a sentence. A value of null is too long to repeat, and '' means it was cleared. */
type Fact = { word: string; value: string | null };
const inFull = (x: unknown): string => String(x ?? '');
const untold = (x: unknown): string | null => (x ? null : '');
type Told = Record<string, [word: string, say: (value: never) => string | null]>;
const words = <T,>(w: { [K in keyof T]?: [string, (value: NonNullable<T[K]>) => string | null] }): Told => w as unknown as Told;

type Patch<K extends Op['op']> = Extract<Op, { op: K }> extends { patch: infer P } ? P : never;
const TOLD = {
  'site.update': words<Patch<'site.update'>>({ code: ['short code', inFull], address: ['address', inFull], notes: ['notes', untold] }),
  'rack.update': words<Patch<'rack.update'>>({ kind: ['kind', (k) => midSentence(RACK_KINDS[k].name)], inches: ['width', (n) => `${n} inches`], depth: ['depth', (mm) => `${mm / 10} cm`], notes: ['notes', untold] }),
  'device.update': words<Patch<'device.update'>>({
    kind: ['kind', (k) => midSentence(DEVICE_KINDS[k].one)], ip: ['address', inFull], mac: ['MAC', inFull], hostname: ['network name', inFull], serial: ['serial number', inFull],
    asset: ['asset number', inFull], firmware: ['firmware', inFull], link: ['link', inFull], notes: ['notes', untold],
  }),
  'port.update': words<Patch<'port.update'>>({ vlan: ['VLAN', inFull], note: ['note', untold] }),
  'cable.update': words<Patch<'cable.update'>>({
    kind: ['type', (k) => (k === 'unknown' ? '' : k.startsWith('cat') ? CABLE_KINDS[k] : midSentence(CABLE_KINDS[k]))], color: ['colour', (x) => (x === null ? '' : isUsualJacket(x) ? midSentence(jacketName(x)) : null)],
    meters: ['length', (m) => (m === null ? '' : `${m} m`)], speed: ['speed', speedText], watts: ['power', wattsText], notes: ['notes', untold],
  }),
};

/** What is different now, leaving out what was only sent along. */
function factsIn(before: Site, o: Op): Fact[] {
  if (!(o.op in TOLD) || !('patch' in o)) return [];
  const l = lookup(before);
  const was: object | undefined = o.op === 'site.update' ? before : o.op === 'rack.update' ? l.rack.get(o.id) : o.op === 'device.update' ? l.device.get(o.id) : o.op === 'cable.update' ? l.cable.get(o.id)
    : o.op === 'port.update' ? { vlan: '', note: '', ...l.device.get(o.deviceId)?.ports[o.portId] } : undefined;
  return Object.entries(TOLD[o.op as keyof typeof TOLD]).flatMap(([key, [word, say]]) => {
    const [value, old] = [o.patch, was].map((x) => (x as Record<string, unknown> | undefined)?.[key]);
    return value === undefined || value === old ? [] : [{ word, value: say(value as never) }];
  });
}

/** 'Set the address of Till 1 to 10.20.0.9', 'Changed the MAC and notes of Till 1'. The same for each of several is said once: 'Set the colour of 12 cables to blue'. */
function sayFacts(it: string, all: Fact[][]): string | undefined {
  const [first] = all;
  const names = first.map((x) => x.word);
  if (!names.length || !all.every((facts) => facts.map((x) => x.word).join() === names.join())) return undefined;
  const of = names.every((w) => w.startsWith('note')) ? 'on' : 'of';
  const value = names.length === 1 && all.every(([x]) => x.value === first[0].value) ? first[0].value : null;
  if (value === '') return `Cleared the ${names[0]} ${of} ${it}`;
  return value === null || value.length > 80 ? `Changed the ${listOf(names, 4)} ${of} ${it}` : `Set the ${names[0]} ${of} ${it} to ${value}`;
}

/** 'Confirmed Till 1', or 'Flagged Till 1: Screen flickers', when that is all that was done to them. */
function sayMark(it: string, ops: Op[]): string | undefined {
  const marks = ops.map((o) => ((o.op === 'device.update' || o.op === 'cable.update') && Object.keys(o.patch).every((k) => k === 'status' || k === 'flag') ? o.patch : {}));
  const [status, why] = [shared(marks.map((m) => m.status ?? '')), shared(marks.map((m) => m.flag ?? ''))];
  if (status === 'flagged') return `Flagged ${it}${why && `: ${why}`}`;
  return status === 'confirmed' ? `Confirmed ${it}` : status && `Marked ${it} as still to confirm`;
}

/** 'Put Till 1 on watch', when that is all that was done to them. */
function sayWatch(it: string, ops: Op[]): string | undefined {
  const watch = shared(ops.map((o) => (o.op === 'device.update' && Object.keys(o.patch).join() === 'watch' ? String(o.patch.watch) : '')));
  return watch && (watch === 'true' ? `Put ${it} on watch` : `Took ${it} off watch`);
}

/** The same thing done to one or several, in the words for exactly that. */
const sayExactly = (before: Site, it: string, ops: Op[]): string | undefined => sayMark(it, ops) || sayWatch(it, ops) || sayFacts(it, ops.map((o) => factsIn(before, o)));

/* ------------------------------------------------------------------ one change, or several */

function sayOne(before: Site, after: Site, one: Exclude<Op, { op: 'device.remove' }>): string {
  const { was, device, rack, room, port, end, cable, photo } = callIt(before, after);
  const changed = (it: string): string => sayExactly(before, it, [one]) ?? `Changed ${it}`;
  switch (one.op) {
    case 'site.update': return one.patch.name && one.patch.name !== before.name ? `Renamed the site to ${one.patch.name}` : changed('the site');
    case 'room.add': return `Added the room ${one.room.name}`;
    case 'room.update': return `Renamed the room ${room(one.id, was)} to ${room(one.id)}`;
    case 'room.remove': return `Removed the room ${room(one.id)}`;
    case 'rack.add': return `Added ${one.rack.name}`;
    case 'rack.update': {
      const [it, from, { name, units, roomId }] = [rack(one.id), was.rack.get(one.id), one.patch];
      if (from && name && name !== from.name) return `Renamed ${from.name} to ${name}`;
      if (units && units !== from?.units) return `Made ${it} ${count(units, 'unit')} tall`;
      if (roomId && roomId !== from?.roomId) return `Moved ${it} to ${room(roomId)}`;
      return roomId === null && from?.roomId ? `Moved ${it} out of ${room(from.roomId)}` : changed(it);
    }
    case 'rack.remove': return `Removed ${rack(one.id)}`;
    case 'template.put': return `Updated the equipment type ${one.template.model}`;
    case 'device.add': return `Added ${one.device.name}`;
    case 'device.update': {
      const [it, from, { name, place, templateId }] = [device(one.id), was.device.get(one.id), one.patch];
      if (from && name && name !== from.name) return `Renamed ${from.name} to ${name}`;
      if (place?.type === 'rack') return `Moved ${it} to ${unitAt(after, { place })} of ${rack(place.rackId)}`;
      if (from && place && (place.roomId || place.spot)) return `Moved ${it} to ${whereIs(after, { ...from, place })}`;
      const left = place && from && (from.place.type === 'rack' ? rack(from.place.rackId) : from.place.roomId ? room(from.place.roomId) : from.place.spot);
      if (left) return `Moved ${it} out of ${left}`;
      const t = templateId && templateId !== from?.templateId ? after.templates[templateId] : undefined;
      return t ? `Changed the equipment type of ${it} to ${modelWords(t.maker, t.model)}` : changed(it);
    }
    case 'port.update': {
      const [old, { label, off }] = [was.device.get(one.deviceId)?.ports[one.portId], one.patch];
      if (label && label !== old?.label) return `Labelled ${port(one.deviceId, one.portId, before)} as ${label}`;
      const it = port(one.deviceId, one.portId);
      if (label === '' && old?.label) return `Took the label ${old.label} off ${it}`;
      return off !== undefined && off !== (old?.off ?? false) ? `Marked ${it} as turned ${off ? 'off' : 'on'}` : changed(it);
    }
    case 'cable.add': return `Connected ${ends(one.cable).map(end).join(' to ')}`;
    case 'cable.update': {
      const [old, { label }] = [was.cable.get(one.id), one.patch];
      if (!old) return 'Changed a cable';
      const [a, b, oldA, oldB] = [one.patch.a ?? old.a, one.patch.b ?? old.b, old.a, old.b].map(end);
      if (a !== oldA && b !== oldB) return `Connected ${a} to ${b} instead of ${oldA} to ${oldB}`;
      if (a !== oldA) return `Connected ${b} to ${a} instead of ${oldA}`;
      if (b !== oldB) return `Connected ${a} to ${b} instead of ${oldB}`;
      if (label && label !== old.label) return `Labelled ${cable(old)} as ${label}`;
      return label === '' && old.label ? `Took the label ${old.label} off ${cable(old)}` : changed(cable(old));
    }
    case 'cable.remove': { const c = was.cable.get(one.id); return c ? `Unplugged ${ends(c).map(end).join(' from ')}` : 'Removed a cable'; }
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
  const alike = shared(told.map((o) => o.op));
  const mixed = list([...some(devices, 'device'), ...some(all('cable.update'), 'cable')]);
  const exactly = alike && told.length > 1 ? sayExactly(before, count(told.length, alike.split('.')[0]), told) : sayMark(mixed, told);
  if (exactly) return exactly;

  /** 'its 24 cables' beside the one device they are all plugged into, otherwise '24 cables'. */
  const cables = (found: (Cable | undefined)[], ids: string[]): string[] => {
    const its = ids.length === 1 && found.every((c) => c && (touches(c.a, ids[0]) || touches(c.b, ids[0])));
    return some(found, 'cable', its ? () => 'cable' : undefined).map((text) => (its ? `its ${text}` : text));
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
  const said = did.length === 1 ? did[0] : `${did.slice(0, -1).join(', ')}${did.some((x) => x.includes(' and ')) ? ',' : ''} and ${did.at(-1)}`;
  return capital(said);
}
