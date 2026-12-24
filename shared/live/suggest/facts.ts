// What every finder needs to know, looked up once.
import { endKey, lookup, type Lookup } from '../../lookup.ts';
import type { Device, Host, Site, SiteLive } from '../../schema.ts';
import { matchHosts } from '../match.ts';
import { followAll, whereSeen, type SeenAt, type Socket } from '../paths.ts';
import { hostTitle } from '../names.ts';
import { covering } from '../targets.ts';
import type { Suggestion } from '../types.ts';
import { betterNames, type BetterName } from './better-names.ts';
import { knownNow, type KnownNow } from './known-now.ts';
import { findStrangers, type Stranger } from './strangers.ts';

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
  /** Boxes the network can now say what they are, by device id. */
  known: Map<string, KnownNow>;
  /** Names for things that had none, by device id. */
  names: Map<string, BetterName>;
  /** Everywhere something is proved to be plugged in. Leaves out both ends of a cable to one of the `known` boxes: until it is drawn as what it is, that would go in the wrong socket. */
  placesOf: (h: Host) => Place[];
  /** Whether the last scan would have found an address if it was in use. */
  wasScanned: (ip: string) => boolean;
  /** Whether somebody has said no to this finding. */
  isTurnedDown: (id: string) => boolean;
  /** Who everything unrecorded really is, by host key. */
  strangers: Map<string, Stranger>;
  /** Sockets, by endKey(), and cables, by id, that findings so far would use. Keeping to them means that saying yes to everything at once works. */
  promised: Set<string>;
};

/** Keeps the sockets and cables these findings would use from being given to anything else, or from being drawn away. */
export function promise(f: Facts, found: Suggestion[]): void {
  for (const o of found.flatMap((s) => (f.isTurnedDown(s.id) ? [] : s.ops))) {
    if (o.op === 'cable.update') f.promised.add(o.id);
    for (const e of o.op === 'cable.add' ? [o.cable.a, o.cable.b] : o.op === 'cable.update' ? [o.patch.a, o.patch.b] : []) if (e?.type === 'port') f.promised.add(endKey(e.deviceId, e.portId, e.side));
  }
}

export function factsFor(site: Site, live: SiteLive): Facts {
  const l = lookup(site);
  const { host, device } = matchHosts(site, live);
  const hidden = new Set(live.hidden);
  followAll(site);
  const seen = whereSeen(site, live);
  const targets = live.lastScan?.vantage.targets ?? [];
  const covered = covering(targets);
  const no = new Set(live.dismissed);
  const known = knownNow(site, live);
  const hostOf = (id: string): Host | null => host.get(id) ?? null;
  const f: Omit<Facts, 'strangers'> = {
    site, live, l, promised: new Set(), hostOf, known, names: betterNames(site.devices, hostOf),
    deviceOf: (h) => l.device.get(device.get(h.key) ?? '') ?? null,
    isHidden: (h) => hidden.has(h.key) && !device.has(h.key),
    placesOf: (h) => (known.has(device.get(h.key) ?? '') ? [] : (seen.get(h.key) ?? []).filter((w): w is Place => w.portId !== null && !known.has(w.sw.deviceId))),
    wasScanned: (ip) => !targets.length || covered(ip),
    isTurnedDown: (id) => no.has(id),
  };
  return { ...f, strangers: findStrangers(f) };
}

export const socketOf = (w: Place): Socket => ({ deviceId: w.sw.deviceId, portId: w.portId });
/** What to call something on the network: the name in the record if it has one. */
export const nameOf = (f: Facts, h: Host): string => f.deviceOf(h)?.name ?? hostTitle(h);
