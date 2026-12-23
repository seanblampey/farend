// Where the record says things are, set against where the switches see them.
import type { PortInfo } from '../faceplate.ts';
import { findModel, standIn } from '../library/index.ts';
import { endKey, lookup, portInfo, templateOf } from '../lookup.ts';
import type { Device, DeviceKind, Host, PortKind, Site, SiteLive, SwitchPort, Template } from '../schema.ts';
import { followFrom, networkMap } from '../trace.ts';
import { DEVICE_KINDS } from '../words.ts';
import { CAGES, networkPorts, topSpeed } from './equipment.ts';
import { matchHosts } from './match.ts';
import { seenThrough, sightOn, type Sight } from './network.ts';
import { portCalled } from './ports.ts';
import { remember } from './remember.ts';
import { answeringSwitches, type KnownSwitch } from './switches.ts';

export type Socket = { deviceId: string; portId: string };

/** The socket the record has on the far end of this one, straight through any patch panels. */
export function recordedFarEnd(site: Site, from: Socket): Socket | null {
  const { end } = followFrom(site, from);
  return end.type === 'port' ? { deviceId: end.deviceId, portId: end.portId } : null;
}

const past = new WeakMap<Site, Map<string, Set<string>>>();
/** Every device the record has beyond this port, near or far, so seeing one of them through it is no surprise. */
export function devicesPast(site: Site, from: Socket): Set<string> {
  let forSite = past.get(site);
  if (!forSite) past.set(site, (forSite = new Map()));
  const key = endKey(from.deviceId, from.portId);
  const hit = forSite.get(key);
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
  forSite.set(key, found);
  return found;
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

type HeardAt = Omit<SeenAt, 'sight'> & { portId: string };
const heardOn = remember((site: Site, live: SiteLive): Map<string, HeardAt[]> => {
  const known = [...answeringSwitches(site, live).values()];
  const switches = new Set(known.map((sw) => sw.host));
  const found = new Map<string, HeardAt[]>();
  for (const sw of known) for (const [portId, port] of sw.ports) {
    if (!port.up || seenThrough(live, sw.view, port).some((h) => switches.has(h))) continue; // the switch down there knows better
    for (const mac of port.macs) { const list = found.get(mac); if (list) list.push({ sw, port, portId }); else found.set(mac, [{ sw, port, portId }]); }
  }
  return found;
});

/** The port that leads to something, even when it is behind other gear such as a phone or a simple switch. null when nobody has heard it, or there could be two. */
export function leadsTo(site: Site, live: SiteLive, h: Host): HeardAt | null {
  const [only, ...more] = heardOn(site, live).get(h.mac) ?? [];
  return only && !more.length ? only : null;
}

/** What something on the network would be drawn as, or null when we can only shrug. */
function likelyTemplate(h: Host): Template | null {
  return findModel(h.maker, h.model) ?? (h.kind === 'other' ? null : standIn(h.kind));
}

/** The quickest a port can go: the switch's own word for it, then what its model says. */
export function portSpeed(site: Site, live: SiteLive, at: Socket): number | null {
  return answeringSwitches(site, live).get(at.deviceId)?.ports.get(at.portId)?.maxSpeed ?? portInfo(site, at.deviceId, at.portId)?.group.speed ?? null;
}

/** Gear that usually takes its power through one particular socket, so that is the one that leads to the switch. */
const TAKES_POWER = new Set<DeviceKind>(['phone', 'access-point', 'camera', 'speaker', 'tv', 'till', 'controller', 'sensor', 'door', 'iot']);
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
  const powered = TAKES_POWER.has(t.kind) ? all.filter((p) => p.group.poe !== 'none') : [];
  const [only, ...more] = powered.length ? powered : all;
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
type FarGear = { is: 'recorded'; device: Device; portId: string | null } | { is: 'stranger'; host: Host };

/** Goes by the record, unless the switch has proved that something else is there. */
export function farGear(site: Site, live: SiteLive, sw: KnownSwitch, portId: string, port: SwitchPort): FarGear | null {
  const from = { deviceId: sw.deviceId, portId };
  const known = lookup(site).device;
  const recorded = recordedFarEnd(site, from);
  const sight = sightOn(live, sw.view, port);
  const { device, host } = matchHosts(site, live);
  const proven = sight && known.get(device.get(sight.host.key) ?? '');
  if (sight && proven && !devicesPast(site, from).has(proven.id)) return { is: 'recorded', device: proven, portId: landsOn(site, live, proven.id, { sw, port, sight }) };
  // Something nobody has written down is there, and it is not the recorded device going by another name.
  if (sight && !proven && (!recorded || host.has(recorded.deviceId))) return { is: 'stranger', host: sight.host };
  const there = recorded && known.get(recorded.deviceId);
  return there ? { is: 'recorded', device: there, portId: recorded.portId } : null;
}

/** How quickly whatever is on the far end of a switch port can go, or null when nobody knows. */
export function farSpeed(site: Site, live: SiteLive, sw: KnownSwitch, portId: string, port: SwitchPort): number | null {
  const far = farGear(site, live, sw, portId, port);
  if (far?.is !== 'recorded') { const t = far && likelyTemplate(far.host); return t && topSpeed(t); }
  return far.portId ? portSpeed(site, live, { deviceId: far.device.id, portId: far.portId }) : topSpeed(templateOf(site, far.device));
}
