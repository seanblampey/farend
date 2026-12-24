// Works out whether something the record does not match is really new, or something recorded turning up in a new guise.
import { networkPorts } from '../equipment.ts';
import { templateOf } from '../../lookup.ts';
import { tidyMac } from '../../make.ts';
import type { Device, DeviceKind, Host, SwitchPort } from '../../schema.ts';
import { DEVICE_KINDS } from '../../words.ts';
import { deviceNames, hasIp, hostNames, plainIp } from '../names.ts';
import { seenThrough, sightOn } from '../network.ts';
import { isPast, recordedFarEnd } from '../paths.ts';
import { once } from '../remember.ts';
import type { Facts, Place } from './facts.ts';

export type Stranger =
  | { is: 'new' }
  /** Another network card in something that is recorded, such as a computer that is now on Wi-Fi. */
  | { is: 'card'; of: Device }
  /** Goes by a recorded device's name and has its address, but the hardware is different. */
  | { is: 'replacement'; of: Device }
  /** It is on the port where the record has a device whose address nobody wrote down. */
  | { is: 'unaddressed'; of: Device; at: Place };

/** Kinds that are easily taken for one another from the outside. */
const ALIKE: DeviceKind[][] = [
  ['modem', 'router', 'firewall', 'access-point', 'switch'], ['server', 'storage', 'recorder', 'computer', 'laptop', 'till'],
  ['controller', 'sensor', 'door', 'iot', 'speaker', 'tv', 'camera'], ['ups', 'pdu'],
];
/** Often have two network cards on at once. Televisions and speakers don't, though a houseful of them can share one name. */
const MANY_CARDS = new Set<DeviceKind>(['computer', 'laptop', 'server', 'storage', 'recorder', 'till', 'controller', 'switch', 'router', 'firewall', 'modem', 'access-point']);
const couldBe = (h: Host, d: Device): boolean =>
  h.kind === d.kind || h.kind === 'other' || d.kind === 'other' || h.confidence < 0.5 || ALIKE.some((set) => set.includes(h.kind) && set.includes(d.kind));

/** Whether something seen on a port must be right there, rather than further along past other gear that passes traffic on. */
export function isRightThere(f: Facts, w: Place): boolean {
  const far = recordedFarEnd(f.site, { deviceId: w.sw.deviceId, portId: w.portId });
  const d = far && f.l.device.get(far.deviceId);
  return w.sight.sure === 'certain' || !d || !DEVICE_KINDS[d.kind].forwards || hasLeft(f, d, w);
}

/** Whether recorded gear is no longer on this port: it has gone quiet, or the same switch now sees it on another one. */
function hasLeft(f: Facts, d: Device, { sw, port }: Place): boolean {
  const h = f.hostOf(d.id);
  if (!h?.online) return h !== null;
  const isOn = (p: SwitchPort): boolean => p.up && (p.macs.includes(h.mac) || sightOn(f.live, sw.view, p)?.host === h);
  // With two leads between them, seeing it on one says nothing about the other.
  const leads = [...sw.ports.keys()].filter((portId) => isPast(f.site, { deviceId: sw.deviceId, portId }, d.id));
  return leads.length === 1 && !isOn(port) && sw.view.ports.some(isOn);
}

/** The one port a switch proves something is plugged into. null when it could be one of several, or somewhere further along. */
export function provenPlace(f: Facts, h: Host): Place | null {
  if (h.kind === 'mobile') return null; // it has no socket, so there is an access point there that nobody knows about
  const near = f.placesOf(h).filter((w) => isRightThere(f, w));
  const certain = near.filter((w) => w.sight.sure === 'certain');
  const [only, ...more] = certain.length ? certain : near;
  return only && !more.length ? only : null;
}

const namesOfDevice = once(deviceNames);
const namesOfHost = once(hostNames);

/** By host key, for everything online that is neither recorded nor hidden. */
export function findStrangers(f: Omit<Facts, 'strangers'>): Map<string, Stranger> {
  const unknown = f.live.hosts.filter((h) => h.online && !f.isHidden(h) && !f.deviceOf(h));
  const theirs = new Set(unknown.flatMap((h) => [...namesOfHost(h)]));
  const byName = new Map<string, Device | null>(); // null when several share it
  const goesBy = (d: Device, names: Set<string>): void => { for (const name of names) if (theirs.has(name)) byName.set(name, byName.has(name) && byName.get(name) !== d ? null : d); };
  if (theirs.size) for (const d of f.site.devices) {
    const h = f.hostOf(d.id);
    goesBy(d, namesOfDevice(d));
    if (h) goesBy(d, namesOfHost(h));
  }
  return new Map(unknown.map((h) => [h.key, whoIs(f as Facts, h, byName)]));
}

function whoIs(f: Facts, h: Host, byName: Map<string, Device | null>): Stranger {
  const namesake = [...namesOfHost(h)].map((n) => byName.get(n)).find((d) => d);
  const known = namesake && f.hostOf(namesake.id);
  if (namesake && known && !known.online) {
    const tookOver = hasIp(h, plainIp(namesake.ip)) && tidyMac(h.mac) !== '' && !h.privateMac;
    return { is: tookOver ? 'replacement' : 'card', of: namesake };
  }
  if (namesake && known && MANY_CARDS.has(namesake.kind) && couldBe(h, namesake)) return { is: 'card', of: namesake };
  const at = provenPlace(f, h);
  const far = at && recordedFarEnd(f.site, { deviceId: at.sw.deviceId, portId: at.portId });
  const there = far && f.l.device.get(far.deviceId);
  if (!at || !there) return { is: 'new' };
  const its = f.hostOf(there.id);
  if (!its) return !there.mac && !there.ip && couldBe(h, there) ? { is: 'unaddressed', of: there, at } : { is: 'new' };
  const hasMoreCards = networkPorts(templateOf(f.site, there)).length > 1 && !DEVICE_KINDS[there.kind].forwards;
  return its.online && hasMoreCards && !seenThrough(f.live, at.sw.view, at.port).includes(its) ? { is: 'card', of: there } : { is: 'new' };
}
