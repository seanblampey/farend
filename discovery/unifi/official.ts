// The official half of a console's API. It lists devices, their ports and everything connected, but not which port each thing is on.
import type { Poe } from '../../shared/schema.ts';
import { eachLimit } from '../net/timing.ts';
import { isIP } from 'node:net';
import { asMac } from '../snmp/values.ts';
import { UnifiProblem } from './client.ts';
import { type Client, type Gear, type GearPort, MOST, onceEach, type SiteAnswer, socketOf, whatItIs } from './model.ts';
import { OfficialClient, OfficialDetails, OfficialDevice, OfficialSite, Page } from './shapes.ts';

/** Gives the JSON at a path, or throws a UnifiProblem. */
export type Get = (path: string) => Promise<unknown>;

const PER_PAGE = 200; // the most it allows

async function pages(get: Get, path: string, most: number): Promise<unknown[]> {
  const out: unknown[] = [];
  while (out.length < most) {
    const page = Page.safeParse(await get(`${path}?offset=${out.length}&limit=${PER_PAGE}`));
    if (!page.success) throw new UnifiProblem('broken');
    const { data, totalCount } = page.data;
    out.push(...data.slice(0, PER_PAGE));
    if (!data.length || (totalCount === null ? data.length < PER_PAGE : out.length >= totalCount)) break;
  }
  return out.slice(0, most);
}

export type Site = { /** What the official half calls it, or ''. */ id: string; /** What the older half calls it. */ ref: string; name: string };
export async function officialSites(get: Get): Promise<Site[]> {
  return (await pages(get, '/integration/v1/sites', MOST.sites)).flatMap((x) => { const s = OfficialSite.safeParse(x); return s.success ? [{ id: s.data.id, ref: s.data.internalReference || 'default', name: s.data.name }] : []; });
}

const POE: Record<string, Poe> = { '802.3af': 'af', '802.3at': 'at', '802.3bt': 'bt' };

/** `details` off is quicker: names and counts, no ports. */
export async function readOfficial(get: Get, siteId: string, details: boolean, atOnce: number, signal?: AbortSignal): Promise<SiteAnswer> {
  const site = `/integration/v1/sites/${siteId}`;
  const listed = (await pages(get, `${site}/devices`, MOST.gear)).flatMap((x) => { const d = OfficialDevice.safeParse(x); return d.success && d.data.macAddress ? [d.data] : []; });
  const devices = onceEach(listed, (d) => d.macAddress);
  const macOf = new Map(devices.map((d) => [d.id, d.macAddress]));
  const more = new Map<string, { ports: GearPort[]; uplink: string }>();
  if (details) {
    await eachLimit(devices.filter((d) => d.interfaces.includes('ports')), atOnce, signal, async (d) => {
      let got;
      try { got = OfficialDetails.safeParse(await get(`${site}/devices/${d.id}`)); } catch (e) {
        if (e instanceof UnifiProblem) return; // one device it can't describe is no reason to lose the rest
        throw e;
      }
      if (got.success) more.set(d.id, { ports: portsIn(got.data), uplink: macOf.get(got.data.uplink.deviceId) ?? '' });
    });
  }
  // A gateway's address here may be the one it has on the internet, so it is left out.
  const gear = devices.map((d): Gear => {
    const does = d.features.includes('gateway') ? 'gateway' : d.features.includes('accessPoint') ? 'access-point' : d.features.includes('switching') ? 'switch' : 'other';
    const { ports = [], uplink = '' } = more.get(d.id) ?? {};
    const up = ports.filter((p) => p.up);
    return {
      mac: d.macAddress, own: [d.macAddress], ip: does === 'gateway' ? '' : d.ipAddress, name: d.name, ...whatItIs(d.model, does), firmware: d.firmwareVersion, serial: '', online: d.state !== 'OFFLINE' && d.state !== 'PENDING_ADOPTION',
      ports, below: [],
      // It names the device upstream but not how it gets there. With no port lit it must be over the air.
      uplink: uplink ? { to: uplink, port: null, from: up.length === 1 ? up[0].idx : null, radio: ports.length > 0 && !up.length } : null,
    };
  });
  const clients = (await pages(get, `${site}/clients`, MOST.clients)).flatMap((x): Client[] => {
    const c = OfficialClient.safeParse(x);
    if (!c.success || !c.data.macAddress) return []; // VPN users have no hardware address
    const { name, macAddress: mac, ipAddress: ip, type, uplinkDeviceId } = c.data;
    const via = macOf.get(uplinkDeviceId);
    const wifi = type === 'WIRELESS';
    return [{ mac, ip, name: realName(name), maker: '', on: via ? { mac: via, port: null } : null, wifi, wasOnWifi: wifi, network: '', vlan: null }];
  });
  return { gear, clients: onceEach(clients, (c) => c.mac) };
}

/** Things nobody named are listed by their address, which is no name at all. */
export const realName = (name: string): string => (asMac(name) || isIP(name) ? '' : name);

function portsIn(d: ReturnType<typeof OfficialDetails.parse>): GearPort[] {
  const groups = new Map(d.features.switching.lags.flatMap(({ portIdxs }) => { const first = Math.min(...portIdxs); return portIdxs.map((idx) => [idx, first] as const); }));
  return onceEach(d.interfaces.ports, (p) => p.idx).flatMap((p): GearPort[] => {
    if (p.idx === null) return [];
    const up = p.state === 'UP';
    const { kind, top } = socketOf(p.connector);
    const powering = p.poe?.state === 'UP' || p.poe?.state === 'LIMITED';
    return [{
      idx: p.idx, number: p.idx, label: '', kind, up, enabled: true, speed: up ? p.speedMbps || null : null, maxSpeed: p.maxSpeedMbps || top,
      poe: p.poe ? POE[p.poe.standard] ?? 'af' : 'none', watts: p.poe && !powering ? 0 : null, errors: null, heard: [], lldp: null, group: groups.get(p.idx) ?? null,
    }];
  });
}
