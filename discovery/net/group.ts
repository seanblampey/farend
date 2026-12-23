// Turns addresses that answered into devices, and sees through routers that answer for addresses nobody is using.
import { ipToInt } from './addresses.ts';
import { sharedBy } from './mac.ts';

/** How we know something is at an address. 'remembered' alone is weak: the computer knew it before we asked. */
export type Sign = 'remembered' | 'arp' | 'ping' | 'open' | 'refused' | 'spoke' | 'self';
export type Answer = { ip: string; mac: string; rtt: number | null; signs: Set<Sign> };

export type Found = {
  mac: string;
  ips: string[];
  rtt: number | null;
  self: boolean;
  /** 'VRRP' or 'HSRP' when two routers take turns to hold this address, else ''. */
  shared: string;
  /** Only remembered from before the scan, so it may have gone. */
  doubtful: boolean;
};
export type Grouped = {
  devices: Found[];
  /** Devices that answered for a crowd of addresses. `unused` when most of those addresses showed no other sign of life. */
  standIns: { ip: string; count: number; unused: boolean }[];
  /** Far addresses left out because a firewall turned us away on behalf of all of them. */
  turnedAway: number;
};

/** More addresses than this on one hardware address deserves a second look. */
export const A_FEW = 8;
const MOST_ADDRESSES = 64; // as many as a host in a report can carry

/** Proof that something is really there, rather than a router speaking for it. */
export const isProven = (a: Answer): boolean => (['ping', 'open', 'refused', 'spoke', 'self'] as Sign[]).some((s) => a.signs.has(s));

/** Something happened at this address since the scan began. */
export const isHere = (a: Answer): boolean => [...a.signs].some((s) => s !== 'remembered');

const byIp = (a: Answer, b: Answer): number => (ipToInt(a.ip) ?? 0) - (ipToInt(b.ip) ?? 0);

export function groupAnswers(answers: Iterable<Answer>, gateways: string[] = [], farAsked = 0): Grouped {
  const all = [...answers].sort(byIp);
  const byMac = Map.groupBy(all.filter((a) => a.mac), (a) => a.mac);
  const out: Grouped = { devices: [], standIns: [], turnedAway: 0 };
  const add = (mac: string, group: Answer[]): void => {
    const first = [...group].sort((a, b) => Number(gateways.includes(b.ip)) - Number(gateways.includes(a.ip)));
    out.devices.push({
      mac, ips: first.slice(0, MOST_ADDRESSES).map((a) => a.ip), rtt: group.find((a) => a.rtt != null)?.rtt ?? null,
      self: group.some((a) => a.signs.has('self')), shared: sharedBy(mac),
      doubtful: group.length > 0 && !group.some(isHere),
    });
  };

  for (const [mac, group] of byMac) {
    const proven = group.filter(isProven);
    const quiet = group.length - proven.length;
    const owner = proven.find((a) => gateways.includes(a.ip)) ?? group.find((a) => gateways.includes(a.ip))
      ?? [...proven].sort((a, b) => (a.rtt ?? Infinity) - (b.rtt ?? Infinity))[0]; // whatever is behind the router is further away than the router
    if (quiet > A_FEW) {
      add(mac, owner ? [owner] : []); // it exists even when we can't tell which address is its own
      for (const a of proven) if (a !== owner) add('', [a]);
      out.standIns.push({ ip: owner?.ip ?? group[0].ip, count: quiet - (owner && !proven.includes(owner) ? 1 : 0), unused: true });
    } else {
      add(mac, group);
      if (group.length > MOST_ADDRESSES) out.standIns.push({ ip: owner?.ip ?? group[0].ip, count: group.length, unused: false });
    }
  }

  const far = all.filter((a) => !a.mac);
  const onlyRefused = far.filter((a) => a.signs.has('refused') && a.signs.size === 1);
  const suspicious = onlyRefused.length > 2 * A_FEW && onlyRefused.length > farAsked / 2;
  if (suspicious) out.turnedAway = onlyRefused.length;
  for (const a of far) if (!suspicious || !onlyRefused.includes(a)) add('', [a]);
  out.devices.sort((a, b) => (ipToInt(a.ips[0] ?? '') ?? 0) - (ipToInt(b.ips[0] ?? '') ?? 0));
  return out;
}
