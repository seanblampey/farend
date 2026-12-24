// Where the record says things are, set against where the switches see them.
import type { PortInfo } from '../faceplate.ts';
import { findModel, standIn } from '../library/index.ts';
import { endKey, lookup, portInfo, runsOnPoe, templateOf } from '../lookup.ts';
import type { Device, DeviceKind, Host, PortKind, Site, SiteLive, SwitchPort, Template } from '../schema.ts';
import { followFrom, networkMap } from '../trace.ts';
import { DEVICE_KINDS } from '../words.ts';
import { CAGES, networkPorts, topSpeed } from './equipment.ts';
import { matchHosts } from './match.ts';
import { networkOf, seenThrough, sightOn, type Sight } from './network.ts';
import { portCalled } from './ports.ts';
import { once, remember } from './remember.ts';
import { answeringSwitches, type KnownSwitch } from './switches.ts';

export type Socket = { deviceId: string; portId: string };

const farEnds = once<Site, Map<string, Socket | null>>(() => new Map());
/** The socket the record has on the far end of this one, straight through any patch panels. */
export function recordedFarEnd(site: Site, from: Socket): Socket | null {
  const known = farEnds(site);
  const key = endKey(from.deviceId, from.portId);
  let far = known.get(key);
  if (far === undefined) {
    const { end } = followFrom(site, from);
    known.set(key, (far = end.type === 'port' ? { deviceId: end.deviceId, portId: end.portId } : null));
  }
  return far;
}

/** Looks up nearly all of those in one go, for when everything is about to be asked for: the map of the network has followed the cables already. */
export function followAll(site: Site): void {
  const known = farEnds(site);
  for (const { a, b } of networkMap(site).links) known.set(endKey(a.deviceId, a.portId), b).set(endKey(b.deviceId, b.portId), a);
}

const past = once<Site, Map<string, Set<string>>>(() => new Map());
/** Every device the record has beyond this port, near or far. */
function devicesPast(site: Site, from: Socket): Set<string> {
  const known = past(site);
  const key = endKey(from.deviceId, from.portId);
  const hit = known.get(key);
  if (hit) return hit;
  const first = recordedFarEnd(site, from)?.deviceId;
  const found = new Set<string>(first ? [first] : []);
  const { device } = lookup(site);
  const { linksOf } = networkMap(site);
  for (const id of found) {
    const d = device.get(id);
    if (id === from.deviceId || !d || !DEVICE_KINDS[d.kind].forwards) continue;
    for (const k of linksOf.get(id) ?? []) found.add(k.a.deviceId === id ? k.b.deviceId : k.a.deviceId);
  }
  found.delete(from.deviceId);
  known.set(key, found);
  return found;
}

/** Whether the record has a device somewhere beyond this port, so that seeing it through there is no surprise. */
export function isPast(site: Site, from: Socket, deviceId: string): boolean {
  if (deviceId === from.deviceId) return false;
  // It is nearly always the one right there, while everything beyond an uplink can be most of the building.
  return recordedFarEnd(site, from)?.deviceId === deviceId || devicesPast(site, from).has(deviceId);
}

/** Somewhere a switch has proved something is plugged in. `portId` is null when that port could not be lined up with a printed one. */
export type SeenAt = { sw: KnownSwitch; port: SwitchPort; portId: string | null; sight: Sight };

/** By host key: every port that thing is proved to be plugged into. */
export const whereSeen = remember((site: Site, live: SiteLive): Map<string, SeenAt[]> => {
  const found = new Map<string, SeenAt[]>();
  for (const sw of answeringSwitches(site, live).values()) for (const port of sw.view.ports) {
    const sight = sightOn(live, sw.view, port);
    if (!sight) continue;
    const at: SeenAt = { sw, port, portId: sw.portIds.get(port.index) ?? null, sight };
    const list = found.get(sight.host.key);
    if (list) list.push(at); else found.set(sight.host.key, [at]);
  }
  return found;
});

export type HeardAt = Omit<SeenAt, 'sight'> & { portId: string };
/** By hardware address: the port that leads to each of these, even when it is behind other gear such as a phone or a simple switch. Leaves out what nobody has heard, or what could be in two places. */
export function leadingTo(site: Site, live: SiteLive, hosts: Host[]): Map<string, HeardAt> {
  const wanted = new Set(hosts.map((h) => h.mac));
  const known = [...answeringSwitches(site, live).values()];
  const switches = new Set(known.map((sw) => sw.host));
  const { byMac } = networkOf(live);
  const found = new Map<string, HeardAt | null>();
  for (const sw of known) {
    const isSwitch = (mac: string): boolean => { const h = byMac.get(mac); return h !== undefined && h !== sw.host && switches.has(h); };
    for (const [portId, port] of sw.ports) {
      // An uplink can hear thousands, and another switch is soon found among them. The switch down there knows better.
      if (!port.up || port.macs.some(isSwitch) || !port.macs.some((mac) => wanted.has(mac)) || seenThrough(live, sw.view, port).some((h) => switches.has(h))) continue;
      for (const mac of port.macs) if (wanted.has(mac)) found.set(mac, found.has(mac) ? null : { sw, port, portId });
    }
  }
  return new Map([...found].filter((x): x is [string, HeardAt] => x[1] !== null));
}

/** What something on the network would be drawn as, or null when we can only shrug. */
function likelyTemplate(h: Host): Template | null {
  return findModel(h.maker, h.model) ?? (h.kind === 'other' ? null : standIn(h.kind));
}

/** The quickest a port can go: the switch's own word for it, then what its model says. */
export function portSpeed(site: Site, live: SiteLive, at: Socket): number | null {
  return answeringSwitches(site, live).get(at.deviceId)?.ports.get(at.portId)?.maxSpeed ?? portInfo(site, at.deviceId, at.portId)?.group.speed ?? null;
}

/** Joined up in all sorts of ways, so a socket made for the way out says little about these. */
const JOINS_NETWORKS = new Set<DeviceKind>(['switch', 'router', 'firewall', 'modem']);
const isCage = (k: PortKind): boolean => CAGES.includes(k);

/** Sockets a cable from this kind of port could go into. */
export function socketsFor(t: Template, kind: PortKind): PortInfo[] {
  const all = networkPorts(t);
  const alike = all.filter((p) => isCage(p.kind) === isCage(kind));
  return alike.length ? alike : all;
}

/** The one socket that must be meant, going by what the far end called it or by there being no other. null when it could be several. */
export function socketOn(t: Template, farPort: string, kind: PortKind): string | null {
  const called = portCalled(t, farPort, kind);
  if (called) return called;
  const all = socketsFor(t, kind);
  // What it takes its power through leads to the switch, and so does the one marked for that beside the jacks for cameras on a recorder.
  const powered = all.filter((p) => runsOnPoe(t, p.group));
  const meant = powered.length || JOINS_NETWORKS.has(t.kind) ? powered : all.filter((p) => p.group.role === 'uplink');
  const [only, ...more] = meant.length ? meant : all;
  return only && !more.length ? only.id : null;
}

/** The socket on a recorded device that a cable from this switch port must be in. null when it could be one of several. */
export function landsOn(site: Site, live: SiteLive, deviceId: string, from: { sw: KnownSwitch; port: SwitchPort; sight: Sight }): string | null {
  const d = lookup(site).device.get(deviceId);
  if (!d) return null;
  // If the far end is a switch that answers too, it can say which of its ports leads back here.
  const theirs = answeringSwitches(site, live).get(deviceId);
  const back = theirs ? [...theirs.ports].filter(([, p]) => sightOn(live, theirs.view, p)?.host.key === from.sw.host.key).map(([portId]) => portId) : [];
  if (back.length === 1) return back[0];
  const socket = socketOn(templateOf(site, d), from.sight.farPort, from.port.kind);
  return !back.length || (socket && back.includes(socket)) ? socket : null;
}

/** What is really on the far end of a switch port. `portId` is null when it could be in one of several sockets. */
export type FarGear = { is: 'recorded'; device: Device; portId: string | null } | { is: 'stranger'; host: Host };

/** Goes by the record, unless the switch has proved that something else is there. */
export function farGear(site: Site, live: SiteLive, sw: KnownSwitch, portId: string, port: SwitchPort): FarGear | null {
  const from = { deviceId: sw.deviceId, portId };
  const known = lookup(site).device;
  const recorded = recordedFarEnd(site, from);
  const sight = sightOn(live, sw.view, port);
  const { device, host } = matchHosts(site, live);
  const proven = sight && known.get(device.get(sight.host.key) ?? '');
  if (sight && proven && !isPast(site, from, proven.id)) return { is: 'recorded', device: proven, portId: landsOn(site, live, proven.id, { sw, port, sight }) };
  // Something nobody has written down is there, and it is not the recorded device going by another name.
  if (sight && !proven && (!recorded || host.has(recorded.deviceId))) return { is: 'stranger', host: sight.host };
  const there = recorded && known.get(recorded.deviceId);
  return there ? { is: 'recorded', device: there, portId: recorded.portId } : null;
}

/** How quickly that can go, or null when nobody knows. */
export function speedOf(site: Site, live: SiteLive, far: FarGear | null): number | null {
  if (far?.is !== 'recorded') { const t = far && likelyTemplate(far.host); return t && topSpeed(t); }
  return far.portId ? portSpeed(site, live, { deviceId: far.device.id, portId: far.portId }) : topSpeed(templateOf(site, far.device));
}
export const farSpeed = (site: Site, live: SiteLive, sw: KnownSwitch, portId: string, port: SwitchPort): number | null => speedOf(site, live, farGear(site, live, sw, portId, port));
