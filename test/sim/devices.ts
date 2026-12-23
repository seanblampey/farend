// A pretend network living on this computer's own loopback addresses, so the scanner can be tried end to end without a
// single packet reaching a real one. Each device binds free high ports; the pretend System says which stands for which.
import { type RemoteInfo, type Socket as Udp, createSocket } from 'node:dgram';
import { createServer as createWeb } from 'node:http';
import { createServer as createSecureWeb } from 'node:https';
import { type AddressInfo, type Server, type Socket, createServer } from 'node:net';
import { type Answer, decode, encode } from 'dns-packet';
import type { System } from '../../discovery/net/system.ts';
import { selfSigned } from '../../discovery/net/testing/certificate.ts';
import {
  type Announcement, type Description, type Fact, address, announced, mdnsReply, mikrotikReply, netbiosReply, pointer,
  ubiquitiAddress, ubiquitiReply, upnpDescription, upnpReply, wsdDescription, wsdReply,
} from '../../discovery/net/testing/packets.ts';

export type Web = { title?: string; server?: string; secure?: boolean; status?: number; headers?: Record<string, string>; body?: string; certificate?: string };
export type Device = {
  ip: string;
  mac: string;
  /** Who the registry would say made it. */
  maker?: string;
  /** Ignores ping, as Windows computers do. */
  quiet?: boolean;
  /** Missed by the sweep, but answers questions to everyone, as phones do. */
  asleep?: boolean;
  /** Has a firewall that lets nothing in. Only its hardware address gives it away. */
  deaf?: boolean;
  /** Web pages by port. */
  web?: Record<number, Web>;
  /** Ports that speak first, and what they say. */
  says?: Record<number, string>;
  /** Ports that open and wait. */
  open?: number[];
  /** What the router's name server calls it. */
  dns?: string;
  /** Its own name on mDNS, without '.local'. */
  host?: string;
  mdns?: Omit<Announcement, 'host' | 'ip'>[];
  /** Leaves the details out of its first mDNS answer, so it has to be asked again. */
  brief?: boolean;
  netbios?: string;
  upnp?: Description & { port: number; server?: string };
  wsd?: { types: string; scopes?: string; computer?: string };
  ubiquiti?: Fact[];
  mikrotik?: Fact[];
};

export const mac = (n: number): string => `00:00:5e:00:53:${n.toString(16).padStart(2, '0')}`;
const at = (n: number): { ip: string; mac: string } => ({ ip: `127.0.1.${n}`, mac: mac(n) });

/** Saltbush Brewing, the sample site, squeezed into fourteen addresses. */
export const BREWERY: Device[] = [
  { ...at(1), maker: 'Ubiquiti', dns: 'sbc-gw.brewery.example', web: { 80: { status: 302, headers: { location: 'https://127.0.1.1/' } }, 443: { secure: true, title: 'UniFi OS', certificate: 'unifi.local' } },
    says: { 22: 'SSH-2.0-dropbear\r\n' }, ubiquiti: [[11, 'sbc-gw'], [21, 'UDM-Pro'], [22, '4.1.13']] },
  { ...at(2), maker: 'Ubiquiti', dns: 'sbc-core.brewery.example', ubiquiti: [[11, 'sbc-core'], [12, 'USPM24P'], [21, 'USW-Pro-Max-24-PoE'], [22, '7.1.66']], says: { 22: 'SSH-2.0-dropbear_2022.83\r\n' } },
  { ...at(3), maker: 'Ubiquiti', ubiquiti: [[11, 'Taproom access point'], [12, 'U7PRO'], [21, 'U7-Pro'], [22, '8.0.62']] },
  { ...at(4), maker: 'Synology', dns: 'sbc-nas.brewery.example', host: 'sbc-nas', netbios: 'SBC-NAS', open: [445, 548], says: { 22: 'SSH-2.0-OpenSSH_8.2\r\n' },
    web: { 5000: { title: 'sbc-nas - Synology DiskStation', server: 'nginx' } },
    mdns: [{ type: '_smb._tcp', label: 'sbc-nas', port: 445 }, { type: '_http._tcp', label: 'sbc-nas', port: 5000, text: ['vendor=Synology', 'model=DS920+', 'version_major=7', 'version_minor=2'] }, { type: '_device-info._tcp', label: 'sbc-nas', port: 0, text: ['model=Xserve'] }] },
  { ...at(5), maker: 'Brother', quiet: true, dns: 'BRW00005E005305.brewery.example', host: 'BRW00005E005305', open: [631, 515, 9100], web: { 80: { title: 'Brother HL-L2350DW series', server: 'debut/1.30' } },
    mdns: [{ type: '_ipp._tcp', label: 'Office printer', port: 631, text: ['ty=Brother HL-L2350DW series', 'usb_MFG=Brother'] }, { type: '_pdl-datastream._tcp', label: 'Office printer', port: 9100, text: ['ty=Brother HL-L2350DW series'] }] },
  { ...at(6), maker: 'Dell', quiet: true, netbios: 'ACCOUNTS-PC', open: [445, 3389], wsd: { types: 'wsdp:Device pub:Computer', computer: 'ACCOUNTS-PC' } },
  { ...at(7), maker: 'Dahua', open: [554], web: { 80: { title: 'WEB SERVICE' } },
    wsd: { types: 'dn:NetworkVideoTransmitter tds:Device', scopes: 'onvif://www.onvif.org/name/Taproom%20camera onvif://www.onvif.org/hardware/IPC-HFW4431R-Z onvif://www.onvif.org/type/video_encoder' } },
  { ...at(8), maker: 'Hikvision', open: [554, 8000], web: { 80: { title: 'index', server: 'App-webs/' } }, dns: 'recorder.brewery.example',
    wsd: { types: 'dn:NetworkVideoTransmitter', scopes: 'onvif://www.onvif.org/name/Embedded%20Net%20DVR onvif://www.onvif.org/hardware/DS-7608NI-I2' } },
  { ...at(9), maker: 'Samsung', host: 'Samsung', brief: true, open: [8009],
    mdns: [{ type: '_airplay._tcp', label: 'Menu screen', port: 7000, text: ['manufacturer=Samsung', 'model=QN55Q80TAFXZA'] }],
    upnp: { port: 9197, friendlyName: 'Menu screen', manufacturer: 'Samsung Electronics', modelName: 'QN55Q80TAFXZA', deviceType: 'MediaRenderer' } },
  { ...at(10), maker: 'Sonos', web: { 1400: {} }, mdns: [{ type: '_sonos._tcp', label: 'RINCON_00005E00530A01400@Music player', port: 1443 }],
    upnp: { port: 1400, friendlyName: '127.0.1.10 - Sonos One', roomName: 'Music player', manufacturer: 'Sonos, Inc.', modelName: 'Sonos One', modelNumber: 'S18', deviceType: 'ZonePlayer', server: 'Linux UPnP/1.0 Sonos/83.1' } },
  { ip: '127.0.1.11', mac: 'da:00:5e:00:53:0b', asleep: true, host: 'Taproom-iPad', mdns: [{ type: '_companion-link._tcp', label: 'Taproom iPad', port: 49152 }] },
  { ...at(12), maker: 'Espressif', host: 'cold-store', mdns: [{ type: '_esphomelib._tcp', label: 'cold-store', port: 6053, text: ['friendly_name=Cold store thermometer', 'version=2026.6.1', 'platform=ESP32'] }] },
  { ...at(13), maker: 'Yealink', web: { 443: { secure: true, title: 'Yealink T46U Phone', certificate: '00005e00530d' } }, open: [5060] },
];

/** Something that should never have happened. */
export type Trespass = string;
const NEVER = [102, 502, 1911, 4840, 9101, 9102, 9103, 9104, 9105, 9106, 9107, 9600, 20_000, 44_818, 47_808];

export type Sim = {
  system: System;
  targets: string[];
  /** Broken rules: bytes sent to a printer's raw port, or an industrial port touched. */
  trespasses: Trespass[];
  /** Real datagrams each device received to its dead port. */
  nudged: Map<string, number>;
  /** TCP connections still open. */
  connections(): number;
  /** Every web request, as 'GET 127.0.1.4:5000/'. */
  requests: string[];
  stop(): Promise<void>;
};

const CIDR = '127.0.1.0/28';
const ME = 14;
const MDNS_GROUP = '127.0.2.251';
const SSDP_GROUP = '127.0.2.250';
const EVERYONE = '127.0.1.15';

type Handler = (data: Buffer) => Buffer[];

const page = (w: Web): string => w.body ?? `<!DOCTYPE html><html><head><title>${w.title ?? ''}</title></head><body>${'x'.repeat(200)}</body></html>`;

function mdnsHandler(d: Device): Handler {
  const host = `${d.host ?? d.ip.replaceAll('.', '-')}.local`;
  const reverse = `${d.ip.split('.').reverse().join('.')}.in-addr.arpa`;
  const all = (d.mdns ?? []).map((a) => announced({ ...a, host, ip: d.ip }));
  return (data) => {
    const answers: Answer[] = [];
    for (const q of decode(data).questions ?? []) {
      if (q.name === '_services._dns-sd._udp.local') for (const a of d.mdns ?? []) answers.push(pointer(q.name, `${a.type}.local`));
      else if (q.name === reverse && d.host) answers.push(pointer(reverse, host));
      else if (q.name === host) answers.push(address(host, d.ip));
      else for (const records of all) {
        if (q.name === records[0].name) answers.push(...(d.brief ? records.slice(0, 1) : records));
        else answers.push(...records.slice(1, 3).filter((r) => r.name === q.name && r.type === q.type));
      }
    }
    return answers.length ? [mdnsReply(...answers)] : [];
  };
}

function handlers(d: Device): [port: number, Handler][] {
  const out: [number, Handler][] = [];
  if (d.mdns || d.host) out.push([5353, mdnsHandler(d)]);
  if (d.netbios) out.push([137, (q) => (q.length === 50 ? [netbiosReply([[d.netbios!, 0], ['BREWERY', 0, true], [d.netbios!, 0x20]], d.mac)] : [])]);
  if (d.upnp) out.push([1900, (q) => (String(q).startsWith('M-SEARCH') ? [upnpReply(`http://${d.ip}:${d.upnp!.port}/description.xml`, d.upnp!.server)] : [])]);
  if (d.wsd) out.push([3702, (q) => (String(q).includes('Probe') ? [wsdReply(d.wsd!.types, d.wsd!.computer ? `http://${d.ip}:5357/device/` : '', d.wsd!.scopes)] : [])]);
  if (d.ubiquiti) out.push([10_001, (q) => (q[0] === 1 || q[0] === 2 ? [ubiquitiReply(2, [[2, ubiquitiAddress(d.mac, d.ip)], ...d.ubiquiti!])] : [])]);
  if (d.mikrotik) out.push([5678, (q) => (q.equals(Buffer.alloc(4)) ? [mikrotikReply(d.mac, d.mikrotik!)] : [])]);
  return out;
}

export async function startSim(devices: Device[] = BREWERY, change: Partial<System> = {}): Promise<Sim> {
  const ports = new Map<string, number>();
  const known = new Set<string>(); // in this computer's table of neighbours
  const trespasses: Trespass[] = [];
  const nudged = new Map<string, number>();
  const requests: string[] = [];
  const sockets = new Set<Socket>();
  const servers: Server[] = [];
  const udps: Udp[] = [];

  const listen = async (server: Server, ip: string, port: number): Promise<void> => {
    server.on('connection', (s: Socket) => { sockets.add(s); s.on('close', () => sockets.delete(s)); s.on('error', () => {}); });
    await new Promise<void>((ok) => { server.listen(0, ip, ok); });
    servers.push(server);
    ports.set(`${ip} tcp ${port}`, (server.address() as AddressInfo).port);
  };
  const hear = async (ip: string, port: number, onMail: (data: Buffer, from: RemoteInfo, socket: Udp) => void): Promise<Udp> => {
    const s = createSocket('udp4');
    s.on('message', (data, from) => onMail(data, from, s));
    s.on('error', () => {});
    await new Promise<void>((ok) => { s.bind(0, ip, ok); });
    udps.push(s);
    ports.set(`${ip} udp ${port}`, s.address().port);
    return s;
  };

  const everyone = new Map<number, ((data: Buffer, from: RemoteInfo) => void)[]>();
  for (const d of devices) {
    for (const [port, w] of Object.entries(d.web ?? {})) {
      const answer: Parameters<typeof createWeb>[1] = (q, r) => {
        requests.push(`${q.method} ${d.ip}:${port}${q.url}`);
        const description = d.upnp?.port === Number(port) && q.url === '/description.xml';
        r.writeHead(description ? 200 : w.status ?? 200, { ...(w.server ? { server: w.server } : {}), ...(description ? {} : w.headers) }).end(description ? upnpDescription(described(d)) : page(w));
      };
      await listen(w.secure ? createSecureWeb(selfSigned(w.certificate ?? 'device'), answer) : createWeb(answer), d.ip, Number(port));
    }
    if (d.upnp && !d.web?.[d.upnp.port]) await listen(createWeb((q, r) => { requests.push(`${q.method} ${d.ip}:${d.upnp!.port}${q.url}`); r.end(upnpDescription(described(d))); }), d.ip, d.upnp.port);
    if (d.wsd?.computer) await listen(createWeb((q, r) => { requests.push(`${q.method} ${d.ip}:5357${q.url}`); r.end(wsdDescription({ computer: d.wsd!.computer })); }), d.ip, 5357);
    for (const [port, words] of Object.entries(d.says ?? {})) {
      await listen(createServer((s) => { s.write(words); s.on('data', () => trespasses.push(`Bytes sent to ${d.ip}:${port}, which only speaks`)); }), d.ip, Number(port));
    }
    for (const port of d.open ?? []) {
      await listen(createServer((s) => { s.on('data', (b) => { if (port === 9100) trespasses.push(`${b.length} bytes sent to the printer at ${d.ip}:9100`); }); }), d.ip, port);
    }
    await hear(d.ip, 9, () => { nudged.set(d.ip, (nudged.get(d.ip) ?? 0) + 1); if (!d.asleep) known.add(d.ip); });
    for (const [port, handler] of handlers(d)) {
      const answer = (data: Buffer, from: RemoteInfo): void => { for (const r of handler(data)) { known.add(d.ip); own.send(r, from.port, from.address); } };
      const own = await hear(d.ip, port, answer);
      everyone.set(port, [...(everyone.get(port) ?? []), answer]);
    }
  }
  // What a multicast group or a broadcast does: hands one message to everybody.
  for (const [group, port] of [[MDNS_GROUP, 5353], [SSDP_GROUP, 1900], [SSDP_GROUP, 3702], [EVERYONE, 10_001], [EVERYONE, 5678]] as const) {
    await hear(group, port, (data, from) => { for (const answer of everyone.get(port) ?? []) answer(data, from); });
  }
  // The router's name server.
  await hear(devices[0]?.ip ?? '127.0.1.1', 53, (data, from, s) => {
    const q = decode(data);
    const name = q.questions?.[0]?.name ?? '';
    const d = devices.find((x) => x.dns && name === `${x.ip.split('.').reverse().join('.')}.in-addr.arpa`);
    s.send(encode({ type: 'response', id: q.id, flags: d ? 0 : 3, questions: q.questions, answers: d ? [pointer(name, d.dns!)] : [] }), from.port, from.address);
  });

  const system: System = {
    machine: 'sbc-vm1', inside: '', home: '127.0.0.1', patience: 0.15,
    adapters: async () => [{ name: 'eth0', ip: `127.0.1.${ME}`, cidr: CIDR, mac: mac(ME), type: 'wired' }],
    gateways: async () => [{ ip: '127.0.1.1', adapter: 'eth0', local: `127.0.1.${ME}`, metric: 100 }],
    readArp: async () => devices.filter((d) => known.has(d.ip)).map((d) => ({ ip: d.ip, mac: d.mac, adapter: 'eth0' })),
    readIpv6: async () => [],
    ping: async () => async (ip) => (devices.some((d) => d.ip === ip && !d.quiet && !d.asleep && !d.deaf) ? 1 : null),
    maker: (m) => devices.find((d) => d.mac === m)?.maker ?? '',
    resolversFor: () => [],
    port: (ip, port, proto) => {
      if (NEVER.includes(port)) trespasses.push(`Tried ${ip}:${port}`);
      if (ip === '') return 0;
      const here = devices.some((d) => d.ip === ip && !d.asleep && !d.deaf);
      return ports.get(`${ip} ${proto} ${port}`) ?? (here ? 1 : 0); // nothing listens on port 1, so a device refuses it at once
    },
    groups: { mdns: MDNS_GROUP, ssdp: SSDP_GROUP },
    ...change,
  };
  return {
    system, trespasses, nudged, requests, targets: [CIDR],
    connections: () => sockets.size,
    async stop() {
      for (const s of sockets) s.destroy();
      await Promise.all([...servers.map((s) => new Promise((ok) => { s.close(ok); })), ...udps.map((s) => new Promise<void>((ok) => { s.close(() => ok()); }))]);
    },
  };
}

const described = (d: Device): Description => { const { port: _port, server: _server, ...rest } = d.upnp!; return rest; };
