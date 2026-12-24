// What the network can add to something that is already in the record. Nothing here ever writes over what somebody has put there.
import { tidyMac } from '../../make.ts';
import type { Device, DevicePatch, Host, Op } from '../../schema.ts';
import { capital, listOf } from '../../words.ts';
import { hasIp, hostnameOf, linkOf, mainIp, plainIp, plainName } from '../names.ts';
import type { Suggestion } from '../types.ts';

export const update = (d: Device, patch: DevicePatch): [Op] => [{ op: 'device.update', id: d.id, patch }];
export const base = { ops: [] as Op[], action: 'Update the record', tone: 'tidy' as const };
export const about = (d: Device): Suggestion['about'] => ({ type: 'device', id: d.id });

/** What a device and the host it is matched to tell between the two of them, whatever else there is. */
export type Pair = { h: Host; /** The hardware is not what was written down. */ isSwapped: boolean; /** Where it was is not among its addresses. */ hasMoved: boolean; serial: string; patch: DevicePatch; hasBlanks: boolean };
const pairs = new WeakMap<Device, Pair>();
/** Remembered until the device is matched to another host, or either of them says something else. That is hardly ever, and there can be thousands. */
export function pairOf(d: Device, h: Host): Pair {
  let p = pairs.get(d);
  if (p?.h === h) return p;
  const [was, now] = d.mac === h.mac ? ['', ''] : [tidyMac(d.mac), tidyMac(h.mac)];
  const patch = fillIn(d, h);
  p = {
    h, isSwapped: was !== '' && now !== '' && was !== now, hasMoved: d.ip !== '' && !h.ips.includes(d.ip) && !hasIp(h, plainIp(d.ip)),
    serial: d.serial ? '' : serialIn(h), patch, hasBlanks: hasBlanks(d, patch),
  };
  pairs.set(d, p);
  return p;
}

/** Blanks in the record that the network can fill. */
export function fillIn(d: Device, h: Host): DevicePatch {
  const patch: DevicePatch = {};
  const [ip, mac, hostname, link] = [h.online ? mainIp(h) : '', h.privateMac ? '' : tidyMac(h.mac), hostnameOf(h), linkOf(h)];
  if (!d.ip && ip) patch.ip = ip;
  if (!d.mac && mac) patch.mac = mac;
  if (!d.hostname && hostname) patch.hostname = hostname;
  if (!d.link && link) patch.link = link;
  return patch;
}
/** A missing link, or a network name that only repeats the device's own name, is not worth bothering anyone about by itself. */
const hasBlanks = (d: Device, patch: DevicePatch): boolean =>
  Boolean(patch.ip ?? patch.mac) || (patch.hostname !== undefined && plainName(patch.hostname) !== plainName(d.name));

/** Finds 'Serial number: ABC123' in what a device says about itself. Nothing, if it mentions more than one. */
export function serialIn(h: Host): string {
  const pattern = /\b(?:serial(?:\s*(?:number|no\.?))?|s\/n)\s*[:=#]?\s*((?=[A-Z-]*\d)[A-Z0-9][A-Z0-9-]{4,39})\b/gi;
  const found = new Set([h.system, ...h.services.map((s) => s.detail)].flatMap((text) => [...text.matchAll(pattern)].map((m) => m[1])));
  return found.size === 1 ? [...found][0] : '';
}

/** What is being filled in, a few words for each. `goesBy` is a name for something that had none. */
export const blankWords = (patch: DevicePatch, goesBy = ''): string[] => [
  patch.ip && `its address is ${patch.ip}`, patch.mac && `its hardware address (MAC) is ${patch.mac}`, goesBy && `it goes by ${goesBy}`,
  patch.hostname && plainName(patch.hostname) !== plainName(goesBy) && `it calls itself ${patch.hostname}`,
].filter((x): x is string => !!x);

/** 'Its model is TuneBox 2 and its serial number is SMP-1.' Nothing for nothing. */
export const sentence = (parts: string[]): string => (parts.length ? `${capital(listOf(parts, parts.length))}.` : '');
