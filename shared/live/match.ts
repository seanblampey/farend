// Works out which recorded device is which host on the network.
import { tidyMac } from '../make.ts';
import type { Device, DeviceKind, Host, Site, SiteLive } from '../schema.ts';
import { deviceNames, hasIp, hostNames, plainIp, plainName, shareName } from './names.ts';
import { remember } from './remember.ts';
import type { DeviceLive, HostMatch } from './types.ts';

/** Nothing on a network answers for these, so a shared name could only be a coincidence. */
export const SILENT = new Set<DeviceKind>(['patch-panel', 'cable-manager', 'shelf', 'blank']);
/** Things a scan could reasonably mistake for a phone. */
const PHONE_LIKE = new Set<DeviceKind>(['mobile', 'laptop', 'computer', 'other']);

/** The recorded address has been taken over by something else. */
function isSomeoneElse(d: Device, h: Host): boolean {
  if (h.privateMac) return h.kind === 'mobile' && !PHONE_LIKE.has(d.kind); // it may have changed its own address, unless it is plainly a phone where a fixed device should be
  const [recorded, seen] = [tidyMac(d.mac), tidyMac(h.mac)];
  return recorded !== '' && seen !== '' && recorded !== seen;
}

/** Breaks ties when several devices and hosts share an address. */
const closeness = (d: Device, h: Host): number =>
  (h.online ? 8 : 0) + (hasIp(h, plainIp(d.ip)) ? 4 : 0) + (shareName(deviceNames(d), hostNames(h)) ? 2 : 0) + (h.kind === d.kind ? 1 : 0);

function groupBy<T>(items: T[], keysOf: (item: T) => Iterable<string>): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) for (const key of new Set(keysOf(item))) {
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(item); else groups.set(key, [item]);
  }
  return groups;
}

/** Pairs recorded devices with hosts on the network: by hardware address, then IP address, then name. Never pairs one host with two devices. */
export const matchHosts = remember((site: Site, live: SiteLive): HostMatch => {
  const m: HostMatch = { host: new Map(), device: new Map() };
  const pair = (d: Device, h: Host): void => { m.host.set(d.id, h); m.device.set(h.key, d.id); };

  const pairThoseSharing = (devices: Map<string, Device[]>, hosts: Map<string, Host[]>, allowed: (d: Device, h: Host) => boolean): void => {
    for (const [key, ds] of devices) {
      const options = ds.flatMap((d) => (hosts.get(key) ?? []).filter((h) => allowed(d, h)).map((h) => ({ d, h })));
      const best = options.length < 2 ? options : options.map((o) => ({ ...o, close: closeness(o.d, o.h) })).sort((a, b) => b.close - a.close || Date.parse(b.h.lastSeen) - Date.parse(a.h.lastSeen));
      for (const { d, h } of best) if (!m.host.has(d.id) && !m.device.has(h.key)) pair(d, h);
    }
  };
  pairThoseSharing(groupBy(site.devices, (d) => [tidyMac(d.mac)]), groupBy(live.hosts, (h) => [tidyMac(h.mac)]), () => true);
  pairThoseSharing(groupBy(site.devices, (d) => [plainIp(d.ip)]), groupBy(live.hosts, (h) => h.ips.map(plainIp)), (d, h) => !isSomeoneElse(d, h));

  // Names prove the least, so there has to be exactly one of each still looking for a partner.
  const pairByName = (hosts: Map<string, Host[]>, namesOf: (d: Device) => Iterable<string>): void => {
    for (const [name, [d, ...others]] of groupBy(site.devices.filter((x) => !SILENT.has(x.kind)), namesOf)) {
      if (others.length || m.host.has(d.id)) continue;
      const left = (hosts.get(name) ?? []).filter((h) => !m.device.has(h.key));
      const online = left.filter((h) => h.online);
      const [only, ...more] = online.length ? online : left;
      if (only && !more.length) pair(d, only);
    }
  };
  pairByName(groupBy(live.hosts, hostNames), deviceNames);
  // A page shared by code leaves every address out and gives each host its name from the record, so there any name will do.
  pairByName(groupBy(live.hosts.filter((h) => !h.mac && !h.ips.length), (h) => [plainName(h.name)]), (d) => [plainName(d.name)]);
  return m;
});

/** Whether they were paired by an address, or only because they go by the same name. */
export const matchIsCertain = (d: Device, h: Host): boolean => (tidyMac(d.mac) !== '' && tidyMac(d.mac) === tidyMac(h.mac)) || hasIp(h, plainIp(d.ip));

/** Whether a recorded device is answering, and as what. */
export function deviceLive(site: Site, live: SiteLive, deviceId: string): DeviceLive {
  const host = matchHosts(site, live).host.get(deviceId) ?? null;
  return { state: !host ? 'unknown' : host.online ? 'up' : 'quiet', host };
}
