// The older half of a console's API, which its own web pages use. It says which port everything is on, and how many watts each port gives.
import { inTurns } from '../net/timing.ts';
import { mayAsk } from '../snmp/allowed.ts';
import { UnifiProblem } from './client.ts';
import { type Client, type Gear, type GearPort, MOST, onceEach, type SiteAnswer, socketOf, type Uplink, whatItIs } from './model.ts';
import { type Get, realName, type Site } from './official.ts';
import { ClassicClient, ClassicDevice, ClassicSite, Envelope } from './shapes.ts';

async function rows(get: Get, path: string, most: number): Promise<unknown[]> {
  const reply = Envelope.safeParse(await get(path));
  if (!reply.success) throw new UnifiProblem('missing');
  if (reply.data.meta.rc === 'ok') return reply.data.data.slice(0, most);
  throw new UnifiProblem(/login|permission|site ?context/i.test(reply.data.meta.msg) ? 'refused' : 'broken');
}

export async function classicSites(get: Get): Promise<Site[]> {
  return (await rows(get, '/api/self/sites', MOST.sites)).flatMap((x) => { const s = ClassicSite.safeParse(x); return s.success ? [{ id: '', ref: s.data.name, name: s.data.desc }] : []; });
}

export async function readClassic(get: Get, ref: string): Promise<SiteAnswer> {
  const site = `/api/s/${encodeURIComponent(ref)}/stat`;
  const gear = await inTurns(await rows(get, `${site}/device`, MOST.gear), 25, (x) => { const d = ClassicDevice.safeParse(x); return d.success && d.data.mac ? [gearFrom(d.data)] : []; });
  const clients = await inTurns(await rows(get, `${site}/sta`, MOST.clients), 1000, (x): Client[] => {
    const c = ClassicClient.safeParse(x);
    if (!c.success || !c.data.mac) return [];
    const { mac, is_wired: wired, sw_mac, sw_port, ap_mac, network, vlan, oui: maker } = c.data;
    // Things on Wi-Fi also come with a switch and port: the ones their access point is on.
    const on = wired ? (sw_mac ? { mac: sw_mac, port: sw_port } : null) : ap_mac ? { mac: ap_mac, port: null } : null;
    const name = realName(c.data.name) || realName(c.data.hostname);
    return [{ mac, ip: c.data.ip || c.data.last_ip || c.data.fixed_ip, name, maker, on, wifi: !wired, wasOnWifi: !wired || !!c.data._last_seen_by_uap, network, vlan }];
  });
  return { gear: onceEach(gear, (g) => g.mac), clients: onceEach(clients, (c) => c.mac) };
}

const DOES: Record<string, 'gateway' | 'switch' | 'access-point'> = { udm: 'gateway', ugw: 'gateway', uxg: 'gateway', usw: 'switch', uap: 'access-point' };
const GONE = [0, 2]; // disconnected, or waiting for someone to adopt it. The rest are stages of being up.

function gearFrom(d: ClassicDevice): Gear {
  const does = DOES[d.type] ?? 'other';
  const online = !GONE.includes(d.state ?? 1);
  // A gateway's own 'ip' is the one it has on the internet.
  const ip = does === 'gateway' ? [d.lan_ip, d.connect_request_ip].find(mayAsk) ?? '' : d.ip || d.connect_request_ip;
  return {
    mac: d.mac, own: [...new Set([d.mac, ...d.ethernet_table.map((e) => e.mac), ...d.port_table.map((p) => p.mac)].filter(Boolean))],
    ip, name: d.name, ...whatItIs(d.model, does), firmware: d.version, serial: d.serial, online, ports: onceEach(d.port_table.map(portFrom), (p) => p.idx),
    uplink: uplinkOf(d, does, online), below: d.downlink_table.flatMap((x) => (x.port_idx && x.mac ? [{ port: x.port_idx, mac: x.mac }] : [])),
  };
}

function uplinkOf(d: ClassicDevice, does: string, online: boolean): Uplink | null {
  // What a device remembers can be out of date, so for one that is up it only fills gaps.
  const now = online ? d.uplink : d.last_uplink;
  const marked = d.port_table.filter((p) => p.is_uplink);
  const way = now.port_idx ?? (marked.length === 1 ? marked[0].port_idx : null);
  // Small devices also say what they hear. On any other port than the way out, that is something plugged into them.
  const [only, another] = d.lldp_table;
  const heard = only && !another && does !== 'gateway' && (way ?? only.local_port_idx) === only.local_port_idx ? only : null;
  const to = now.uplink_mac || heard?.chassis_id || '';
  const memory = to && d.last_uplink.uplink_mac === to ? d.last_uplink : null;
  const from = way ?? memory?.port_idx ?? heard?.local_port_idx ?? null;
  if (!to && !from) return null;
  const said = heard?.chassis_id === to ? Number(/port (\d+)$/i.exec(heard.port_id)?.[1]) || null : null;
  return { to, port: now.uplink_remote_port ?? memory?.uplink_remote_port ?? said, from, radio: now.type === 'wireless' };
}

const AT = 2; // which bit of poe_caps says PoE+

/** The oldest gateways don't number their ports, so those are only counted. */
function portFrom(p: ClassicDevice['port_table'][number], i: number): GearPort {
  const { kind, top } = socketOf(p.media, p.name);
  const speed = p.up ? p.speed || null : null;
  const powering = p.poe_good || p.poe_enable;
  const watts = powering ? p.poe_power || null : 0;
  const heard = new Map(p.lldp_table.map((l) => [l.lldp_chassis_id || l.lldp_system_name, l]));
  const [far] = heard.values();
  return {
    idx: p.port_idx ?? i + 1, number: p.port_idx, label: p.name, kind, up: p.up, enabled: p.enable, speed, maxSpeed: Math.max(top ?? 0, p.max_speed ?? 0, speed ?? 0) || null,
    poe: !p.port_poe ? 'none' : (watts ?? 0) > 34 ? 'bt' : (p.poe_caps ?? 0) & AT ? 'at' : 'af', watts: p.port_poe ? watts : null,
    errors: p.rx_errors === null && p.tx_errors === null ? null : (p.rx_errors ?? 0) + (p.tx_errors ?? 0),
    heard: p.mac_table.map((m) => m.mac).filter(Boolean),
    lldp: heard.size === 1 && (far.lldp_chassis_id || far.lldp_system_name) ? { mac: far.lldp_chassis_id, name: far.lldp_system_name, port: far.lldp_port_id } : null,
    group: p.aggregated_by,
  };
}
