// Thousands of random changes, sensible and silly, checking after every one that the record still holds together:
// nothing points at something that is gone, nothing overlaps, and undo puts back exactly what was there.
import { describe, expect, it } from 'vitest';
import { demoSite } from './demo/site.ts';
import { portsOf } from './faceplate.ts';
import { GENERIC } from './library/generic.ts';
import { endKey, isPanel } from './lookup.ts';
import { makeCable, makeDevice, makeRack, makeRoom, nowIso, placeEnd, portEnd } from './make.ts';
import { OpError, applyOps, whyNot } from './ops.ts';
import { describeOps } from './ops.words.ts';
import { Ops, Site, type CableEnd, type Device, type Op, type PhotoOn, type Place } from './schema.ts';

/** A dice that always rolls the same way for the same seed, so a failure can be repeated. */
function dice(seed: number) {
  let s = seed >>> 0;
  const roll = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = (n: number): number => Math.floor(roll() * n);
  return { roll, upTo, chance: (p: number): boolean => roll() < p, one: <T>(list: readonly T[]): T => list[upTo(list.length)] };
}
type Dice = ReturnType<typeof dice>;

function freeze<T>(x: T): T {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); for (const v of Object.values(x)) freeze(v); }
  return x;
}

let n = 0;
const id = (what: string): string => `${what}-new-${++n}`;

function somewhere(d: Dice, s: Site): Place {
  if (s.racks.length && d.chance(0.6)) {
    const rack = d.one(s.racks);
    return { type: 'rack', rackId: d.chance(0.03) ? 'no-such-rack' : rack.id, u: 1 + d.upTo(rack.units + 1), offset: d.chance(0.7) ? 0 : d.upTo(300), side: d.chance(0.9) ? 'front' : 'rear' };
  }
  return { type: 'room', roomId: d.chance(0.1) ? 'no-such-room' : d.chance(0.2) || !s.rooms.length ? null : d.one(s.rooms).id, spot: d.chance(0.5) ? 'By the door' : '' };
}

function anEnd(d: Dice, s: Site): CableEnd {
  if (d.chance(0.12) || !s.devices.length) return placeEnd('Wall jack');
  const dev = d.one(s.devices);
  const ports = [...portsOf(s.templates[dev.templateId]).keys()];
  if (!ports.length || d.chance(0.02)) return portEnd(dev.id, 'no-such-port');
  return portEnd(dev.id, d.one(ports), d.chance(isPanel(dev) ? 0.5 : 0.02) ? 'back' : 'front');
}

function photoOn(d: Dice, s: Site): PhotoOn {
  const dev = s.devices.length ? d.one(s.devices) : null;
  switch (d.upTo(6)) {
    case 0: return { type: 'site' };
    case 1: return s.racks.length ? { type: 'rack', rackId: d.one(s.racks).id } : { type: 'site' };
    case 2: return dev ? { type: 'device', deviceId: dev.id } : { type: 'site' };
    case 3: {
      const ports = dev ? [...portsOf(s.templates[dev.templateId]).keys()] : [];
      return dev && ports.length ? { type: 'port', deviceId: dev.id, portId: d.one(ports) } : { type: 'site' };
    }
    case 4: return s.cables.length ? { type: 'cable', cableId: d.one(s.cables).id } : { type: 'site' };
    default: return { type: 'device', deviceId: 'no-such-device' };
  }
}

function change(d: Dice, s: Site): Op {
  const dev = s.devices.length ? d.one(s.devices) : null;
  const rack = s.racks.length ? d.one(s.racks) : null;
  const cable = s.cables.length ? d.one(s.cables) : null;
  const photo = s.photos.length ? d.one(s.photos) : null;
  const room = s.rooms.length ? d.one(s.rooms) : null;
  const ways: (() => Op | null)[] = [
    () => ({ op: 'site.update', patch: { name: `Site ${d.upTo(99)}`, notes: d.chance(0.5) ? 'Something to know' : '' } }),
    () => ({ op: 'room.add', room: makeRoom(`Room ${d.upTo(99)}`, id('room')) }),
    () => room && { op: 'room.update', id: room.id, patch: { name: `Room ${d.upTo(99)}` } },
    () => (room && d.chance(0.4) ? { op: 'room.remove', id: room.id } : null),
    () => ({ op: 'rack.add', rack: makeRack({ id: id('rack'), name: 'Another rack', roomId: d.chance(0.1) ? 'no-such-room' : room?.id ?? null, units: 4 + d.upTo(30), inches: d.chance(0.8) ? 19 : 10 }) }),
    () => rack && { op: 'rack.update', id: rack.id, patch: d.chance(0.5) ? { units: 1 + d.upTo(42) } : { name: 'Renamed rack', roomId: d.chance(0.2) ? 'no-such-room' : room?.id ?? null } },
    () => (rack && d.chance(0.25) ? { op: 'rack.remove', id: rack.id } : null),
    () => ({ op: 'template.put', template: d.one(GENERIC) }),
    () => {
      const t = d.one(Object.values(s.templates));
      return { op: 'template.put', template: { ...t, units: t.form === 'rack' ? 1 + d.upTo(3) : t.units, groups: t.groups.map((g) => (d.chance(0.3) ? { ...g, count: Math.max(1, d.upTo(g.count + 4)), labels: [] } : g)) } };
    },
    ...Array.from({ length: 4 }, () => () => {
      const t = d.one(Object.values(s.templates));
      return { op: 'device.add', device: makeDevice({ id: id('device'), name: 'Something new', kind: t.kind, templateId: d.chance(0.03) ? 'no-such-type' : t.id, place: somewhere(d, s) }) } as Op;
    }),
    ...Array.from({ length: 4 }, () => () => dev && { op: 'device.update' as const, id: dev.id, patch: { place: somewhere(d, s) } }),
    () => dev && { op: 'device.update', id: dev.id, patch: { name: 'Renamed', status: d.one(['confirmed', 'to-confirm', 'flagged'] as const), flag: 'Why' } },
    () => dev && { op: 'device.update', id: dev.id, patch: { templateId: d.one(Object.keys(s.templates)) } },
    () => dev && { op: 'device.update', id: dev.id, patch: { kind: d.one(['switch', 'patch-panel', 'other', 'camera'] as const) } },
    ...Array.from({ length: 3 }, () => () => dev && { op: 'device.remove' as const, id: dev.id }),
    ...Array.from({ length: 4 }, () => () => {
      const ports = dev ? [...portsOf(s.templates[dev.templateId]).keys()] : [];
      return dev && ports.length ? { op: 'port.update' as const, deviceId: dev.id, portId: d.one(ports), patch: d.one([{ label: 'Bar' }, { label: '' }, { vlan: '20' }, { off: true }, { off: false }, { label: '', vlan: '', note: '', off: false }]) } : null;
    }),
    ...Array.from({ length: 9 }, () => () => ({ op: 'cable.add' as const, cable: makeCable({ id: id('cable'), a: anEnd(d, s), b: anEnd(d, s) }) })),
    ...Array.from({ length: 4 }, () => () => cable && { op: 'cable.update' as const, id: cable.id, patch: d.chance(0.5) ? { a: anEnd(d, s) } : { b: anEnd(d, s), label: 'Moved' } }),
    ...Array.from({ length: 4 }, () => () => cable && { op: 'cable.remove' as const, id: cable.id }),
    ...Array.from({ length: 4 }, () => () => ({ op: 'photo.add' as const, photo: { id: id('photo'), on: photoOn(d, s), caption: '', width: 800, height: 600, takenAt: nowIso(), by: 'Sam' } })),
    ...Array.from({ length: 2 }, () => () => photo && { op: 'photo.update' as const, id: photo.id, patch: d.chance(0.5) ? { caption: 'Behind the bar' } : { on: photoOn(d, s) } }),
    () => photo && { op: 'photo.remove', id: photo.id },
    () => ({ op: 'device.remove', id: 'no-such-device' }),
  ];
  for (;;) { const op = d.one(ways)(); if (op) return op; }
}

/** Everything that must be true of a record, whatever has been done to it. */
function broken(s: Site): string[] {
  const out: string[] = [];
  const device = new Map(s.devices.map((x) => [x.id, x]));
  const racks = new Set(s.racks.map((x) => x.id));
  const rooms = new Set(s.rooms.map((x) => x.id));
  const cables = new Set(s.cables.map((x) => x.id));
  const hasPort = (x: Device | undefined, port: string): boolean => !!x && !!s.templates[x.templateId] && portsOf(s.templates[x.templateId]).has(port);
  for (const [what, list] of Object.entries({ room: s.rooms, rack: s.racks, device: s.devices, cable: s.cables, photo: s.photos })) {
    if (new Set(list.map((x) => x.id)).size !== list.length) out.push(`two of the same ${what}`);
  }
  for (const r of s.racks) if (r.roomId && !rooms.has(r.roomId)) out.push(`rack ${r.id} is in a room that is gone`);
  for (const x of s.devices) {
    if (!s.templates[x.templateId]) out.push(`${x.id} is a type of equipment that is not there`);
    if (x.place.type === 'rack' && !racks.has(x.place.rackId)) out.push(`${x.id} is in a rack that is gone`);
    if (x.place.type === 'room' && x.place.roomId && !rooms.has(x.place.roomId)) out.push(`${x.id} is in a room that is gone`);
    const why = whyNot(s, x);
    if (why) out.push(`${x.id} should not be there: ${why.message}`);
    for (const p of Object.keys(x.ports)) if (!hasPort(x, p)) out.push(`${x.id} has a note on port ${p}, which it does not have`);
  }
  const jacks = new Map<string, string>();
  for (const c of s.cables) {
    if (c.a.type !== 'port' && c.b.type !== 'port') out.push(`${c.id} is not plugged into anything`);
    for (const e of [c.a, c.b]) {
      if (e.type !== 'port') continue;
      if (!hasPort(device.get(e.deviceId), e.portId)) out.push(`${c.id} is plugged into ${e.deviceId} ${e.portId}, which is not there`);
      if (e.side === 'back' && !isPanel(device.get(e.deviceId))) out.push(`${c.id} is in the back of something that has no back`);
      const key = endKey(e.deviceId, e.portId, e.side);
      if (jacks.has(key)) out.push(`${c.id} and ${jacks.get(key)} share ${key}`);
      jacks.set(key, c.id);
    }
  }
  for (const p of s.photos) {
    const on = p.on;
    const there = on.type === 'site' || (on.type === 'rack' && racks.has(on.rackId)) || (on.type === 'cable' && cables.has(on.cableId))
      || (on.type === 'device' && device.has(on.deviceId)) || (on.type === 'port' && hasPort(device.get(on.deviceId), on.portId));
    if (!there) out.push(`photo ${p.id} is of something that is gone (${JSON.stringify(on)})`);
  }
  return out;
}

const used = (s: Site): Set<string> => new Set(s.devices.map((x) => x.templateId));
/** What a person would call 'the same': the version number and time move on, and a type of equipment may stay on file. */
function same(s: Site, alsoTypes: Set<string>): unknown {
  const keep = used(s);
  return { ...s, version: 0, updatedAt: '', templates: Object.fromEntries(Object.entries(s.templates).filter(([k]) => keep.has(k) || alsoTypes.has(k)).sort(([a], [b]) => (a < b ? -1 : 1))) };
}

function attempt(s: Site, ops: Op[]): ReturnType<typeof applyOps> | OpError {
  try {
    return applyOps(s, ops);
  } catch (e) {
    if (e instanceof OpError) return e;
    throw e;
  }
}

describe('any change at all', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('keeps the record sound and can be undone exactly (dice %i)', (seed) => {
    const d = dice(seed * 7919);
    let site: Site = freeze(demoSite());
    const history: Op[][] = [];
    let done = 0;
    let refused = 0;
    for (let i = 0; i < 700; i++) {
      const ops = Array.from({ length: d.chance(0.75) ? 1 : 2 + d.upTo(4) }, () => change(d, site));
      freeze(ops);
      const what = `change ${i}: ${JSON.stringify(ops).slice(0, 700)}`;
      const r = attempt(site, ops);
      if (r instanceof OpError) {
        refused++;
        expect(r.message, what).toMatch(/^[A-Z0-9].*\.$/);
        continue;
      }
      done++;
      freeze(r);
      expect(broken(r.site), what).toEqual([]);
      if (i % 20 === 0) expect(Site.safeParse(r.site).success, what).toBe(true);
      expect(describeOps(site, r.site, ops), what).toMatch(/^[A-Z]/);

      const back = applyOps(r.site, r.undo.length ? Ops.parse(r.undo) : []);
      const types = new Set(Object.keys(site.templates));
      expect(same(back.site, types), `undoing ${what}`).toEqual(same(site, types));
      const again = applyOps(back.site, back.undo);
      const typesAfter = new Set(Object.keys(r.site.templates));
      expect(same(again.site, typesAfter), `redoing ${what}`).toEqual(same(r.site, typesAfter));

      history.push(r.undo);
      site = r.site;

      // Someone presses undo on an older change, after other people have carried on working.
      if (history.length > 5 && d.chance(0.1)) {
        const old = d.one(history);
        const late = attempt(site, old);
        if (!(late instanceof OpError)) {
          expect(broken(late.site), `undoing late: ${JSON.stringify(old).slice(0, 700)}`).toEqual([]);
          site = freeze(late.site);
        } else expect(late.message).toMatch(/^[A-Z0-9].*\.$/);
      }
    }
    expect(done).toBeGreaterThan(200);
    expect(refused).toBeGreaterThan(50);
  });
});
