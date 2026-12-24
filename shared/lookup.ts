// Fast answers to 'what is where' for one version of a site. Built once per version and remembered.
import { faceplate, portsOf, type PortInfo } from './faceplate.ts';
import { RACK_UNIT } from './make.ts';
import type { Cable, CableEnd, Device, DeviceKind, PortGroup, PortKind, Rack, Room, Site, Template } from './schema.ts';
import { DEVICE_KINDS, POE_WORDS, isRackBit, takesPower } from './words.ts';

export type Side = 'front' | 'back';
export type PortRef = { deviceId: string; portId: string; side?: Side };

export const endKey = (deviceId: string, portId: string, side: Side = 'front'): string => `${deviceId}/${portId}/${side}`;

export type Lookup = {
  device: Map<string, Device>;
  rack: Map<string, Rack>;
  room: Map<string, Room>;
  cable: Map<string, Cable>;
  /** By endKey(): which cable is in this jack. */
  cableAt: Map<string, Cable>;
  /** Every cable touching a device. */
  cablesOf: Map<string, Cable[]>;
  /** Devices in a rack, top to bottom then left to right. */
  inRack: Map<string, Device[]>;
  /** Devices that are out in the building. */
  loose: Device[];
};

const cache = new WeakMap<Site, Lookup>();

export function lookup(site: Site): Lookup {
  const hit = cache.get(site);
  if (hit) return hit;
  const l: Lookup = {
    device: new Map(site.devices.map((d) => [d.id, d])),
    rack: new Map(site.racks.map((r) => [r.id, r])),
    room: new Map(site.rooms.map((r) => [r.id, r])),
    cable: new Map(site.cables.map((c) => [c.id, c])),
    cableAt: new Map(), cablesOf: new Map(), inRack: new Map(site.racks.map((r) => [r.id, []])), loose: [],
  };
  for (const c of site.cables) {
    const touched = new Set<string>();
    for (const e of [c.a, c.b]) {
      if (e.type !== 'port') continue;
      l.cableAt.set(endKey(e.deviceId, e.portId, e.side), c);
      touched.add(e.deviceId);
    }
    for (const id of touched) {
      const list = l.cablesOf.get(id);
      if (list) list.push(c); else l.cablesOf.set(id, [c]);
    }
  }
  for (const d of site.devices) {
    const list = d.place.type === 'rack' ? l.inRack.get(d.place.rackId) : undefined;
    if (list) list.push(d); else l.loose.push(d);
  }
  for (const list of l.inRack.values()) {
    list.sort((a, b) => (a.place.type === 'rack' && b.place.type === 'rack' ? b.place.u - a.place.u || a.place.offset - b.place.offset : 0));
  }
  cache.set(site, l);
  return l;
}

const UNKNOWN: Template = {
  id: 'unknown', maker: '', model: 'Unknown equipment', kind: 'other', form: 'desktop', units: 0, width: 160, height: 30, depth: 110,
  finish: 'graphite', groups: [], drives: null, source: '', custom: false,
};

export const templateOf = (site: Site, d: Device): Template => site.templates[d.templateId] ?? UNKNOWN;

/** What a device is, for the line under its name: 'Wi-Fi access point, Ubiquiti U7-Pro'. It says nothing twice, and nothing the name says already. */
export function aboutDevice(site: Site, d: Device): string {
  const t = templateOf(site, d);
  const kind = DEVICE_KINDS[d.kind].one;
  const model = `${t.maker} ${t.model}`.trim();
  const plain = (text: string): string => text.trim().toLowerCase();
  // A general type is named after what it is, such as '24-port switch'.
  const parts = !t.maker && !t.custom ? [d.kind === t.kind ? model : kind] : plain(model).includes(plain(kind)) ? [model] : [kind, model];
  return parts.filter((x) => x && plain(x) !== plain(d.name)).join(', ');
}

export function portInfo(site: Site, deviceId: string, portId: string): PortInfo | undefined {
  const d = lookup(site).device.get(deviceId);
  return d && portsOf(templateOf(site, d)).get(portId);
}

/** What to call a port on screen: the handwritten label if there is one, otherwise the printed number. */
export function portName(site: Site, deviceId: string, portId: string): string {
  const d = lookup(site).device.get(deviceId);
  return d?.ports[portId]?.label || portInfo(site, deviceId, portId)?.label || portId;
}

/** How many rack units it takes up, whether it bolts in or sits on a shelf. */
export const unitsHigh = (t: Template): number => (t.form === 'rack' ? Math.max(1, t.units) : Math.max(1, Math.ceil((t.height - 1) / RACK_UNIT)));

export const isPanel = (d: { kind: DeviceKind } | undefined): boolean => d?.kind === 'patch-panel';

/**
 * Whether it can answer on the network, so there is something to say about it right now and something to watch. Patch panels and bits of rack
 * never do. A power strip or a battery backup does when it has a network socket, or when somebody has written down its address.
 */
export const canAnswer = (d: Pick<Device, 'kind' | 'ip' | 'mac'>, t: Template): boolean =>
  !isPanel(d) && !isRackBit(d.kind) && ((d.kind !== 'pdu' && d.kind !== 'ups') || !!d.ip || !!d.mac || t.groups.some((g) => g.kind === 'rj45'));

/** The other end of a cable, seen from one of its jacks. */
export function otherEnd(c: Cable, from: { deviceId: string; portId: string; side?: Side }): CableEnd {
  const a = c.a;
  const same = a.type === 'port' && a.deviceId === from.deviceId && a.portId === from.portId && a.side === (from.side ?? 'front');
  return same ? c.b : c.a;
}

/** Bolted to the back of its rack, so it looks out of that side. On a set of shelves everything faces the room. */
export const facesBack = (site: Site, d: Pick<Device, 'place'>): boolean => d.place.type === 'rack' && d.place.side === 'rear' && lookup(site).rack.get(d.place.rackId)?.kind !== 'shelf';

/** 'unit 5', or 'unit 5 at the back'. '' for anything that isn't in a rack. */
export const unitAt = (site: Site, d: Pick<Device, 'place'>): string => (d.place.type === 'rack' ? `unit ${d.place.u}${facesBack(site, d) ? ' at the back' : ''}` : '');

/** Words a spot can start with that aren't anybody's name. After the room's name they read on, without their capital. */
const ORDINARY = /^(Above|Against|Along|At|Back|Behind|Below|Beside|Between|Bottom|By|Cabinet|Ceiling|Corner|Counter|Cupboard|Desk|East|End|Floor|Front|Hanging|High|In|Inside|Left|Low|Middle|Near|Next|North|On|Opposite|Outside|Over|Rear|Right|Shelf|Side|South|Top|Under|Underneath|Up|Upstairs|Wall|West|Window)(?= [^\p{Lu}]|,|$)/u;

/** Where a device is, in words: 'Main rack, unit 22' or 'Taproom, above the bar'. `asTyped` leaves the spot just as somebody wrote it. */
export function whereIs(site: Site, d: Device, asTyped = false): string {
  const l = lookup(site);
  if (d.place.type === 'rack') {
    const r = l.rack.get(d.place.rackId);
    return r ? `${r.name}, ${unitAt(site, d)}` : 'Not placed yet';
  }
  const room = d.place.roomId ? l.room.get(d.place.roomId)?.name : '';
  const spot = room && !asTyped ? d.place.spot.replace(ORDINARY, (word) => word.toLowerCase()) : d.place.spot;
  return [room, spot].filter(Boolean).join(', ') || 'Not placed yet';
}

/** Nobody mixes up a network port with a power inlet, so each sort is counted by itself. */
const sortOf = (k: PortKind): string => (k === 'outlet' ? k : takesPower(k) ? 'power' : k === 'usb' || k === 'console' ? 'other' : 'network');
/** The ports that carry the network, leaving out power, USB and the console. */
export const networkPorts = (t: Template): PortInfo[] => [...portsOf(t).values()].filter((p) => sortOf(p.kind) === 'network');

/** Gear that hands PoE out. */
const GIVES_POE = new Set<DeviceKind>(['switch', 'router', 'firewall', 'modem', 'recorder', 'other']);
/** Is this how the thing gets its own power? True of the jack on a camera or a desk phone, and of the one behind an access point that hands PoE on through another. */
export const runsOnPoe = (t: Template, g: PortGroup): boolean =>
  g.poe !== 'none' && !GIVES_POE.has(t.kind) && !isPanel(t) && (g.role === 'uplink' || !t.groups.some((x) => x.poe !== 'none' && x.role === 'uplink'));
/** 'PoE+, up to 30 W' on a port that gives power, 'Runs on PoE+' on one that takes it, '' where there is none. */
export const poeText = (t: Template, g: PortGroup): string => (g.poe === 'none' || isPanel(t) ? '' : runsOnPoe(t, g) ? `Runs on ${POE_WORDS[g.poe].split(',')[0]}` : POE_WORDS[g.poe]);

const alone = new WeakMap<Template, Set<string>>();
/** The sorts of port that a type of equipment has only one of. Counted once, because both ends of every cable ask. */
function onlyOneOf(t: Template): Set<string> {
  const known = alone.get(t);
  if (known) return known;
  const many = new Map<string, number>();
  for (const g of t.groups) many.set(sortOf(g.kind), (many.get(sortOf(g.kind)) ?? 0) + g.count);
  const one = new Set([...many].flatMap(([sort, n]) => (n === 1 ? [sort] : [])));
  alone.set(t, one);
  return one;
}

/** Which port it is: 'port 17', 'outlet 1', 'Power 2', or '' when it is the only one of its sort and saying so would only be noise. */
export function whichPort(site: Site, deviceId: string, portId: string): string {
  const d = lookup(site).device.get(deviceId);
  const kind = portInfo(site, deviceId, portId)?.kind;
  const sort = kind && sortOf(kind);
  if (d && (sort === 'network' || sort === 'power') && onlyOneOf(templateOf(site, d)).has(sort)) return '';
  const name = portName(site, deviceId, portId);
  return sort === 'power' ? name : `${sort === 'outlet' ? 'outlet' : 'port'} ${name}`;
}

/** Where a cable ends: 'Core switch port 17', 'Battery backup outlet 1', or just 'Till 1' for something with a single port. */
export function describeEnd(site: Site, e: CableEnd): string {
  if (e.type !== 'port') return e.text;
  const d = lookup(site).device.get(e.deviceId);
  return d ? [d.name, whichPort(site, d.id, e.portId)].filter(Boolean).join(' ') : 'Unknown port';
}

/** Runs of empty rack units, top to bottom. */
export function freeSpace(site: Site, rackId: string): { from: number; to: number }[] {
  const l = lookup(site);
  const rack = l.rack.get(rackId);
  if (!rack) return [];
  const used = new Set<number>();
  for (const d of l.inRack.get(rackId) ?? []) {
    if (d.place.type !== 'rack') continue;
    const h = unitsHigh(templateOf(site, d));
    for (let u = d.place.u; u < d.place.u + h; u++) used.add(u);
  }
  const out: { from: number; to: number }[] = [];
  for (let u = rack.units; u >= 1; u--) {
    if (used.has(u)) continue;
    const last = out[out.length - 1];
    if (last && last.from === u + 1) last.from = u; else out.push({ from: u, to: u });
  }
  return out;
}

export { faceplate, portsOf };
