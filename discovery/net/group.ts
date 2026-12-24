// Turns addresses that answered into devices. Sees through routers that answer for addresses nobody is using, and through
// Wi-Fi extenders that lend their own hardware address to everything connected through them.
import { ipToInt } from '../../shared/addresses.ts';
import { sharedBy } from './mac.ts';

/** How we know something is at an address. 'remembered' alone is weak: the computer knew it before we asked. */
export type Sign = 'remembered' | 'arp' | 'ping' | 'open' | 'refused' | 'spoke' | 'self';
export type Answer = {
  ip: string; mac: string; rtt: number | null; signs: Set<Sign>;
  /** The number its answer to a ping still carried. Each machine starts every answer with the same one, and each router on the way takes one off. */
  ttl?: number;
  /** What the machine as a whole calls itself, by the language it said so in. */
  names?: Map<string, Set<string>>;
  /** Offers to answer for others while they sleep, as Apple TVs do. */
  minder?: boolean;
};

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
  /** Hardware addresses that answered for several IP addresses. `sure` when those are different devices, otherwise nothing says. */
  shared: { mac: string; ips: string[]; sure: boolean }[];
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

/** Is there one machine at all of these addresses, which gave the same hardware address? Null when nothing says. */
function isOneMachine(group: Answer[]): boolean | null {
  let differ = new Set(group.flatMap((a) => a.ttl ?? [])).size > 1;
  // Only like with like: a NAS has one name in Apple's language and another, in capitals, in Windows'.
  for (const language of new Set(group.flatMap((a) => [...a.names?.keys() ?? []]))) {
    const said = group.flatMap((a) => a.names?.get(language) ?? []);
    const agree = [...said[0]].some((name) => said.every((names) => names.has(name)));
    if (agree && said.length === group.length) return true;
    differ ||= !agree;
  }
  return differ ? false : null;
}

const STARTS = [32, 64, 128, 255]; // what machines start their answers with

/** Whose the hardware address really is, when that is certain. */
function ownerOf(group: Answer[], gateways: string[]): Answer | undefined {
  const direct = group.filter((a) => STARTS.includes(a.ttl ?? 0));
  const routed = group.some((a) => STARTS.includes((a.ttl ?? 0) + 1));
  return group.find((a) => a.signs.has('self')) ?? (routed && direct.length === 1 ? direct[0] : undefined) ?? group.find((a) => gateways.includes(a.ip)) ?? group.find((a) => a.minder);
}

export function groupAnswers(answers: Iterable<Answer>, gateways: string[] = [], farAsked = 0): Grouped {
  const all = [...answers].sort(byIp);
  const byMac = Map.groupBy(all.filter((a) => a.mac), (a) => a.mac);
  const out: Grouped = { devices: [], standIns: [], shared: [], turnedAway: 0 };
  const add = (mac: string, group: Answer[]): void => {
    const first = [...group].sort((a, b) => Number(gateways.includes(b.ip)) - Number(gateways.includes(a.ip)));
    out.devices.push({
      mac, ips: first.slice(0, MOST_ADDRESSES).map((a) => a.ip), rtt: group.find((a) => a.rtt != null)?.rtt ?? null,
      self: group.some((a) => a.signs.has('self')), shared: sharedBy(mac),
      doubtful: group.length > 0 && !group.some(isHere),
    });
  };

  for (const [mac, group] of byMac) {
    // Routers that take turns to hold an address may well answer differently.
    const one = group.length === 1 || sharedBy(mac) !== '' || isOneMachine(group);
    const proven = group.filter(isProven);
    const quiet = group.length - proven.length;
    const owner = ownerOf(group, gateways);
    if (quiet > A_FEW) {
      const its = owner ?? [...proven].sort((a, b) => (a.rtt ?? Infinity) - (b.rtt ?? Infinity))[0]; // whatever is behind the router is further away than the router
      add(mac, its ? [its] : []); // it exists even when we can't tell which address is its own
      for (const a of proven) if (a !== its) add('', [a]);
      out.standIns.push({ ip: its?.ip ?? group[0].ip, count: quiet - (its && !proven.includes(its) ? 1 : 0), unused: true });
    } else if (one === false) {
      add(mac, owner ? [owner] : []); // on Wi-Fi the quickest is a different one each time
      for (const a of group) if (a !== owner) add('', [a]);
      out.shared.push({ mac, ips: group.map((a) => a.ip), sure: true });
    } else {
      add(mac, group);
      if (group.length > MOST_ADDRESSES) out.standIns.push({ ip: owner?.ip ?? group[0].ip, count: group.length, unused: false });
      else if (one === null && group.length > 2 && !group.some((a) => gateways.includes(a.ip) || a.signs.has('self'))) out.shared.push({ mac, ips: group.map((a) => a.ip), sure: false });
    }
  }

  const far = all.filter((a) => !a.mac);
  const onlyRefused = new Set(far.filter((a) => a.signs.has('refused') && a.signs.size === 1));
  const suspicious = onlyRefused.size > 2 * A_FEW && onlyRefused.size > farAsked / 2;
  if (suspicious) out.turnedAway = onlyRefused.size;
  for (const a of far) if (!suspicious || !onlyRefused.has(a)) add('', [a]);
  out.devices.sort((a, b) => (ipToInt(a.ips[0] ?? '') ?? 0) - (ipToInt(b.ips[0] ?? '') ?? 0));
  return out;
}
