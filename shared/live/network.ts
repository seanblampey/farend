// Quick ways into what the network said, and what the switches can see through each port.
import type { Host, SeenLink, SiteLive, SwitchPort, SwitchView } from '../schema.ts';
import { plainIp } from './names.ts';

type Network = {
  host: Map<string, Host>;
  byMac: Map<string, Host>;
  byIp: Map<string, Host>;
  /** By switch and port, the surest first. */
  links: Map<string, SeenLink[]>;
  /** Switches the scan has worked out the cables of. */
  workedOut: Set<string>;
};

const portKey = (switchKey: string, index: number): string => `${switchKey}/${index}`;
const SURE = { certain: 0, likely: 1, guess: 2 };

const networks = new WeakMap<SiteLive, Network>();
export function networkOf(live: SiteLive): Network {
  let net = networks.get(live);
  if (net) return net;
  net = { host: new Map(), byMac: new Map(), byIp: new Map(), links: new Map(), workedOut: new Set(live.links.map((k) => k.switchKey)) };
  for (const h of live.hosts) {
    net.host.set(h.key, h);
    if (h.mac) net.byMac.set(h.mac, h);
    for (const ip of h.ips.map(plainIp)) if (ip && !(net.byIp.get(ip)?.online && !h.online)) net.byIp.set(ip, h);
  }
  for (const k of live.links) {
    const key = portKey(k.switchKey, k.portIndex);
    const list = net.links.get(key);
    if (list) list.push(k); else net.links.set(key, [k]);
  }
  for (const list of net.links.values()) list.sort((a, b) => SURE[a.confidence] - SURE[b.confidence]);
  networks.set(live, net);
  return net;
}

export const linksOn = (live: SiteLive, view: SwitchView, port: SwitchPort): SeenLink[] => networkOf(live).links.get(portKey(view.hostKey, port.index)) ?? [];

/** Addresses that pairs of routers share, so that one can take over from the other. They are nobody's own. */
export const isSharedMac = (mac: string): boolean => /^(00:00:5e:00:0[12]|00:00:0c:07:ac|00:00:0c:9f:f|00:05:73:a0|00:07:b4)/.test(mac);

/** Who the gear on the far end said it was, if it is something we found ourselves. */
function neighbourOn(live: SiteLive, port: SwitchPort): Host | undefined {
  const net = networkOf(live);
  return port.neighbour ? net.byMac.get(port.neighbour.mac) ?? net.byIp.get(plainIp(port.neighbour.ip)) : undefined;
}

/** Everything the switch can see through a port, starting with what is most likely plugged straight into it. */
export function seenThrough(live: SiteLive, view: SwitchView, port: SwitchPort): Host[] {
  const net = networkOf(live);
  const learned = port.macs.flatMap((m) => net.byMac.get(m) ?? []).sort((a, b) => Number(b.online) - Number(a.online));
  const all = [...linksOn(live, view, port).map((k) => net.host.get(k.hostKey)), neighbourOn(live, port), ...learned];
  return [...new Set(all.filter((h): h is Host => h !== undefined && h.key !== view.hostKey))];
}

/** What a switch has proved is on the far end of a port. */
export type Sight = { host: Host; sure: 'certain' | 'likely'; /** The far end's own name for its port, or ''. */ farPort: string; because: string };

export function sightOn(live: SiteLive, view: SwitchView, port: SwitchPort): Sight | null {
  if (!port.up) return null;
  const net = networkOf(live);
  const links = linksOn(live, view, port).filter((k) => k.hostKey !== view.hostKey);
  for (const sure of ['certain', 'likely'] as const) {
    const proof = links.filter((k) => k.confidence === sure && net.host.has(k.hostKey));
    if (new Set(proof.map((k) => k.hostKey)).size > 1) return null; // two answers are no answer
    const [k] = proof;
    if (k) return { host: net.host.get(k.hostKey) as Host, sure, farPort: k.farPort, because: k.because };
  }
  // The scan has looked into this switch. Where it can only guess, or says nothing, there is a reason for that.
  if (net.workedOut.has(view.hostKey)) return null;
  const macs = port.macs.filter((m) => !isSharedMac(m));
  const only = macs.length === 1 ? net.byMac.get(macs[0]) : undefined;
  // Something on Wi-Fi comes in through an access point, which is what is really plugged in.
  if (!only || only.key === view.hostKey || only.wifiVia || (port.neighbour && neighbourOn(live, port) !== only)) return null;
  return { host: only, sure: 'likely', farPort: port.neighbour?.port ?? '', because: `The switch hears only this device on port ${port.number ?? port.name}` };
}
