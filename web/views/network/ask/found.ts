// Gear on this site worth offering, so nobody has to walk off and look up an address.
import type { DeviceKind, Site, SiteLive } from '../../../../shared/schema.ts';

export type Spot = { ip: string; name: string };
type Gear = Spot & { maker: string; model: string; kind: DeviceKind; online: boolean };

const IPV4 = /^\d+(\.\d+){3}$/;
const PRIVATE = /^(10|192\.168|172\.(1[6-9]|2\d|3[01])|169\.254|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./;
const order = new Intl.Collator('en-AU', { numeric: true });

/** Everything with an address, from the network and from the record. What people call it in the record wins. */
function gear(site: Site, live: SiteLive): Gear[] {
  const byIp = new Map<string, Gear>();
  for (const h of live.hosts) {
    // A router has an address out on the internet as well, and Farend never talks to that one.
    const v4 = h.ips.filter((ip) => IPV4.test(ip));
    const ip = v4.find((x) => PRIVATE.test(x)) ?? v4[0];
    if (ip) byIp.set(ip, { ip, name: h.name || h.model || h.maker, maker: h.maker, model: h.model, kind: h.kind, online: h.online });
  }
  for (const d of site.devices) {
    if (!IPV4.test(d.ip)) continue;
    const seen = byIp.get(d.ip);
    const t = site.templates[d.templateId];
    byIp.set(d.ip, { ip: d.ip, name: d.name, maker: seen?.maker || t?.maker || '', model: seen?.model || t?.model || '', kind: d.kind, online: seen?.online ?? false });
  }
  return [...byIp.values()].sort((a, b) => Number(b.online) - Number(a.online) || order.compare(a.ip, b.ip));
}
const spot = ({ ip, name }: Gear): Spot => ({ ip, name });

const ASKABLE: DeviceKind[] = ['switch', 'router', 'firewall'];
/** What an SNMP login could be tried on: switches first, then routers and firewalls, which often have a switch inside. */
export function switchesOn(site: Site, live: SiteLive): Spot[] {
  const all = gear(site, live).filter((g) => ASKABLE.includes(g.kind));
  return [...all.filter((g) => g.kind === 'switch'), ...all.filter((g) => g.kind !== 'switch')].map(spot);
}

/** UniFi gear that runs the Network app itself. A UXG is a gateway without one, and a UNVR only looks after cameras. */
export function consolesOn(site: Site, live: SiteLive): Spot[] {
  return gear(site, live).filter((g) => /ubiquiti|unifi/i.test(g.maker) && !/\b(uxg|[ue]nvr)/i.test(g.model)
    && (g.kind === 'router' || g.kind === 'firewall' || /\buck|cloud ?key/i.test(g.model))).map(spot);
}
