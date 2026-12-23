// What every finder needs to know, looked up once.
import { endKey, lookup, type Lookup } from '../../lookup.ts';
import type { Device, DeviceKind, Host, Op, Site, SiteLive } from '../../schema.ts';
import { matchHosts } from '../match.ts';
import { whereSeen, type SeenAt, type Socket } from '../paths.ts';
import { hostTitle } from '../names.ts';
import { covering } from '../targets.ts';
import { findStrangers, type Stranger } from './strangers.ts';

/** People carry these about, so where they are and whether they answer means nothing. */
export const COMES_AND_GOES = new Set<DeviceKind>(['mobile', 'laptop']);
/** The same for one device. What somebody wrote down counts for more than what a scan makes of it: plenty of tills look like tablets. */
export const comesAndGoes = (d: Device, h: Host): boolean => h.privateMac || COMES_AND_GOES.has(d.kind === 'other' ? h.kind : d.kind);

/** Somewhere a switch has proved something is plugged in, on a port we can point to. */
export type Place = SeenAt & { portId: string };

export type Facts = {
  site: Site;
  live: SiteLive;
  l: Lookup;
  /** The host a recorded device is matched to. */
  hostOf: (deviceId: string) => Host | null;
  /** The recorded device a host is matched to. */
  deviceOf: (h: Host) => Device | null;
  /** Left out of the found list. Writing something down undoes that, so it only counts for things that aren't in the record. */
  isHidden: (h: Host) => boolean;
  /** Everywhere something is proved to be plugged in. */
  placesOf: (h: Host) => Place[];
  /** Whether the last scan would have found an address if it was in use. */
  wasScanned: (ip: string) => boolean;
  /** Who everything unrecorded really is, by host key. */
  strangers: Map<string, Stranger>;
  /** Sockets, by endKey(), and cables, by id, that findings so far would use. Keeping to them means that saying yes to everything at once works. */
  promised: Set<string>;
};

/** Keeps the sockets and cables these changes would use from being given to anything else, or from being drawn away. */
export function promise(f: Facts, ops: Op[]): void {
  for (const o of ops) {
    if (o.op === 'cable.update') f.promised.add(o.id);
    for (const e of o.op === 'cable.add' ? [o.cable.a, o.cable.b] : o.op === 'cable.update' ? [o.patch.a, o.patch.b] : []) if (e?.type === 'port') f.promised.add(endKey(e.deviceId, e.portId, e.side));
  }
}

export function factsFor(site: Site, live: SiteLive): Facts {
  const l = lookup(site);
  const { host, device } = matchHosts(site, live);
  const hidden = new Set(live.hidden);
  const seen = whereSeen(site, live);
  const targets = live.lastScan?.vantage.targets ?? [];
  const covered = covering(targets);
  const f: Omit<Facts, 'strangers'> = {
    site, live, l, promised: new Set(),
    hostOf: (id) => host.get(id) ?? null,
    deviceOf: (h) => l.device.get(device.get(h.key) ?? '') ?? null,
    isHidden: (h) => hidden.has(h.key) && !device.has(h.key),
    placesOf: (h) => (seen.get(h.key) ?? []).filter((w): w is Place => w.portId !== null),
    wasScanned: (ip) => !targets.length || covered(ip),
  };
  return { ...f, strangers: findStrangers(f) };
}

export const socketOf = (w: Place): Socket => ({ deviceId: w.sw.deviceId, portId: w.portId });
/** What to call something on the network: the name in the record if it has one. */
export const nameOf = (f: Facts, h: Host): string => f.deviceOf(h)?.name ?? hostTitle(h);
