// The networks the scanner is tried on. Each says what is really there, so the answer can be marked.
import { macBytes, type SimPort, type SimSwitch } from '../sim/snmp-switch.ts';
import type { SimGearPort, SimSite } from '../sim/unifi-console.ts';
import { brewery, LATER, NOTICED } from './brewery.ts';
import type { Checks, Outcome, Truth } from './check.ts';
import { macBy, privateMac } from './makers.ts';
import { fromNothing, inTwoGoes, noFalseAlarms, whatChanged } from './record.ts';
import type { Order } from './scan.ts';
import type { Thing } from './things.ts';
import type { Plug } from './wires.ts';

export type Net = {
  name: string;
  about: string;
  /** The computer Farend runs on. */
  me: {
    plugs: Plug[]; gateway?: string;
    /** Adapters with nothing on the end: [name, address]. */
    idle?: [string, string][];
    mayPing?: boolean; keptApart?: boolean;
  };
  crowds: { wire: string; bits: number; gateway?: string; vlan?: number; keptApart?: boolean; things: Thing[] }[];
  routers?: { name: string; plugs: Plug[]; settings?: Record<string, string | number>; /** [where to, which adapter] */ routes?: [string, string][] }[];
  dns?: string[];
  /** Nothing may be sent anywhere else. */
  stayIn: string[];
  order?: Partial<Order>;
  truth: Truth;
  /** Seconds. */
  limit: number;
  /** So many addresses that Linux's one shared table of neighbours would fill up. */
  ownKernel?: boolean;
  /** Addresses that can't be checked from here, because that is the point of the network. */
  unclear?: string[];
  /** The same place earlier on, which has to be scanned first. */
  follows?: string;
  /** A program in this folder to run on the Farend computer instead of one scan. */
  program?: string;
  also?: (o: Outcome, t: Checks) => void;
};

/* ------------------------------------------------------------------ everyday devices */

const ME = macBy('Intel', 0xfff);
const eth0 = (ip: string, more: Partial<Plug> = {}): Plug => ({ wire: 'lan', as: 'eth0', ip: [ip], mac: ME, ...more });

const pc = (ip: string, n: number): Thing => ({ ip, mac: macBy('Dell', n), quiet: true, netbios: `DESK-${n}`, open: [445] });
const nas = (ip: string, n: number): Thing => ({ ip, mac: macBy('Synology', n), host: 'files', open: [445], web: { 5000: { title: 'files - Synology DiskStation' } } });
const printer = (ip: string, n: number): Thing => ({ ip, mac: macBy('Brother', n), open: [9100, 631], web: { 80: { title: 'Brother HL-L2350DW series' } }, mdns: [{ type: '_ipp._tcp', label: 'Hall printer', port: 631, text: ['ty=Brother HL-L2350DW series'] }] });
const locked = (ip: string, n: number): Thing => ({ ip, mac: macBy('Lenovo', n), deaf: true });
const phone = (ip: string, n: number): Thing => ({ ip, mac: privateMac(n), quiet: true });
const gateway = (ip: string, more: Partial<Thing> = {}): Thing => ({ ip, mac: macBy('MikroTik', 1), says: { 22: 'SSH-2.0-ROSSSH\r\n' }, web: { 80: { title: 'RouterOS' } }, mikrotik: [[5, 'hall-router'], [7, '7.16.2 (stable)'], [8, 'MikroTik'], [12, 'RB5009UG+S+']], ...more });

/** What should be found, when it is simply everything. */
const all = (things: Thing[], more: Truth['hosts'] = {}): Truth['hosts'] => ({ ...Object.fromEntries(things.map((t) => [t.ip, { mac: t.mac }])), ...more });
const advises = (t: Checks, o: Outcome, what: string, words: RegExp): void => t.ok(what, !!o.answer.report?.advice.some((a) => words.test(`${a.title} ${a.text}`)), `it said: ${o.answer.report?.advice.map((a) => a.title).join('; ') || 'nothing'}`);

const small = (net: string): Thing[] => [gateway(`${net}.1`), nas(`${net}.20`, 2), printer(`${net}.30`, 3), pc(`${net}.40`, 4), pc(`${net}.41`, 5), locked(`${net}.55`, 6), phone(`${net}.60`, 7)];

/* ------------------------------------------------------------------ an office with awkward switches */

/** Three makes of switch in a row, each keeping its tables its own way, with a server on two leads and phones with computers behind them. */
function office(): { things: Thing[]; links: NonNullable<Truth['links']> } {
  const ip = (n: number): string => `10.20.0.${n}`;
  const m = { core: macBy('Cisco', 1), floor: macBy('Juniper', 2), shop: macBy('Netgear', 3), router: macBy('Fortinet', 4), server: macBy('HPE', 5), phone: macBy('Yealink', 6), desk: macBy('Dell', 7), printer: macBy('Canon', 8), camera: macBy('Axis', 9), till: macBy('Lenovo', 10), me: ME, ap: macBy('Ubiquiti', 11), tablet: privateMac(9) };
  const port = (index: number, name: string, p: Partial<SimPort> = {}): SimPort => ({ index, name, up: false, ...p });
  const lldp = (mac: string, name: string, about: string, address: string, far: string, does = 0x20): NonNullable<SimPort['lldp']> => [{ chassis: [4, macBytes(mac)], port: [5, far], name, about, address, does }];
  const core: SimSwitch = {
    name: 'core', about: 'Cisco IOS Software [Cupertino], Catalyst L3 Switch Software (CAT9K_IOSXE), Version 17.9.4a, RELEASE SOFTWARE (fc3)', objectId: '1.3.6.1.4.1.9.1.2435', services: 6, mac: m.core, tables: 'cisco', vlans: { 1: 'default', 10: 'Voice', 20: 'Shop' },
    chassis: [{ maker: 'Cisco Systems, Inc.', model: 'C9200L-24P-4G', serial: 'SAMPLE-1', firmware: '17.9.4a' }],
    ports: [
      port(1, 'Vl1', { type: 53, bridge: null, up: true }),
      port(5001, 'Po1', { type: 161, up: true, speed: 2000, bridge: 60, macs: [m.server] }),
      ...Array.from({ length: 24 }, (_, k) => port(101 + k, `Gi1/0/${k + 1}`, { bridge: k + 1, about: `GigabitEthernet1/0/${k + 1}`, ...({
        0: { up: true, macs: [m.router] }, 1: { up: true, lag: 5001, bridge: null }, 2: { up: true, lag: 5001, bridge: null }, 4: { up: true, macs: [m.me] },
        22: { up: true, tagged: [10, 20], macs: [m.floor, m.desk, m.printer, [m.phone, 10], m.ap, m.tablet], lldp: lldp(m.floor, 'floor-1', 'Juniper Networks, Inc. ex2300-24p', ip(3), 'ge-0/0/23') },
        23: { up: true, tagged: [20], macs: [m.shop, [m.till, 20], [m.camera, 20]] }, // this one says nothing about itself
      } as Record<number, Partial<SimPort>>)[k] })),
    ],
  };
  const floor: SimSwitch = {
    name: 'floor-1', about: 'Juniper Networks, Inc. ex2300-24p Ethernet Switch, kernel JUNOS 21.4R3-S5.4', objectId: '1.3.6.1.4.1.2636.1.1.1.4.132', mac: m.floor, vlans: { 1: 'default', 10: 'Voice' }, chassis: [{ maker: 'Juniper Networks', model: 'EX2300-24P', serial: 'SAMPLE-2', firmware: '21.4R3-S5.4' }],
    ports: Array.from({ length: 24 }, (_, k) => port(501 + k, `ge-0/0/${k}`, { ...({
      3: { up: true, vlan: 1, tagged: [10], macs: [[m.phone, 10], m.desk], poe: { on: true, class: 2, at: [1, 4] }, lldp: lldp(m.phone, 'Yealink T54W', 'Yealink SIP-T54W 96.86.0.70', ip(81), 'WAN PORT', 0x24) },
      6: { up: true, macs: [m.printer] }, 9: { up: true, macs: [m.ap, m.tablet], poe: { on: true, class: 4, at: [1, 10] } },
      23: { up: true, tagged: [10], macs: [m.core, m.router, m.server, m.me, m.shop], lldp: lldp(m.core, 'core', 'Cisco IOS XE', ip(2), 'Gi1/0/23', 0x28) },
    } as Record<number, Partial<SimPort>>)[k] })),
  };
  const shop: SimSwitch = {
    name: '', about: 'GS308T', objectId: '1.3.6.1.4.1.4526.100.4.55', mac: m.shop, tables: 'bridge', vlans: { 1: 'default' },
    ports: Array.from({ length: 8 }, (_, k) => port(k + 1, `g${k + 1}`, { ...({ 0: { up: true, macs: [m.core, m.router, m.floor, m.me] }, 2: { up: true, macs: [m.till] }, 4: { up: true, speed: 100, macs: [m.camera] } } as Record<number, Partial<SimPort>>)[k] })),
  };
  const things: Thing[] = [
    { ip: ip(1), mac: m.router, web: { 443: { secure: true, title: 'FortiGate', certificate: 'FGT60F' } } },
    { ip: ip(2), mac: m.core, says: { 22: 'SSH-2.0-Cisco-1.25\r\n' }, snmp: { box: core, communities: ['lab-reader'] } },
    { ip: ip(3), mac: m.floor, snmp: { box: floor, communities: [], versions: ['v3'], users: [{ kind: 'v3', user: 'farend', auth: 'sha256', authKey: 'correct horse', priv: 'aes', privKey: 'battery staple' }] as never } },
    { ip: ip(4), mac: m.shop, snmp: { box: shop, communities: ['public'], versions: ['v1', 'v2c'], quirks: { bulk: 'ignored', delay: 15 } } },
    { ip: ip(10), mac: m.server, says: { 22: 'SSH-2.0-OpenSSH_9.6\r\n' }, web: { 8006: { secure: true, title: 'vm-1 - Proxmox Virtual Environment' } } },
    { ip: ip(81), mac: m.phone, open: [5060] }, { ip: ip(91), mac: m.desk, quiet: true, netbios: 'FRONT-DESK' },
    { ip: ip(70), mac: m.printer, open: [9100, 631] }, { ip: ip(201), mac: m.camera, open: [554], web: { 80: { title: 'AXIS' } } }, { ip: ip(131), mac: m.till, deaf: true },
    { ip: ip(117), mac: m.ap, ubiquiti: [[11, 'Hall access point'], [21, 'U6-Lite'], [22, '6.6.77']] }, { ip: ip(171), mac: m.tablet, quiet: true },
  ];
  const links: NonNullable<Truth['links']> = [
    [ip(2), 101, ip(1)], [ip(2), 102, ip(10)], [ip(2), 103, ip(10)], [ip(2), 105, ip(50)], [ip(2), 123, ip(3)], [ip(2), 124, ip(4)],
    [ip(3), 504, ip(81)], [ip(3), 507, ip(70)], [ip(3), 510, ip(117)], [ip(3), 524, ip(2)],
    [ip(4), 1, ip(2)], [ip(4), 3, ip(131)], [ip(4), 5, ip(201)],
  ];
  return { things, links };
}

/* ------------------------------------------------------------------ a house full of UniFi */

/** Its switches keep SNMP turned off, as they come out of the box, so only the console knows what is plugged in where. */
function unifiHome(): { things: Thing[]; site: SimSite; links: NonNullable<Truth['links']> } {
  const ip = (n: number): string => `10.20.0.${n}`;
  const ui = (n: number): string => macBy('Ubiquiti', n);
  const m = { gateway: ui(1), study: ui(2), garage: ui(3), lounge: ui(4), upstairs: ui(5), files: macBy('Synology', 2), tv: macBy('Sony', 3), printer: macBy('Brother', 4), games: macBy('Nintendo', 5), tablet: privateMac(6), laptop: macBy('Intel', 7) };
  const ports = (n: number, used: Record<number, SimGearPort>): SimGearPort[] => Array.from({ length: n }, (_, i) => ({ speed: 0, ...used[i + 1] }));
  const up = (speed = 1000): SimGearPort => ({ speed });
  const site: SimSite = {
    ref: 'default', name: 'Home',
    gear: [
      { mac: m.gateway, ip: '203.0.113.9', name: 'Gateway', code: 'UDRULT', type: 'udm', version: '5.1.33.34087', ports: ports(5, { 1: up(), 5: up() }) },
      { mac: m.study, ip: ip(2), name: 'Study switch', code: 'USL16LP', type: 'usw', version: '7.1.26.15869', uplink: { mac: m.gateway, port: 1, from: 16 }, ports: ports(16, { 1: up(), 2: up(), 3: up(), 5: up(100), 7: up(), 12: up(), 16: up() }) },
      { mac: m.garage, ip: ip(3), name: 'Garage switch', code: 'USMINI', type: 'usw', version: '2.1.6.762', uplink: { mac: m.study, port: 12, from: 1 }, ports: ports(5, { 1: up(), 2: up(100), 3: up() }) },
      { mac: m.lounge, ip: ip(4), name: 'Lounge access point', code: 'U7PRO', type: 'uap', version: '8.0.19.16632', uplink: { mac: m.study, port: 1, from: 1 }, ports: [{ speed: 1000, name: 'Main' }] },
      { mac: m.upstairs, ip: ip(5), name: 'Upstairs access point', code: 'UAL6', type: 'uap', version: '6.6.77.15402', uplink: { mac: m.study, port: 2, from: 1 }, ports: [{ speed: 1000, name: 'Main' }] },
    ],
    clients: [
      { mac: m.files, ip: ip(20), hostname: 'files', on: { mac: m.study, port: 3 } }, { mac: m.tv, ip: ip(30), name: 'Lounge TV', on: { mac: m.study, port: 5 } }, { mac: ME, ip: ip(50), hostname: 'desk', on: { mac: m.study, port: 7 } },
      { mac: m.printer, ip: ip(31), hostname: 'BRW0053', on: { mac: m.garage, port: 2 } }, { mac: m.games, ip: ip(32), name: 'Games console', on: { mac: m.garage, port: 3 } },
      { mac: m.tablet, ip: ip(60), name: 'Kitchen tablet', on: { mac: m.lounge } }, { mac: m.laptop, ip: ip(61), hostname: 'laptop', on: { mac: m.upstairs } },
    ],
  };
  const things: Thing[] = [
    { ip: ip(1), mac: m.gateway, ubiquiti: [[11, 'Gateway'], [21, 'UDRULT']], says: { 22: 'SSH-2.0-OpenSSH_9.6\r\n' }, web: { 80: { status: 301, headers: { location: `https://${ip(1)}/` } } }, unifi: { sites: [site] } },
    { ip: ip(2), mac: m.study, ubiquiti: [[11, 'Study switch'], [21, 'USL16LP']], says: { 22: 'SSH-2.0-dropbear\r\n' } }, { ip: ip(3), mac: m.garage },
    { ip: ip(4), mac: m.lounge, ubiquiti: [[11, 'Lounge access point'], [21, 'U7PRO']] }, { ip: ip(5), mac: m.upstairs, ubiquiti: [[11, 'Upstairs access point'], [21, 'UAL6']] },
    nas(ip(20), 2), { ip: ip(30), mac: m.tv, mdns: [{ type: '_googlecast._tcp', label: 'BRAVIA', port: 8009, text: ['md=BRAVIA 4K', 'fn=Lounge TV'] }] },
    { ip: ip(31), mac: m.printer, open: [9100], web: { 80: { title: 'Brother HL-L2350DW series' } } }, { ip: ip(32), mac: m.games, deaf: true }, { ip: ip(60), mac: m.tablet, quiet: true }, { ip: ip(61), mac: m.laptop, deaf: true },
  ];
  const links: NonNullable<Truth['links']> = [
    [ip(1), 1, ip(2)], [ip(2), 16, ip(1)], [ip(2), 1, ip(4)], [ip(2), 2, ip(5)], [ip(2), 3, ip(20)], [ip(2), 5, ip(30)], [ip(2), 7, ip(50)], [ip(2), 12, ip(3)], [ip(3), 1, ip(2)], [ip(3), 2, ip(31)], [ip(3), 3, ip(32)],
  ];
  return { things, site, links };
}

/* ------------------------------------------------------------------ the list */

const [beer, later] = [brewery(), brewery(LATER)];
/** The two tablets on the Wi-Fi are real, but nobody wrote them down. */
const VISITORS = [/^new-device: /];
const LAN = '10.20.0.0/24';
const lan = (name: string, about: string, things: Thing[], more: Partial<Net> = {}): Net => ({
  name, about, me: { plugs: [eth0('10.20.0.50/24')], gateway: '10.20.0.1', ...more.me }, crowds: [{ wire: 'lan', bits: 24, gateway: '10.20.0.1', things }], stayIn: [LAN], limit: 60,
  truth: { hosts: all(things.filter((t) => !t.away), { '10.20.0.50': { mac: ME } }) }, ...Object.fromEntries(Object.entries(more).filter(([k]) => k !== 'me')),
});

export const NETWORKS: Net[] = [
  {
    name: 'brewery', about: 'The sample site as a working network: 37 devices, three switches that answer SNMP',
    me: { plugs: [{ wire: 'lan', as: 'eth0', ip: [`${beer.me.ip}/24`], mac: beer.me.mac }], gateway: '10.20.0.1' },
    crowds: [{ wire: 'lan', bits: 24, gateway: '10.20.0.1', things: beer.things }], dns: ['10.20.0.1'], stayIn: [LAN], truth: beer.truth, limit: 90,
    also: (o, t) => { if (!o.answer.report) return; fromNothing(t, o.answer.report, beer.truth); noFalseAlarms(t, o.answer.report, beer.record, VISITORS); },
  },
  {
    name: 'brewery-later', about: 'The same brewery after someone has been at the cables', follows: 'brewery',
    me: { plugs: [{ wire: 'lan', as: 'eth0', ip: [`${beer.me.ip}/24`], mac: beer.me.mac }], gateway: '10.20.0.1' },
    crowds: [{ wire: 'lan', bits: 24, gateway: '10.20.0.1', things: later.things }], dns: ['10.20.0.1'], stayIn: [LAN], truth: later.truth, limit: 90,
    also: (o, t) => { if (o.before && o.answer.report) whatChanged(t, beer.record, o.before, o.answer.report, NOTICED, VISITORS); },
  },
  (() => {
    const { things, links } = office();
    return lan('office', 'Cisco, Juniper and Netgear switches that each keep their tables their own way, one needing an SNMP version 3 login', things, {
      truth: { hosts: all(things, { '10.20.0.50': { mac: ME }, '10.20.0.2': { mac: things[1].mac, kind: ['switch'], name: 'core' }, '10.20.0.3': { mac: things[2].mac, kind: ['switch'], name: 'floor-1' }, '10.20.0.4': { mac: things[3].mac, kind: ['switch'] } }), links },
      order: { credentials: [{ type: 'snmp-community', name: 'Core', community: 'lab-reader' }, { type: 'snmp-v3', name: 'Floors', user: 'farend', authProtocol: 'sha256', authKey: 'correct horse', privProtocol: 'aes', privKey: 'battery staple' }] },
      also: (o, t) => {
        const both = o.answer.report?.links.filter((l) => l.switchKey === things[1].mac.replaceAll(':', '-') && l.hostKey === things[4].mac.replaceAll(':', '-')) ?? [];
        t.ok('The server on two leads is found on at least one of them', both.some((l) => [102, 103].includes(l.portIndex)), JSON.stringify(both));
      },
    });
  })(),
  ...(() => {
    const { things, site, links } = unifiHome();
    const key = 'a-key-made-for-the-lab';
    const login = { credentials: [{ type: 'unifi' as const, name: 'Console', address: '10.20.0.1', apiKey: key, allowSelfSigned: true }] };
    const withConsole = (mode: 'full' | 'official-only'): Thing[] => things.map((t) => (t.unifi ? { ...t, unifi: { sites: [site], mode, key } } : t));
    const hosts = all(things, {
      '10.20.0.50': { mac: ME }, '10.20.0.1': { mac: things[0].mac, name: 'Gateway', kind: ['router', 'firewall'] }, '10.20.0.2': { mac: things[1].mac, name: 'Study switch', kind: ['switch'] }, '10.20.0.3': { mac: things[2].mac, name: 'Garage switch', kind: ['switch'] },
      '10.20.0.4': { mac: things[3].mac, name: 'Lounge access point', kind: ['access-point'] }, '10.20.0.32': { mac: things[8].mac, name: 'Games console' }, '10.20.0.60': { mac: things[9].mac, name: 'Kitchen tablet', visits: true },
      '10.20.0.61': { mac: things[10].mac, name: 'laptop', kind: ['laptop'] },
    });
    /** What can be found out without the console. The garage switch gives nothing away, and neither does the laptop. */
    const strangers = Object.fromEntries(Object.entries(hosts).map(([ip, h]) => [ip, ['10.20.0.3', '10.20.0.32', '10.20.0.60', '10.20.0.61'].includes(ip) ? { mac: h.mac, visits: h.visits } : h]));
    const onWifi = (o: Outcome, t: Checks): void => {
      const via = (at: string): string => o.answer.report?.hosts.find((h) => h.ips.includes(at))?.wifiVia ?? '';
      t.ok('It knows what is on Wi-Fi, and through which access point', via('10.20.0.60') === things[3].mac.replaceAll(':', '-') && via('10.20.0.61') === things[4].mac.replaceAll(':', '-') && !via('10.20.0.20'), `${via('10.20.0.60')} and ${via('10.20.0.61')}`);
    };
    return [
      lan('unifi-no-key', 'A house full of UniFi. Its switches keep SNMP off, so nobody can say what is plugged in where', withConsole('full'), { truth: { hosts: strangers } }),
      lan('unifi', 'The same house, now that Farend has a key to the console, which knows', withConsole('full'), {
        follows: 'unifi-no-key', order: login, truth: { hosts, links },
        also: (o, t) => { onWifi(o, t); if (!o.answer.report || !o.before) return; fromNothing(t, o.answer.report, { hosts, links }); inTwoGoes(t, o.before, o.answer.report, { hosts, links }); },
      }),
      lan('unifi-names-only', 'And with a key that can read names but not ports', withConsole('official-only'), {
        order: login, truth: { hosts }, also: (o, t) => { onWifi(o, t); advises(t, o, 'It says that the ports are missing, and what would help', /which port/i); },
      }),
    ];
  })(),
  (() => {
    const [SSH, SMB] = [{ 22: 'SSH-2.0-OpenSSH_9.2p1 Debian-2+deb12u2\r\n' }, 445];
    const tells = (type: string, label: string, port: number, ...text: string[]): NonNullable<Thing['mdns']>[number] => ({ type, label, port, text });
    const page = (title: string): Thing['web'] => ({ 80: { title }, 443: { secure: true, title } });
    const really: [Thing, Truth['hosts'][string]][] = [
      [gateway('10.20.0.1'), { kind: ['router'] }],
      // Both kinds of storage look like something else at first: TrueNAS tells Macs it is one of them, for the sake of a nice picture.
      [{ ip: '10.20.0.20', mac: macBy('Intel', 2), host: 'truenas', open: [SMB], says: SSH, web: page('TrueNAS'), mdns: [tells('_smb._tcp', 'truenas', SMB), tells('_device-info._tcp', 'truenas', 9, 'model=MacPro7,1@ECOLOR=226,226,224')] }, { name: 'truenas', kind: ['storage'], maker: 'Intel' }],
      [{ ip: '10.20.0.21', mac: macBy('ASRock', 3), open: [SMB], web: page('Tower/Login') }, { name: 'Tower', kind: ['storage'] }],
      // Containers make their hardware addresses up, as phones do.
      [{ ip: '10.20.0.25', mac: '02:42:0a:14:00:19', says: SSH, web: page('Paperless-ngx sign in') }, { name: 'Paperless-ngx', kind: ['other'] }],
      [{ ip: '10.20.0.26', mac: privateMac(26), web: page('Welcome to nginx!') }, { name: '', kind: ['other'] }], [{ ip: '10.20.0.27', mac: privateMac(27), says: SSH }, { name: '', kind: ['other'] }],
      [phone('10.20.0.60', 60), { kind: ['mobile'] }], [{ ...phone('10.20.0.61', 61), open: [62_078] }, { kind: ['mobile'] }],
      // These two speak for others as well: a group of speakers, and everything they bring into Apple Home.
      [{ ip: '10.20.0.30', mac: macBy('Google', 30), open: [8008, 8009], mdns: [tells('_googlecast._tcp', 'Google-Cast-Group-1', 32_187, 'md=Google Cast Group', 'fn=Whole house'), tells('_googlecast._tcp', 'Google-Home-Mini-1', 8009, 'md=Google Home Mini', 'fn=Kitchen')] }, { name: 'Kitchen', kind: ['speaker'] }],
      [{ ip: '10.20.0.31', mac: macBy('Raspberry Pi', 31), host: 'homeassistant', web: { 8123: { title: 'Home Assistant' } }, mdns: [tells('_home-assistant._tcp', 'Home', 8123), tells('_hap._tcp', 'HASS Bridge 215A', 21_063, 'md=HASS Bridge', 'ci=2'), tells('_hap._tcp', 'Porch camera 3C4D', 21_064, 'md=Porch camera', 'ci=17')] }, { name: /^home ?assistant$/i, kind: ['server'] }],
      // Fortinet make more than firewalls, Epson more than printers.
      [{ ip: '10.20.0.40', mac: macBy('Fortinet', 40) }, { kind: ['other'] }], [{ ip: '10.20.0.41', mac: macBy('Fortinet', 41), web: { 443: { secure: true, title: 'FortiSwitch' } } }, { kind: ['switch'] }],
      [{ ip: '10.20.0.42', mac: macBy('Epson', 42), web: { 80: { title: 'EPSON Web Control' } } }, { name: '', kind: ['tv'] }],
      [{ ip: '10.20.0.43', mac: macBy('ZTE', 43), web: { 80: { title: 'Anmeldung' } } }, { name: '', kind: ['other'] }],
    ];
    return lan('home', 'A house full of ordinary things that are easily taken for something else', really.map(([t]) => t), { truth: { hosts: { ...Object.fromEntries(really.map(([t, truth]) => [t.ip, { mac: t.mac, ...truth }])), '10.20.0.50': { mac: ME } } } });
  })(),
  lan('no-ping', 'A computer that is not allowed to ping', small('10.20.0'), { me: { plugs: [eth0('10.20.0.50/24')], mayPing: false } }),
  lan('locked-doors', 'Every device has a firewall that lets nothing in', Array.from({ length: 12 }, (_, i) => locked(`10.20.0.${100 + i}`, i + 1)), {
    also: (o, t) => t.ok('Makers still come through', !!o.answer.report?.hosts.every((h) => h.ips.includes('10.20.0.50') || h.maker === 'Lenovo')),
  }),
  (() => {
    const things: Thing[] = [gateway('10.20.0.1'), { ...locked('10.20.0.6', 2), met: 'stayed' }, { ...pc('10.20.0.7', 3), met: 'left' }];
    return lan('unplugged', 'Two quiet devices this computer has only just spoken to, one of them unplugged since', things, { truth: { hosts: all(things.slice(0, 2), { '10.20.0.50': { mac: ME } }) }, limit: 90 });
  })(),
  lan('empty', 'Nobody else on the network at all', [], { me: { plugs: [eth0('10.20.0.50/24')], gateway: undefined }, crowds: [] }),
  {
    name: 'routed', about: 'A network on the far side of a router, where hardware addresses cannot be seen',
    me: { plugs: [eth0('10.20.0.50/24')], gateway: '10.20.0.1' },
    routers: [{ name: 'router', plugs: [{ wire: 'lan', as: 'eth0', ip: ['10.20.0.1/24'] }, { wire: 'far', as: 'eth1', ip: ['10.40.0.1/24'] }] }],
    crowds: [{ wire: 'far', bits: 24, gateway: '10.40.0.1', things: small('10.40.0').filter((t) => !t.ip.endsWith('.1')) }],
    stayIn: ['10.40.0.0/24', LAN], order: { targets: ['10.40.0.0/24'] }, limit: 90,
    // Windows computers give their own hardware address along with their name, even from the far side of a router.
    truth: { hosts: { '10.40.0.1': { mac: '' }, '10.40.0.20': { mac: '', kind: ['storage'] }, '10.40.0.30': { mac: '', kind: ['printer'] }, '10.40.0.40': {}, '10.40.0.41': {} }, maybe: ['10.20.0.50', '10.20.0.1', '10.40.0.55', '10.40.0.60'] },
    also: (o, t) => advises(t, o, 'It explains why there are no hardware addresses', /router|hardware address/i),
  },
  {
    name: 'proxy-arp', about: 'A router that answers for every address, as some hotels and internet providers do',
    me: { plugs: [eth0('10.20.0.50/24')], gateway: '10.20.0.1' },
    routers: [{ name: 'router', plugs: [{ wire: 'lan', as: 'eth0', ip: ['10.20.0.1/24'], mac: macBy('MikroTik', 1) }, { wire: 'void', as: 'eth1', ip: ['192.0.2.1/30'] }], settings: { 'net/ipv4/conf/eth0/proxy_arp': 1, 'net/ipv4/conf/all/rp_filter': 0, 'net/ipv4/conf/eth0/rp_filter': 0 }, routes: [['10.20.0.0/25', 'eth1'], ['10.20.0.128/25', 'eth1']] }],
    crowds: [{ wire: 'lan', bits: 24, things: [nas('10.20.0.20', 2), pc('10.20.0.40', 4), printer('10.20.0.30', 3)] }],
    stayIn: [LAN], limit: 120,
    truth: { hosts: { '10.20.0.50': { mac: ME }, '10.20.0.1': { mac: macBy('MikroTik', 1) }, '10.20.0.20': {}, '10.20.0.30': {}, '10.20.0.40': {} } },
    also: (o, t) => advises(t, o, 'It says that something is answering for everyone', /answer/i),
  },
  (() => {
    const lends = (as: string): Record<string, number> => ({ [`net/ipv4/conf/${as}/proxy_arp`]: 1, [`net/ipv4/neigh/${as}/proxy_delay`]: 0, [`net/ipv4/conf/${as}/send_redirects`]: 0 });
    const behind: Thing[] = [
      { ip: '10.20.0.41', mac: macBy('Samsung', 2), upnp: { port: 9197, friendlyName: 'Bedroom TV', manufacturer: 'Samsung Electronics', modelName: 'UE55' } },
      { ip: '10.20.0.42', mac: macBy('Dell', 3), open: [445, 3389] }, printer('10.20.0.43', 4), phone('10.20.0.44', 5),
    ];
    return lan('extender', 'A Wi-Fi extender that lends its own hardware address to the four devices behind it', [], {
      routers: [{ name: 'extender', plugs: [{ wire: 'lan', as: 'eth0', ip: ['10.20.0.40/24'], mac: macBy('TP-Link', 7) }, { wire: 'behind', as: 'eth1', ip: ['10.20.0.40/32'] }], settings: { 'net/ipv4/conf/all/send_redirects': 0, ...lends('eth0'), ...lends('eth1') }, routes: behind.map((t) => [`${t.ip}/32`, 'eth1']) }],
      crowds: [{ wire: 'lan', bits: 24, things: [gateway('10.20.0.1')] }, { wire: 'behind', bits: 24, things: behind }],
      truth: { hosts: all([gateway('10.20.0.1')], { '10.20.0.50': { mac: ME }, '10.20.0.40': { mac: macBy('TP-Link', 7) }, ...Object.fromEntries(behind.map((t) => [t.ip, { mac: '' }])) }) },
      also: (o, t) => {
        t.none('Everything behind it is listed by itself', (o.answer.report?.hosts ?? []).filter((h) => h.ips.length > 1).map((h) => h.ips.join(' and ')));
        advises(t, o, 'It says why they share a hardware address', /share a hardware address/i);
      },
    });
  })(),
  {
    name: 'two-adapters', about: 'A laptop that is on the same network twice, by cable and by Wi-Fi',
    me: { plugs: [eth0('10.20.0.50/24'), { wire: 'lan', as: 'wlan0', ip: ['10.20.0.51/24'], mac: macBy('Intel', 0xffe) }], gateway: '10.20.0.1' },
    crowds: [{ wire: 'lan', bits: 24, things: small('10.20.0') }], stayIn: [LAN], limit: 60,
    truth: { hosts: all(small('10.20.0'), { '10.20.0.50': {}, '10.20.0.51': {} }) },
  },
  lan('busy-computer', 'A computer with Docker, virtual machines and two VPNs on it as well', small('10.20.0'), {
    me: { plugs: [eth0('10.20.0.50/24')], gateway: '10.20.0.1', idle: [['docker0', '172.17.0.1/16'], ['virbr0', '192.168.122.1/24'], ['wg0', '10.99.0.2/32'], ['tailscale0', '100.101.102.103/32'], ['br-0f1e2d3c4b5a', '172.18.0.1/16']] },
    also: (o, t) => {
      t.ok('It suggests the real network and only that', o.answer.targets.join() === LAN, o.answer.targets.join(', '));
      t.none('It knows which adapters are not real', o.answer.networks.filter((n) => n.adapter !== 'eth0' && !['vpn', 'virtual'].includes(n.type)).map((n) => `${n.adapter} is ${n.type}`));
    },
  }),
  {
    name: 'guest-wifi', about: 'Guest Wi-Fi that keeps devices apart, so only the router can be seen',
    me: { plugs: [{ wire: 'lan', as: 'wlan0', ip: ['10.20.0.50/24'], mac: ME }], gateway: '10.20.0.1', keptApart: true },
    crowds: [{ wire: 'lan', bits: 24, things: [gateway('10.20.0.1')] }, { wire: 'lan', bits: 24, keptApart: true, things: [nas('10.20.0.20', 2), phone('10.20.0.60', 7)] }],
    stayIn: [LAN], limit: 60, unclear: ['10.20.0.20', '10.20.0.60'], truth: { hosts: { '10.20.0.1': { mac: macBy('MikroTik', 1) }, '10.20.0.50': {} } },
    also: (o, t) => advises(t, o, 'It wonders aloud why there is so little here', /apart|guest|isolat|only/i),
  },
  (() => {
    const wifi = (wire: string, as: string, address: string, n: number): Plug => ({ wire, as, ip: [address], mac: macBy('Intel', n) });
    const [shop, later] = [small('10.20.0'), [gateway('10.30.0.1', { mac: macBy('Netgear', 20) }), ...small('10.30.0').slice(1)]];
    const cafe = [gateway('10.20.0.1', { mac: macBy('Ubiquiti', 11) }), pc('10.20.0.20', 12), phone('10.20.0.30', 13), phone('10.20.0.31', 14)];
    const hotel = [gateway('10.77.0.1', { mac: macBy('Ubiquiti', 21) }), pc('10.77.0.20', 22)];
    return {
      name: 'moving', about: 'A laptop with a helper on it, carried to a cafe and a hotel, and back to a shop that has a new router by then', program: 'moving.ts',
      me: { plugs: [eth0('10.20.0.50/24'), { wire: 'later', as: 'eth1', ip: ['10.30.0.50/24'], mac: macBy('Intel', 0xffc) }, wifi('cafe', 'wlan0', '10.20.0.61/24', 0xffe), wifi('hotel', 'wlan1', '10.77.0.61/24', 0xffd)] },
      crowds: Object.entries({ lan: shop, later, cafe, hotel }).map(([wire, things]) => ({ wire, bits: 24, things })),
      stayIn: [LAN, '10.30.0.0/24', '10.77.0.0/24'], limit: 60, truth: { hosts: all([...shop, ...later, ...hotel]) },
    } satisfies Net;
  })(),
  {
    name: 'link-local', about: 'Two computers and a printer joined by a switch, with no router and no addresses handed out',
    me: { plugs: [eth0('169.254.10.5/16')] },
    crowds: [{ wire: 'lan', bits: 16, things: [{ ip: '169.254.77.20', mac: macBy('Apple', 1), host: 'studio', mdns: [{ type: '_smb._tcp', label: 'Studio', port: 445 }] }, printer('169.254.200.9', 3)] }],
    stayIn: ['169.254.0.0/16'], limit: 60, order: { targets: ['169.254.10.0-254', '169.254.77.0/24', '169.254.200.0/24'] },
    truth: { hosts: { '169.254.10.5': { mac: ME }, '169.254.77.20': { mac: macBy('Apple', 1) }, '169.254.200.9': { mac: macBy('Brother', 3), kind: ['printer'] } } },
  },
  {
    name: 'two-ends', about: 'A link with room for two addresses and nothing else (/30), and one with no spare at all (/31)',
    me: { plugs: [eth0('10.20.0.2/30'), { wire: 'far', as: 'eth1', ip: ['10.30.0.0/31'], mac: macBy('Intel', 0xffd) }] },
    crowds: [{ wire: 'lan', bits: 30, things: [gateway('10.20.0.1')] }, { wire: 'far', bits: 31, things: [locked('10.30.0.1', 2)] }],
    stayIn: ['10.20.0.0/30', '10.30.0.0/31'], order: { targets: ['10.20.0.0/30', '10.30.0.0/31'] }, limit: 40,
    truth: { hosts: { '10.20.0.1': { mac: macBy('MikroTik', 1) }, '10.20.0.2': {}, '10.30.0.1': { mac: macBy('Lenovo', 2) }, '10.30.0.0': {} } },
  },
  {
    name: 'vlans', about: 'One cable carrying two separate networks to a server with an address on each',
    me: { plugs: [{ wire: 'lan', as: 'eth0', ip: [], mac: ME, vlans: [{ id: 10, ip: '10.20.10.5/24' }, { id: 20, ip: '10.20.20.5/24' }] }], gateway: '10.20.10.1' },
    crowds: [{ wire: 'lan', bits: 24, vlan: 10, things: small('10.20.10') }, { wire: 'lan', bits: 24, vlan: 20, things: [{ ...gateway('10.20.20.1') }, { ip: '10.20.20.11', mac: macBy('Axis', 1), open: [554] }] }],
    stayIn: ['10.20.10.0/24', '10.20.20.0/24'], order: { targets: ['10.20.10.0/24', '10.20.20.0/24'] }, limit: 90,
    // The router has the same hardware address on both networks, so it is one thing with two addresses.
    truth: { hosts: { ...all(small('10.20.10')), '10.20.20.1': { mac: macBy('MikroTik', 1) }, '10.20.20.11': { mac: macBy('Axis', 1) }, '10.20.10.5': {}, '10.20.20.5': {} } },
  },
  (() => {
    const things: Thing[] = [
      gateway('10.20.0.2'), { ip: '10.20.0.3', mac: macBy('Cisco', 2) }, { ip: '10.20.0.1', mac: '00:00:5e:00:01:0a' }, // two routers sharing a third address
      { ip: '10.20.0.10', mac: macBy('HPE', 5), also: ['10.20.0.11', '10.20.0.12', '10.20.0.13'], web: { 80: { title: 'Intranet' } } },
    ];
    return lan('shared-addresses', 'Two routers sharing one address, and a server with four', things, {
      truth: { hosts: all(things, { '10.20.0.50': {}, '10.20.0.11': { mac: macBy('HPE', 5) }, '10.20.0.12': { mac: macBy('HPE', 5) }, '10.20.0.13': { mac: macBy('HPE', 5) } }) },
      also: (o, t) => t.ok('The server with four addresses is one device', o.answer.report?.hosts.filter((h) => h.mac === macBy('HPE', 5)).length === 1),
    });
  })(),
  {
    name: 'same-address', about: 'Two devices fighting over one address',
    me: { plugs: [eth0('10.20.0.50/24')], gateway: '10.20.0.1' },
    crowds: [{ wire: 'lan', bits: 24, things: [gateway('10.20.0.1'), nas('10.20.0.20', 2)] }, { wire: 'lan', bits: 24, things: [printer('10.20.0.20', 3)] }],
    stayIn: [LAN], limit: 60, unclear: ['10.20.0.20'], truth: { hosts: { '10.20.0.1': {}, '10.20.0.20': {}, '10.20.0.50': {} } },
  },
  lan('hostile', 'Devices that lie, ramble, stall and send rubbish', [
    gateway('10.20.0.1'),
    { ip: '10.20.0.20', mac: macBy('Dell', 1), web: { 80: { title: '\u001b[31mred\u001b[0m <img src=x onerror=alert(1)> \u202egnp.exe', server: 'x'.repeat(4000) } }, host: 'a'.repeat(63) },
    { ip: '10.20.0.21', mac: macBy('Dell', 2), web: { 80: { endless: true }, 443: { secure: true, never: true } } },
    { ip: '10.20.0.22', mac: macBy('Dell', 3), drips: [22, 80, 443, 554], rubbish: true },
    { ip: '10.20.0.23', mac: macBy('Dell', 4), web: { 80: { status: 302, headers: { location: 'http://198.51.100.7/elsewhere' } }, 443: { secure: true, status: 302, headers: { location: 'https://10.20.0.23/again' } } } },
    { ip: '10.20.0.24', mac: macBy('Dell', 5), upnp: { port: 5000, friendlyName: `<!DOCTYPE a [<!ENTITY b "${'c'.repeat(500)}">]>&b;`, manufacturer: '\u0000\u0007', modelName: '日本語テスト 🍺' } },
    { ip: '10.20.0.25', mac: macBy('Netgear', 6), snmp: { box: { name: 'loop \u001b[2J', about: 'y'.repeat(3000), ports: Array.from({ length: 8 }, (_, i) => ({ index: i + 1, name: `p${i + 1}` })) }, quirks: { hostile: true, loopAt: '1.3.6.1.2.1.2.2.1.2' } } },
    { ip: '10.20.0.26', mac: macBy('Netgear', 7), snmp: { box: { name: 'slow', about: 'A switch that gives up', ports: Array.from({ length: 24 }, (_, i) => ({ index: i + 1, name: `p${i + 1}`, macs: [] })) }, quirks: { delay: 900, diesAfter: 12 } } },
  ], { limit: 120 }),
  ...(() => {
    const some: Partial<Net> = { me: { plugs: [eth0('10.20.0.15/24')], gateway: '10.20.0.1' }, order: { targets: ['10.20.0.10-20'] }, stayIn: ['10.20.0.10-10.20.0.20', '10.20.0.255/32'] };
    const box = (name: string, n: number, more: Partial<SimPort> = {}): SimSwitch => ({ name, about: 'GS308T', mac: macBy('Netgear', n), ports: Array.from({ length: 8 }, (_, i) => ({ index: i + 1, name: `g${i + 1}`, up: i === 0, ...(i === 0 ? more : {}) })) });
    const chosen: Thing[] = [
      pc('10.20.0.12', 2),
      { ip: '10.20.0.13', mac: macBy('Netgear', 3), snmp: { box: box('bench', 3, { lldp: [{ chassis: [4, macBytes(macBy('Netgear', 4))], port: [5, 'g1'], name: 'hall', address: '10.20.0.40', does: 0x20 }] }) } },
    ];
    const others: Thing[] = [
      gateway('10.20.0.1', { names: { '10.20.0.12': 'desk.example' } }), { ip: '10.20.0.40', mac: macBy('Netgear', 4), snmp: { box: box('hall', 4) } },
      { ip: '10.20.0.30', mac: macBy('Samsung', 5), upnp: { port: 9197, friendlyName: 'Lounge TV', manufacturer: 'Samsung Electronics', modelName: 'UE55' } },
      { ip: '10.20.0.31', mac: macBy('Dell', 6), wsd: { types: 'wsdp:Device pub:Computer', computer: 'FRONT-DESK' } },
    ];
    const anybody: Partial<Thing> = {
      host: 'anybody', mdns: [{ type: '_http._tcp', label: 'Anybody', port: 80 }], upnp: { port: 5000, friendlyName: 'Anybody', manufacturer: 'Example', modelName: 'Any' },
      wsd: { types: 'wsdp:Device pub:Computer', computer: 'ANYBODY' }, ubiquiti: [[11, 'Anybody']], mikrotik: [[5, 'anybody']],
    };
    const liars: Thing[] = [
      pc('10.20.0.12', 2),
      { ip: '10.20.0.13', mac: macBy('Espressif', 3), ...anybody, poses: ['198.51.100.7', '10.20.0.200', '10.20.0.17'] }, // on the internet, not one of those chosen, and nobody's at all
      { ip: '10.20.0.14', mac: macBy('Espressif', 4), ...anybody, claims: '198.51.100.7', web: { 80: { status: 302, headers: { location: 'http://198.51.100.7/' } } } },
    ];
    return [
      // The other switch may be listed, because the first one speaks of it. That is no reason to go there.
      lan('part', 'Only part of a network was chosen, but the rest answers questions to everyone as well', [...chosen, ...others], { ...some, truth: { hosts: all(chosen, { '10.20.0.15': { mac: ME } }), maybe: ['10.20.0.40'] } }),
      lan('liars', 'Devices that answer in somebody else’s name, or send you to somebody else', [gateway('10.20.0.1'), ...liars], {
        ...some, truth: { hosts: all(liars, { '10.20.0.15': { mac: ME } }) },
        also: (o, t) => t.none('Nobody goes by an address that nobody has', (o.answer.report?.hosts ?? []).filter((h) => h.ips.includes('10.20.0.17')).map((h) => h.ips.join(' and '))),
      }),
    ];
  })(),
  lan('stopped', 'Someone presses Stop two seconds in', small('10.20.0'), {
    order: { stopAfter: 2000 }, limit: 10, truth: { hosts: {} },
    also: (o, t) => {
      t.lines = t.lines.filter((l) => l.what !== 'The scan finished');
      t.ok('It stops straight away', /AbortError/.test(o.answer.error) && o.answer.seconds < 4, `${o.answer.error || 'no error'} after ${o.answer.seconds.toFixed(1)} s`);
    },
  }),
  lan('public', 'Someone types an address that belongs to the internet', small('10.20.0'), {
    order: { targets: ['203.0.113.0/24'] }, limit: 5, truth: { hosts: {} },
    also: (o, t) => {
      t.lines = t.lines.filter((l) => l.what !== 'The scan finished');
      t.ok('It refuses, in words', /^ScanError: [A-Z0-9].*[.]$/.test(o.answer.error), o.answer.error || 'it went ahead');
    },
  }),
  (() => {
    const things = [gateway('10.60.0.1'), ...Array.from({ length: 640 }, (_, i): Thing => {
      const ip = `10.60.${(i + 2) >> 8}.${(i + 2) & 255}`;
      return i % 10 === 0 ? { ip, mac: macBy('Lenovo', i), deaf: true } : i % 3 === 0 ? pc(ip, i) : { ip, mac: macBy('Dell', i) };
    })];
    return {
      name: 'big-office', about: '641 devices on one large network (/22)', me: { plugs: [eth0('10.60.3.250/22')], gateway: '10.60.0.1' },
      crowds: [{ wire: 'lan', bits: 22, things }], stayIn: ['10.60.0.0/22'], limit: 120, ownKernel: true, truth: { hosts: all(things, { '10.60.3.250': {} }) },
    } satisfies Net;
  })(),
  (() => {
    const things = [gateway('10.70.0.1'), ...Array.from({ length: 300 }, (_, i): Thing => ({ ip: `10.70.${(i * 37) % 256}.${1 + ((i * 91) % 253)}`, mac: macBy('Dell', i + 1) }))];
    return {
      name: 'campus', about: '301 devices scattered over 65,534 addresses (/16)', me: { plugs: [eth0('10.70.200.254/16')], gateway: '10.70.0.1' },
      crowds: [{ wire: 'lan', bits: 16, things }], stayIn: ['10.70.0.0/16'], limit: 900, ownKernel: true, order: { targets: ['10.70.0.0/16'] }, truth: { hosts: all(things, { '10.70.200.254': {} }) },
    } satisfies Net;
  })(),
];
