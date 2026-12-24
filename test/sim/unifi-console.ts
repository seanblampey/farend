// A pretend UniFi console: HTTPS with a home-made certificate, both styles of API, and a made-up brewery behind it.
// It only ever listens on this computer.
//
//   const console = await startUnifi({ mode: 'official-only' });
//   ... ask console.address with console.key ...
//   await console.stop();
//
// By hand:  node test/sim/unifi-console.ts full --port 8443
// then add a UniFi login in Farend with the address and key it prints.
//
// Field names and odd habits are copied from real replies: Ubiquiti's own API description for Network 11.1.65
// (developer.ui.com) for the official half, and samples published by the aiounifi and unpoller projects for the older half.
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { exampleMac } from './snmp-switch.ts';

/* ------------------------------------------------------------------ the pretend network */

export type SimGearPort = {
  /** Mb/s now, or 0 when nothing is plugged in. */
  speed?: number; media?: 'GE' | 'SFP' | 'SFP+'; name?: string; watts?: number; poe?: 'af' | 'at' | 'bt';
  /** Everything heard on it. Newer consoles leave this out. */
  heard?: string[];
  lldp?: { mac: string; port: string; name: string };
  errors?: number;
};
export type SimGear = {
  mac: string; ip: string; name: string; code: string; type: 'udm' | 'usw' | 'uap'; version: string; online?: boolean;
  ports: SimGearPort[];
  /** What it is plugged into: that device's address and port, and its own port. No port means by radio. */
  uplink?: { mac: string; port?: number; from?: number };
};
export type SimClient = {
  mac: string; ip?: string; name?: string; hostname?: string; network?: string; vlan?: number;
  /** A switch and port, or an access point. */
  on: { mac: string; port?: number };
};
export type SimSite = { ref: string; name: string; gear: SimGear[]; clients: SimClient[] };

const idle = (n: number, p: SimGearPort = {}): SimGearPort[] => Array.from({ length: n }, () => ({ speed: 0, ...p }));
/** Ports by number, the rest empty. */
const withPorts = (n: number, usual: SimGearPort, used: Record<number, SimGearPort>): SimGearPort[] => idle(n, usual).map((p, i) => ({ ...p, ...used[i + 1] }));

/** A gateway, two switches, an access point and one more that joins it by radio, tills, a printer, a virtual machine host and some phones. */
export function brewery(): SimSite[] {
  const [gateway, core, bar, taproom, shed] = [0x01, 0x02, 0x10, 0x20, 0x23].map(exampleMac);
  return [{
    ref: 'default', name: 'Sample Brewing Co.',
    gear: [
      // A gateway gives its address on the internet, not the one people type.
      { mac: gateway, ip: '203.0.113.7', name: 'UCG Ultra', code: 'UDRULT', type: 'udm', version: '5.1.33.34087', ports: withPorts(5, { media: 'GE' }, { 1: { speed: 1000 }, 5: { speed: 1000 } }) },
      {
        mac: core, ip: '10.20.0.2', name: 'Core switch', code: 'USL24P', type: 'usw', version: '7.1.26.15869', uplink: { mac: gateway, port: 1, from: 24 },
        ports: [
          ...withPorts(24, { poe: 'at', watts: 0 }, {
            3: { speed: 1000, watts: 9.12 }, 5: { speed: 100, name: 'Office printer', errors: 12 }, 7: { speed: 1000, name: 'Brew server' }, 9: { speed: 1000 }, 12: { speed: 1000, name: 'To the bar' },
            15: { speed: 1000, lldp: { mac: exampleMac(0x40), port: 'gi24', name: 'Dock switch' } }, 24: { speed: 1000 },
          }), ...idle(2, { media: 'SFP' })],
      },
      {
        mac: bar, ip: '10.20.0.3', name: 'Bar switch', code: 'USL8LP', type: 'usw', version: '7.1.26.15869', uplink: { mac: core, port: 12, from: 8 },
        ports: withPorts(8, {}, { 1: { poe: 'at', watts: 0 }, 2: { poe: 'at', watts: 4.4, speed: 100 }, 3: { poe: 'at', watts: 0, speed: 1000 }, 4: { poe: 'at', watts: 0 }, 8: { speed: 1000 } }),
      },
      { mac: taproom, ip: '10.20.0.117', name: 'Taproom access point', code: 'U7PRO', type: 'uap', version: '8.0.19.16632', uplink: { mac: core, port: 3, from: 1 }, ports: [{ speed: 1000, name: 'Main' }] },
      { mac: shed, ip: '10.20.0.118', name: 'Shed access point', code: 'UAL6', type: 'uap', version: '6.6.77.15402', uplink: { mac: taproom }, ports: [{ speed: 0, name: 'Main' }] },
      { mac: exampleMac(0x24), ip: '10.20.0.119', name: 'Old access point', code: 'U7LR', type: 'uap', version: '6.6.77.15402', online: false, uplink: { mac: core, port: 20, from: 1 }, ports: [{ speed: 0, name: 'Main' }] },
    ],
    clients: [
      { mac: exampleMac(0x31), ip: '10.20.0.131', name: 'Till 1', hostname: 'POS-01', network: 'Tills', vlan: 20, on: { mac: bar, port: 2 } },
      { mac: exampleMac(0x32), ip: '10.20.0.132', name: 'Till 2', hostname: 'POS-02', network: 'Tills', vlan: 20, on: { mac: bar, port: 3 } },
      { mac: exampleMac(0x33), ip: '10.20.0.50', hostname: 'OFFICE-PRINTER', network: 'Default', on: { mac: core, port: 5 } },
      { mac: exampleMac(0x34), ip: '10.20.0.10', name: 'Brew server', network: 'Default', on: { mac: core, port: 7 } },
      { mac: exampleMac(0x35), ip: '10.20.0.61', hostname: 'DESK-1', network: 'Default', on: { mac: core, port: 9 } },
      { mac: exampleMac(0x36), ip: '10.20.0.62', hostname: 'DESK-2', network: 'Default', on: { mac: core, port: 9 } },
      { mac: exampleMac(0x37), ip: '10.20.0.171', name: 'Sam’s phone', network: 'Staff', vlan: 30, on: { mac: taproom } },
      { mac: exampleMac(0x38), ip: '10.20.0.172', hostname: 'galaxy-s24', network: 'Guests', vlan: 40, on: { mac: taproom } },
      { mac: exampleMac(0x39), ip: '10.20.0.173', hostname: 'shed-sensor', network: 'Default', on: { mac: shed } },
    ],
  }];
}

/* ------------------------------------------------------------------ how a console would put it */

const uuid = (seed: string): string => { const h = Buffer.from(seed.padEnd(16, '.')).toString('hex').slice(0, 32); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const gearId = (g: { mac: string }): string => uuid(`gear${g.mac.slice(-5)}`);
const CONNECTOR = { GE: 'RJ45', SFP: 'SFP', 'SFP+': 'SFPPLUS' } as const;
const TOP = { GE: 1000, SFP: 1000, 'SFP+': 10_000 } as const;

const officialBrief = (g: SimGear): object => ({
  id: gearId(g), macAddress: g.mac, ipAddress: g.ip, name: g.name, model: g.code, state: g.online === false ? 'OFFLINE' : 'ONLINE', supported: true, firmwareVersion: g.version, firmwareUpdatable: false,
  features: { udm: ['gateway', 'switching'], usw: ['switching'], uap: ['accessPoint'] }[g.type], interfaces: g.type === 'uap' ? ['ports', 'radios'] : ['ports'],
});
const officialDetails = (site: SimSite, g: SimGear): object => ({
  ...officialBrief(g), provisionedAt: '2026-11-30T03:12:09Z', configurationId: '7596498d2f367dc2', features: { udm: { switching: { lags: [] } }, usw: { switching: { lags: [] } }, uap: { accessPoint: {} } }[g.type],
  ...(g.uplink ? { uplink: { deviceId: gearId(site.gear.find((x) => x.mac === g.uplink!.mac) ?? g.uplink) } } : {}),
  interfaces: {
    ports: g.ports.map((p, i) => ({
      idx: i + 1, state: p.speed ? 'UP' : 'DOWN', connector: CONNECTOR[p.media ?? 'GE'], maxSpeedMbps: TOP[p.media ?? 'GE'], ...(p.speed ? { speedMbps: p.speed } : {}),
      ...(p.poe ? { poe: { standard: `802.3${p.poe}`, type: { af: 1, at: 2, bt: 3 }[p.poe], enabled: true, state: p.watts ? 'UP' : 'DOWN' } } : {}),
    })),
    ...(g.type === 'uap' ? { radios: [{ wlanStandard: '802.11be', frequencyGHz: 5, channelWidthMHz: 80, channel: 44, txPowerMode: 'AUTO' }] } : {}),
  },
});
const officialClient = (site: SimSite, c: SimClient): object => ({
  type: c.on.port ? 'WIRED' : 'WIRELESS', id: uuid(`client${c.mac.slice(-5)}`), name: c.name ?? c.hostname ?? c.mac, connectedAt: '2026-12-01T00:14:33Z', ...(c.ip ? { ipAddress: c.ip } : {}), access: { type: 'DEFAULT' },
  macAddress: c.mac, uplinkDeviceId: gearId(site.gear.find((g) => g.mac === c.on.mac)!),
});

const classicGear = (g: SimGear): object => {
  const online = g.online !== false;
  const wire = g.uplink?.port ? { uplink_mac: g.uplink.mac, uplink_remote_port: g.uplink.port, port_idx: g.uplink.from, type: 'wire' } : g.uplink && { uplink_mac: g.uplink.mac, type: 'wireless' };
  return {
    _id: gearId(g).replaceAll('-', '').slice(0, 24), mac: g.mac, ip: g.ip, name: g.name, model: g.code, type: g.type, version: g.version, serial: g.mac.replaceAll(':', '').toUpperCase(), state: online ? 1 : 0, adopted: true,
    ...(g.type === 'udm' ? { lan_ip: '10.20.0.1', connect_request_ip: '10.20.0.1', wan1: { type: 'ethernet', up: true, port_idx: 5, ifname: 'eth4' } } : { connect_request_ip: g.ip }),
    ethernet_table: [{ mac: g.mac, num_port: g.ports.length, name: 'eth0' }, ...(g.type === 'udm' ? [{ mac: exampleMac(0x03), num_port: 1, name: 'eth4' }] : [])],
    ...(wire ? { ...(online ? { uplink: { ...wire, up: true, speed: 1000, full_duplex: true, name: 'eth0' } } : {}), last_uplink: wire } : { uplink: { type: 'wire', up: true, port_idx: 5, name: 'eth4', ip: g.ip } }),
    ...(g.type === 'uap' && g.uplink?.port ? { lldp_table: [{ chassis_id: g.uplink.mac, is_wired: true, local_port_idx: 1, local_port_name: 'eth0', port_id: `Port ${g.uplink.port}` }] } : {}),
    port_table: g.ports.map((p, i) => ({
      port_idx: i + 1, name: p.name ?? (p.media === 'SFP' ? `SFP ${i - 23}` : `Port ${i + 1}`), media: p.media ?? 'GE', up: !!p.speed, enable: true, speed: p.speed ?? 0, full_duplex: !!p.speed, autoneg: true,
      is_uplink: g.uplink?.from === i + 1 || (g.type === 'udm' && i === 4), op_mode: 'switch', aggregated_by: false, port_poe: !!p.poe,
      ...(p.poe ? { poe_caps: 7, poe_mode: 'auto', poe_enable: !!p.watts, poe_good: !!p.watts, poe_class: p.watts ? 'Class 4' : 'Unknown', poe_power: (p.watts ?? 0).toFixed(2), poe_voltage: p.watts ? '53.10' : '0.00', poe_current: '0.00' } : {}),
      rx_errors: p.errors ?? 0, tx_errors: 0, rx_bytes: 227167212, tx_bytes: 507571083, ...(g.type === 'udm' ? { ifname: `eth${i}`, network_name: i === 4 ? 'wan' : 'lan' } : {}),
      ...(p.heard ? { mac_table: p.heard.map((mac) => ({ mac, age: 3, vlan: 1, static: false, uptime: 3971792 })) } : {}),
      lldp_table: p.lldp ? [{ lldp_chassis_id: p.lldp.mac.toUpperCase(), lldp_port_id: p.lldp.port, lldp_system_name: p.lldp.name }] : [],
    })),
  };
};
const classicClient = (site: SimSite, c: SimClient): object => {
  const ap = c.on.port ? undefined : site.gear.find((g) => g.mac === c.on.mac);
  return {
    mac: c.mac, ...(c.ip ? { ip: c.ip, last_ip: c.ip } : {}), hostname: c.hostname ?? '', ...(c.name ? { name: c.name } : {}), oui: 'Example Devices', is_wired: !!c.on.port, is_guest: false, network: c.network ?? 'Default', vlan: c.vlan ?? 0, last_seen: 1764550800,
    // Consoles also give a switch and port for things on Wi-Fi: the ones their access point is plugged into.
    ...(ap
      ? { ap_mac: ap.mac, essid: c.network ?? 'Default', sw_mac: ap.uplink?.mac, sw_port: ap.uplink?.port, sw_depth: -1, _last_seen_by_uap: 1764550800 }
      : { sw_mac: c.on.mac, sw_port: c.on.port, sw_depth: 0, wired_rate_mbps: 1000, _last_seen_by_usw: 1764550800 }),
  };
};

/* ------------------------------------------------------------------ answering */

export type UnifiOptions = {
  /**
   * 'official-only': the key is not accepted by the older half. 'classic-only': an older console without the official half.
   * 'crumbs': its lists end in millions of empty things, which are small to send and enormous to open.
   */
  mode?: 'full' | 'official-only' | 'classic-only' | 'slow' | 'busy' | 'garbled' | 'crumbs' | 'not-unifi';
  /** UniFi OS consoles keep the network software behind /proxy/network. Self-hosted software doesn't. */
  style?: 'unifi-os' | 'self-hosted';
  key?: string; port?: number; address?: string; sites?: SimSite[]; version?: string;
  /** Milliseconds before each answer in 'slow' mode. */
  delay?: number;
  /** Its own when left out. */
  papers?: Papers;
};
export type Papers = { key: string; cert: string };
export type UnifiSim = {
  /** What a person would type, such as '127.0.0.1:40123'. */
  address: string; key: string; port: number;
  /** Its certificate, for another one that has to pass for the same console. */
  papers: Papers;
  asked: { method: string; path: string; key: string }[];
  /** How many have connected to it, whether or not they asked anything. */
  met: () => number;
  stop: () => Promise<void>;
};

/** node:crypto can't sign certificates, so the openssl command makes one that lasts two days. */
export function homeMadeCertificate(days = 2, oldKey?: string): Papers {
  const room = oldKey ? mkdtempSync(join(tmpdir(), 'farend-key-')) : '';
  if (oldKey) writeFileSync(join(room, 'key.pem'), oldKey, { mode: 0o600 });
  const withKey = oldKey ? ['-key', join(room, 'key.pem')] : ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', '-'];
  const pem = execFileSync('openssl', ['req', '-x509', ...withKey, '-days', String(days), '-subj', '/CN=unifi.sample', '-out', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  if (room) rmSync(room, { recursive: true });
  const part = (name: string): string => new RegExp(`-----BEGIN [A-Z ]*${name}-----[\\s\\S]+?-----END [A-Z ]*${name}-----`).exec(pem)![0];
  return { key: oldKey ?? part('PRIVATE KEY'), cert: part('CERTIFICATE') };
}

export async function startUnifi(o: UnifiOptions = {}): Promise<UnifiSim> {
  const { mode = 'full', style = 'unifi-os', key = 'sample-unifi-key', address = '127.0.0.1', sites = brewery(), version = '11.1.65', delay = 5000, papers = homeMadeCertificate() } = o;
  if (!/^127\.\d+\.\d+\.\d+$/.test(address)) throw new Error('This pretend console only listens on this computer. Use 127.0.0.1 or another 127 address.');
  const asked: UnifiSim['asked'] = [];
  const base = style === 'unifi-os' ? '/proxy/network' : '';

  const answer = (req: IncomingMessage, res: ServerResponse): void => {
    const url = new URL(req.url ?? '/', 'https://console');
    const given = String(req.headers['x-api-key'] ?? '');
    asked.push({ method: req.method ?? '', path: url.pathname + url.search, key: given });
    const send = (status: number, body: unknown, headers: Record<string, string> = {}): void => { res.writeHead(status, { 'content-type': 'application/json;charset=UTF-8', ...headers }).end(asSent(JSON.stringify(body))); };
    const asSent = (text: string): string => (mode === 'garbled' ? text.slice(0, -20) : mode === 'crumbs' && text.endsWith(']}') ? `${text.slice(0, -2)}${',{}'.repeat(2_600_000)}]}` : text);
    const webPage = (): void => { res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>UniFi OS</title><div id="root"></div>'); };
    const page = (list: object[]): void => {
      const [offset, limit] = [Number(url.searchParams.get('offset') ?? 0), Number(url.searchParams.get('limit') ?? 25)];
      if (limit > 200) { send(400, { statusCode: 400, statusName: 'BAD_REQUEST', code: 'api.request.argument-type-mismatch', message: 'limit must be at most 200' }); return; }
      const data = list.slice(offset, offset + limit);
      send(200, { offset, limit, count: data.length, totalCount: list.length, data });
    };
    if (mode === 'not-unifi' || !url.pathname.startsWith(`${base}/`)) { webPage(); return; }
    const path = url.pathname.slice(base.length);
    const [official, classic] = [path.startsWith('/integration/'), path.startsWith('/api/')];
    if (!official && !classic) { webPage(); return; }
    if (mode === 'busy' && asked.length % 4 === 2) { send(429, { statusCode: 429, statusName: 'TOO_MANY_REQUESTS', message: 'Too many requests' }, { 'retry-after': '1' }); return; }
    if (given !== key) { send(401, style === 'unifi-os' ? { error: { code: 401, message: 'Unauthorized' } } : { statusCode: 401, statusName: 'UNAUTHORIZED', code: 'api.authentication.missing-credentials', message: 'Missing credentials' }); return; }
    if (classic) {
      const [, , where, ref, ...rest] = path.split('/');
      const failed = (status: number, msg: string): void => send(status, { meta: { rc: 'error', msg }, data: [] });
      if (mode === 'official-only') { failed(401, 'api.err.LoginRequired'); return; }
      if (path === '/api/self/sites') { send(200, { meta: { rc: 'ok' }, data: sites.map((s) => ({ _id: uuid(s.ref).slice(0, 24), name: s.ref, desc: s.name, role: 'admin' })) }); return; }
      const site = where === 's' ? sites.find((s) => s.ref === ref) : undefined;
      if (!site) { failed(401, 'api.err.NoSiteContext'); return; }
      if (rest.join('/') === 'stat/device') send(200, { meta: { rc: 'ok' }, data: site.gear.map(classicGear) });
      else if (rest.join('/') === 'stat/sta') send(200, { meta: { rc: 'ok' }, data: site.clients.map((c) => classicClient(site, c)) });
      else failed(404, 'api.err.NotFound');
      return;
    }
    if (mode === 'classic-only') { send(404, { statusCode: 404, statusName: 'NOT_FOUND', message: 'Not found' }); return; }
    const [, , , top, siteId, list, id] = path.split('/');
    if (top === 'info') { send(200, { applicationVersion: version }); return; }
    if (top === 'sites' && !siteId) { page(sites.map((s) => ({ id: uuid(s.ref), internalReference: s.ref, name: s.name }))); return; }
    const site = sites.find((s) => uuid(s.ref) === siteId);
    if (site && list === 'devices' && !id) page(site.gear.map(officialBrief));
    else if (site && list === 'devices' && site.gear.some((g) => gearId(g) === id)) send(200, officialDetails(site, site.gear.find((g) => gearId(g) === id)!));
    else if (site && list === 'clients') page([...site.clients.map((c) => officialClient(site, c)), { type: 'VPN', id: uuid('vpn'), name: 'Pat at home', ipAddress: '10.20.9.2', access: { type: 'DEFAULT' } }]);
    else send(404, { statusCode: 404, statusName: 'NOT_FOUND', code: 'api.err.not-found', message: 'Not found', requestPath: path });
  };

  const waiting = new Set<NodeJS.Timeout>();
  let met = 0;
  const server = createServer(papers, (req, res) => {
    if (mode !== 'slow') { answer(req, res); return; }
    const timer = setTimeout(() => { waiting.delete(timer); answer(req, res); }, delay);
    waiting.add(timer);
  });
  server.on('connection', () => { met++; });
  server.on('tlsClientError', () => { /* someone who won't accept home-made certificates */ });
  server.listen(o.port ?? 0, address);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return {
    address: `${address}:${port}`, key, port, papers, asked, met: () => met,
    stop: async () => { for (const t of waiting) clearTimeout(t); const closed = once(server, 'close'); server.close(); server.closeAllConnections(); await closed; },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const MODES = ['full', 'official-only', 'classic-only', 'slow', 'busy', 'garbled', 'crumbs', 'not-unifi'];
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { port: { type: 'string', default: '8443' }, address: { type: 'string', default: '127.0.0.1' }, key: { type: 'string', default: 'sample-unifi-key' }, style: { type: 'string', default: 'unifi-os' } } });
  const mode = positionals[0] ?? 'full';
  if (!MODES.includes(mode) || !['unifi-os', 'self-hosted'].includes(values.style)) throw new Error(`Choose one of: ${MODES.join(', ')}. The style is unifi-os or self-hosted.`);
  const sim = await startUnifi({ mode: mode as UnifiOptions['mode'], style: values.style as UnifiOptions['style'], port: Number(values.port), address: values.address, key: values.key });
  console.log(`The pretend UniFi console (${mode}, ${values.style}) is at ${sim.address} with the key ${sim.key}. Its certificate is home-made. Press Ctrl+C to stop.`);
}
