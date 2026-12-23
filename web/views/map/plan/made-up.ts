// Made-up networks for the tests: far bigger, longer and stranger than the sample.
import { internetEnd, makeCable, makeDevice, makeGroup, makeRack, makeRoom, makeSite, makeTemplate, placeEnd, portEnd } from '../../../../shared/make.ts';
import { endKey, lookup, portsOf, templateOf } from '../../../../shared/lookup.ts';
import type { Cable, CableEnd, Device, DeviceKind, Room, Site, Template } from '../../../../shared/schema.ts';
import { JACKETS } from '../../../../shared/words.ts';

const AT = '2026-12-01T00:00:00.000Z';
const template = (id: string, kind: DeviceKind, ports: number): Template => makeTemplate({
  id, maker: 'Made up', model: id, kind, form: 'desktop',
  groups: Array.from({ length: Math.max(1, Math.ceil(ports / 96)) }, (_, i) => makeGroup({ id: `p${i}`, kind: 'rj45', count: Math.min(96, ports - i * 96), start: i * 96 + 1 })),
});

/** Plugs things together by name, using the next free port at each end. */
export function network(name = 'Made up') {
  const templates: Record<string, Template> = {};
  const devices: Device[] = [];
  const cables: Cable[] = [];
  const rooms: Room[] = [];
  const next = new Map<string, number>();
  const free = (id: string): CableEnd => { const n = next.get(id) ?? 0; next.set(id, n + 1); return portEnd(id, `p${Math.floor(n / 96)}-${(n % 96) + 1}`); };
  const lead = (a: CableEnd, b: CableEnd): void => { cables.push(makeCable({ id: `c${cables.length}`, a, b, color: JACKETS[cables.length % JACKETS.length].hex })); };
  const kit = {
    room(id: string, title = id): string { rooms.push(makeRoom(title, id)); return id; },
    add(id: string, kind: DeviceKind, room: string | null = null, ports = 4): string {
      const type = `${kind}-${ports}`;
      templates[type] ??= template(type, kind, ports);
      devices.push(makeDevice({ id, name: id, kind, templateId: type, place: { type: 'room', roomId: room, spot: '' } }));
      return id;
    },
    /** From the first to the second; the first is the one nearer the internet. */
    join(a: string, b: string): void { lead(free(a), free(b)); },
    street(id: string, text = 'Fibre'): void { lead(free(id), internetEnd(text)); },
    jack(id: string, text: string): void { lead(free(id), placeEnd(text)); },
    site: (): Site => makeSite({ id: 's', name, createdAt: AT, rooms, racks: [makeRack({ id: 'k', name: 'Rack', roomId: null })], templates, devices, cables }),
  };
  return kit;
}
export type Network = ReturnType<typeof network>;

/** A repeatable source of numbers from 0 up to 1. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const ENDS: DeviceKind[] = ['computer', 'phone', 'camera', 'access-point', 'printer', 'till', 'tv', 'sensor'];

/** One internet box, a core switch, and `switches` switches with `each` things on every one. */
export function campus(switches: number, each: number): Site {
  const n = network(`${switches * each} things`);
  n.room('comms', 'Comms room');
  n.add('box', 'modem', 'comms'); n.add('router', 'firewall', 'comms', 8); n.add('core', 'switch', 'comms', 96);
  n.street('box'); n.join('box', 'router'); n.join('router', 'core');
  for (let i = 0; i < switches; i++) {
    const room = n.room(`floor-${i}`, `Floor ${i + 1}`);
    n.add(`sw-${i}`, 'switch', room, 48);
    n.join('core', `sw-${i}`);
    for (let k = 0; k < each; k++) { const id = n.add(`t-${i}-${k}`, ENDS[k % ENDS.length], k % 5 ? room : 'comms', 2); n.join(`sw-${i}`, id); }
  }
  return n.site();
}

/** Everything on one enormous switch. */
export function star(things: number, rooms: number): Site {
  const n = network(`Star of ${things}`);
  for (let i = 0; i < rooms; i++) n.room(`r${i}`, `Room ${i + 1}`);
  n.add('box', 'modem', 'r0'); n.add('core', 'switch', 'r0', things + 2);
  n.street('box'); n.join('box', 'core');
  for (let i = 0; i < things; i++) n.join('core', n.add(`t${i}`, ENDS[i % ENDS.length], `r${i % rooms}`, 2));
  return n.site();
}

/** Switch after switch, each with `each` things of its own. */
export function chain(length: number, each: number): Site {
  const n = network(`Chain of ${length}`);
  n.room('a', 'Long corridor');
  n.add('box', 'modem', 'a'); n.street('box');
  let last = 'box';
  for (let i = 0; i < length; i++) {
    const id = n.add(`sw${i}`, 'switch', 'a', 8);
    n.join(last, id);
    for (let k = 0; k < each; k++) n.join(id, n.add(`t${i}-${k}`, 'camera', 'a', 2));
    last = id;
  }
  return n.site();
}

/** Switches in circles, doubled up leads, and a server on two switches at once. */
export function loops(): Site {
  const n = network('Loops');
  n.room('a', 'Hall'); n.room('b', 'Shed');
  n.add('box', 'modem', 'a'); n.add('fw', 'firewall', 'a', 8); n.street('box'); n.join('box', 'fw');
  for (const id of ['s1', 's2', 's3', 's4', 's5', 's6']) n.add(id, 'switch', id > 's3' ? 'b' : 'a', 16);
  n.join('fw', 's1'); n.join('fw', 's1'); // two leads side by side
  n.join('s1', 's2'); n.join('s1', 's3'); n.join('s2', 's3'); // a triangle
  n.join('s2', 's4'); n.join('s4', 's5'); n.join('s5', 's6'); n.join('s6', 's3'); // a ring through both rooms
  n.join('s1', 's4'); n.join('s1', 's2');
  for (const [i, id] of ['s1', 's2', 's3', 's4', 's5', 's6'].entries()) for (let k = 0; k < 3; k++) n.join(id, n.add(`pc${i}${k}`, 'computer', i > 2 ? 'b' : 'a', 2));
  n.add('server', 'server', 'a', 6);
  for (const id of ['s1', 's3', 's6', 's1']) n.join(id, 'server');
  return n.site();
}

/** Two internet connections, joined; a third on its own; and a second cable straight into the router. */
export function twoWays(): Site {
  const n = network('Two ways in');
  n.room('a', 'Office'); n.room('b', 'Warehouse');
  n.add('nbn', 'modem', 'a'); n.add('lte', 'modem', 'a'); n.add('rt', 'router', 'a', 8); n.add('sw', 'switch', 'a', 24);
  n.street('nbn', 'Fibre to the premises'); n.street('lte', 'Mobile'); n.street('rt', 'Second fibre');
  n.join('nbn', 'rt'); n.join('lte', 'rt'); n.join('rt', 'sw');
  for (let i = 0; i < 9; i++) n.join('sw', n.add(`pc${i}`, 'computer', i % 2 ? 'a' : 'b', 2));
  n.add('nbn2', 'modem', 'b'); n.add('rt2', 'router', 'b', 8); n.street('nbn2', 'Warehouse fibre'); n.join('nbn2', 'rt2');
  for (let i = 0; i < 6; i++) n.join('rt2', n.add(`w${i}`, 'camera', 'b', 2));
  n.join('sw', 'rt2'); // the two networks help each other out
  n.add('alone', 'modem', 'b'); n.street('alone', 'Alarm line');
  return n.site();
}

/** Three connections into one room: two networks side by side, and a third that is only there to back up the second. */
export function threeWays(): Site {
  const n = network('Three ways in');
  n.room('a', 'Comms room'); n.room('b', 'Upstairs');
  for (const [box, sort] of [['first', 'Fibre'], ['second', 'Cable'], ['third', 'Mobile']]) { n.add(box, 'router', 'a', 12); n.street(box, sort); }
  for (let i = 0; i < 5; i++) { n.join('first', n.add(`p${i}`, 'computer', i % 2 ? 'a' : 'b', 2)); n.join('second', n.add(`c${i}`, 'camera', i % 2 ? 'a' : 'b', 2)); }
  n.join('third', 'second');
  return n.site();
}

/** Two internet cables straight into one box, and a modem beside it for when both are out. */
export function threeIn(): Site {
  const n = network('Three into one');
  n.room('a', 'Comms room');
  n.add('fw', 'firewall', 'a', 8); n.add('lte', 'modem', 'a');
  n.street('fw', 'Fibre'); n.street('fw', 'Second fibre'); n.street('lte', 'Mobile'); n.join('lte', 'fw');
  for (let i = 0; i < 4; i++) n.join('fw', n.add(`pc${i}`, 'computer', 'a', 2));
  return n.site();
}

/** A server with `leads` cables of its own to the storage behind it. */
export function bundle(leads: number): Site {
  const n = network('Bundle');
  n.room('a', 'Server room');
  n.add('box', 'router', 'a', 8); n.street('box');
  n.add('server', 'server', 'a', 64); n.add('storage', 'storage', 'a', 64); n.join('box', 'server');
  for (let i = 0; i < leads; i++) n.join('server', 'storage');
  for (let i = 0; i < 4; i++) n.join('box', n.add(`pc${i}`, 'computer', 'a', 2));
  return n.site();
}

/** A shelf of gear nobody has plugged in yet, one switch with things on it, and cameras behind a recorder. */
export function unplugged(): Site {
  const n = network('Unplugged');
  n.room('a', 'Store'); n.room('b', 'Office');
  for (let i = 0; i < 40; i++) n.add(`x${i}`, ENDS[i % ENDS.length], i % 3 === 0 ? null : i % 3 === 1 ? 'a' : 'b', 2);
  n.add('spare', 'switch', 'a', 8);
  n.add('bench', 'switch', 'b', 8);
  for (let i = 0; i < 5; i++) n.join('bench', n.add(`b${i}`, 'computer', 'b', 2));
  n.jack('bench', 'Wall jack by the window');
  n.add('nvr', 'recorder', 'a', 8);
  for (let i = 0; i < 4; i++) n.join('nvr', n.add(`cam${i}`, 'camera', 'a', 2));
  return n.site();
}

/** Anything plugged into anything. */
export function jumble(seed: number, things: number, cables: number): Site {
  const r = dice(seed);
  const n = network(`Jumble ${seed}`);
  const rooms = Array.from({ length: 1 + Math.floor(r() * 7) }, (_, i) => n.room(`r${i}`, `Room ${i}`));
  const kinds: DeviceKind[] = ['switch', 'switch', 'router', 'modem', 'access-point', 'phone', 'recorder', ...ENDS];
  const ids = Array.from({ length: things }, (_, i) => n.add(`d${i}`, kinds[Math.floor(r() * kinds.length)], r() < 0.1 ? null : rooms[Math.floor(r() * rooms.length)], 48));
  const any = (): string => ids[Math.floor(r() * r() * ids.length)];
  for (let i = 0; i < cables; i++) { const [a, b] = [any(), any()]; if (a !== b) n.join(a, b); }
  for (let i = 0; i < Math.floor(r() * 4); i++) n.street(any(), `Line ${i}`);
  for (let i = 0; i < 3; i++) n.jack(any(), `Wall jack ${i}`);
  return n.site();
}

/** The same site with one more thing on a switch, just like one that is already there. */
export function oneMore(site: Site, on: string, like: string): Site {
  const l = lookup(site);
  const free = (id: string): string => ([...portsOf(templateOf(site, l.device.get(id) as Device)).values()].find((p) => p.kind === 'rj45' && !l.cableAt.has(endKey(id, p.id))) as { id: string }).id;
  const twin = l.device.get(like) as Device;
  const jack = [...portsOf(templateOf(site, twin)).values()].find((p) => p.kind === 'rj45') as { id: string };
  return { ...site, devices: [...site.devices, makeDevice({ ...twin, id: 'one-more', name: 'One more' })], cables: [...site.cables, makeCable({ id: 'one-more-lead', a: portEnd(on, free(on)), b: portEnd('one-more', jack.id) })] };
}

/** The same site without one thing and its cables. */
export function oneLess(site: Site, id: string): Site {
  return { ...site, devices: site.devices.filter((d) => d.id !== id), cables: site.cables.filter((c) => ![c.a, c.b].some((e) => e.type === 'port' && e.deviceId === id)) };
}
