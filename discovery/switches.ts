// Step 6 of a scan: asks switches, routers and UniFi consoles what is plugged into them.
import type { DeviceKind, Host, NameSource, NewCredential, SwitchPort, SwitchView } from '../shared/schema.ts';
import { isGroupMac, sharedBy } from './net/mac.ts';
import { checkStopped } from './net/timing.ts';
import { askSnmp, testSnmp } from './snmp/index.ts';
import { shortName } from './snmp/neighbours.ts';
import { askUnifi, testUnifi } from './unifi/index.ts';

/** Something a switch, router or console told us about a device. Merged into the hosts we found ourselves. */
export type HostHint = {
  mac: string;
  ip: string;
  name: string;
  source: NameSource;
  maker: string;
  model: string;
  system: string;
  kind: DeviceKind | null;
  /** Host key (hardware address with dashes, see hostKey in ./hosts.ts) of the access point it is on, or ''. */
  wifiVia: string;
  /** Plain words, e.g. 'The UniFi console says it is an access point'. */
  because: string;
  /** Seen just now, as opposed to remembered. */
  online: boolean;
};
/** One device that told us about itself, before what SNMP and UniFi said about it are put together. */
export type Told = { /** Null when it isn't somewhere cables are plugged in. */ view: SwitchView | null; /** Every hardware address it uses. */ own: string[]; /** The one it goes by here. */ mac: string };
export type SwitchAnswers = { switches: SwitchView[]; hints: HostHint[]; /** Plain-word problems, e.g. 'The UniFi console at 10.0.0.1 did not accept that key.' */ problems: string[] };

const MOST_SWITCHES = 1000; // the most a scan report holds

export async function askSwitches(input: {
  hosts: Host[];
  credentials: NewCredential[];
  speed: 'gentle' | 'normal';
  signal?: AbortSignal;
  onProgress?: (progress: number, note: string) => void;
}): Promise<SwitchAnswers> {
  const { onProgress, ...rest } = input;
  // Asking every device over SNMP takes far longer than asking one console.
  const share = input.credentials.some((c) => c.type === 'unifi') ? { snmp: 0.8, unifi: 0.2 } : { snmp: 1, unifi: 0 };
  const done = { snmp: 0, unifi: 0 };
  const step = (who: 'snmp' | 'unifi') => (progress: number, note: string): void => {
    done[who] = progress;
    onProgress?.(done.snmp * share.snmp + done.unifi * share.unifi, note);
  };
  // Waits for both even when one fails, so that nothing is still asking after this returns.
  const [snmp, unifi] = await Promise.allSettled([askSnmp({ ...rest, onProgress: step('snmp') }), askUnifi({ ...rest, onProgress: step('unifi') })]);
  checkStopped(input.signal);
  if (snmp.status === 'rejected') throw snmp.reason;
  if (unifi.status === 'rejected') throw unifi.reason;

  const found = new Set(input.hosts.map((h) => h.mac).filter(Boolean));
  const told = pairUp(unifi.value.found, snmp.value.found);
  const goesBy = usualAddresses(told, found);
  const all = [...unifi.value.hints, ...snmp.value.hints];
  const named = addressesByName(all, goesBy);
  return {
    switches: told.flatMap((t) => (t.view ? [withUsualAddresses(t.view, goesBy, named, goesBy.get(t.mac) ?? t.mac)] : [])).slice(0, MOST_SWITCHES),
    hints: all.flatMap((h): HostHint[] => {
      if (!h.mac && h.source === 'lldp') return [{ ...h, mac: named.get(shortName(h.name)) ?? '' }];
      const usual = goesBy.get(h.mac);
      if (!usual || usual === h.mac || found.has(h.mac)) return [h];
      return h.ip || h.name ? [{ ...h, mac: usual }] : []; // only another address of something we know well
    }),
    problems: [...new Set([...unifi.value.problems, ...snmp.value.problems])],
  };
}

/** Checks one saved login. `address` is required for SNMP and ignored for UniFi, which carries its own. */
export async function testCredential(credential: NewCredential, address: string): Promise<{ ok: boolean; message: string }> {
  return credential.type === 'unifi' ? testUnifi(credential) : testSnmp(credential, address);
}

/* ------------------------------------------------------------------ putting both kinds of answer together */

/** A UniFi switch can also answer over SNMP. Each knows things the other doesn't. */
function pairUp(unifi: Told[], snmp: Told[]): Told[] {
  const left = new Set(snmp);
  const byKey = new Map(snmp.flatMap((t) => (t.view ? [[t.view.hostKey, t] as const] : [])));
  const byMac = new Map(snmp.flatMap((t) => [t.mac, ...t.own].filter(isItsOwn).map((mac) => [mac, t] as const)));
  const once = new Map(unifi.map((t) => [t.mac, t])); // the same console may have been saved twice
  const joined = [...once.values()].map((u): Told => {
    const s = (u.view && byKey.get(u.view.hostKey)) ?? u.own.map((mac) => byMac.get(mac)).find((t) => t && left.has(t));
    if (!s || !left.delete(s)) return u;
    return { mac: u.mac, own: [...new Set([...u.own, ...s.own, s.mac])].filter(Boolean), view: u.view && s.view ? joinViews(u.view, s.view) : u.view ?? s.view };
  });
  return [...joined, ...left];
}

const says = (v: SwitchView): number => v.ports.filter((p) => p.macs.length || p.neighbour).length;

function joinViews(u: SwitchView, s: SwitchView): SwitchView {
  const byNumber = new Map(s.ports.filter((p) => p.number !== null).map((p) => [p.number, p]));
  const paired = u.ports.filter((p) => byNumber.has(p.number)).length;
  const best = says(s) > says(u) ? s : u;
  const about = { hostKey: u.hostKey, name: u.name || s.name, maker: u.maker || s.maker, model: u.model || s.model, serial: s.serial || u.serial, firmware: u.firmware || s.firmware };
  // Ports that don't line up can't be told apart, so keep whichever answer says more.
  if (paired < u.ports.length * 0.8) return { ...best, ...about };
  // A console leaves out whatever is further up the network. What the switch hears for itself is everything.
  const source = s.ports.some((p) => p.macs.length) ? 'snmp' : 'unifi';
  return { ...u, ...about, source, ports: u.ports.map((p) => { const other = byNumber.get(p.number); return other ? joinPorts(p, other) : p; }) };
}

const joinPorts = (u: SwitchPort, s: SwitchPort): SwitchPort => ({
  ...u, alias: u.alias || s.alias, speed: u.speed ?? s.speed, maxSpeed: u.maxSpeed ?? s.maxSpeed, poe: u.poe === 'none' ? s.poe : u.poe, watts: u.watts ?? s.watts, errors: u.errors ?? s.errors,
  vlan: s.vlan || u.vlan, macs: [...new Set([...u.macs, ...s.macs])].slice(0, 4096),
  // The console may have worked its answer out. The switch heard this from the device itself.
  neighbour: s.neighbour && u.neighbour && s.neighbour.mac !== u.neighbour.mac && s.neighbour.name !== u.neighbour.name ? s.neighbour : u.neighbour ?? s.neighbour,
});

/** Spare routers share an address, and 'everyone' addresses belong to nobody. */
const isItsOwn = (mac: string): boolean => mac !== '' && !isGroupMac(mac) && !sharedBy(mac);

/** Switches have a hardware address for every port. This says which one each device is known by, leaving out any that two devices claim. */
function usualAddresses(told: Told[], found: ReadonlySet<string>): Map<string, string> {
  const goesBy = new Map<string, string>();
  const claimedTwice = new Set<string>();
  for (const t of told) {
    const usual = found.has(t.mac) ? t.mac : t.own.find((mac) => found.has(mac)) ?? t.mac;
    for (const mac of new Set([usual, ...t.own])) {
      if (!isItsOwn(mac)) continue;
      if (goesBy.has(mac)) claimedTwice.add(mac); else goesBy.set(mac, usual);
    }
  }
  for (const mac of claimedTwice) goesBy.delete(mac);
  return goesBy;
}

/**
 * Cisco's announcements often leave out the hardware address, and give an IP address on a network the scan can't see. The
 * name still says who it is, when only one device that answered us has it.
 */
function addressesByName(hints: HostHint[], goesBy: Map<string, string>): Map<string, string> {
  const answered = hints.filter((h) => h.source !== 'lldp' && h.name && h.mac);
  const byName = Map.groupBy(answered, (h) => shortName(h.name));
  return new Map([...byName].flatMap(([name, list]) => { const macs = new Set(list.map((h) => goesBy.get(h.mac) ?? h.mac)); return macs.size === 1 ? [[name, [...macs][0]] as const] : []; }));
}

function withUsualAddresses(view: SwitchView, goesBy: Map<string, string>, named: Map<string, string>, itself: string): SwitchView {
  const usual = (mac: string): string => goesBy.get(mac) ?? mac;
  return {
    ...view, ports: view.ports.map((p) => ({
      ...p, macs: [...new Set(p.macs.map(usual))].filter((mac) => mac !== itself),
      neighbour: p.neighbour && { ...p.neighbour, mac: usual(p.neighbour.mac) || (named.get(shortName(p.neighbour.name)) ?? '') },
    })),
  };
}
