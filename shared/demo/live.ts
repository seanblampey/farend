// What the sample brewery's network "says". Most of it is worked out from the sample record, so the two agree except where there is a
// story to tell: Till 3 has gone quiet, the Accounts computer is on a tired cable, somebody moved the Office printer's lead, the
// Music player knows its own model and serial number, and two things have turned up that nobody wrote down.
import { portsOf } from '../faceplate.ts';
import { endKey, lookup, portInfo, templateOf } from '../lookup.ts';
import { emptyLive, hostKey } from '../make.ts';
import type { Advice, Device, DeviceKind, Host, NameSource, ScanReport, SeenLink, Service, Site, SiteLive, Stage, StageId, SwitchPort, SwitchView, Vantage } from '../schema.ts';
import { followFrom, networkMap } from '../trace.ts';
import { DEVICE_KINDS, count } from '../words.ts';
import { DEMO_AT, DEMO_SITE_ID, demoSite } from './site.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const NETWORK = '10.20.0.0/24';

const door = (port: number, name: string, detail = ''): Service => ({ port, proto: 'tcp', name, detail });
const page = (title: string, port = 80): Service => door(port, 'Web page', title);

type About = {
  maker: string;
  /** What its maker is known for. */
  makes: string;
  /** How sure the scan is of the kind, from 0 to 1. */
  sure: number;
  /** How it gives its name. */
  via: NameSource;
  because?: string[];
  services?: Service[];
  /** Milliseconds to answer. */
  ms: number;
};
/** What each kind of thing gives away about itself. */
const KINDS: Partial<Record<DeviceKind, About>> = {
  switch: { maker: 'Sample Networks', makes: 'network equipment', sure: 0.97, via: 'snmp', services: [page('Switch settings', 443)], ms: 1.1 },
  firewall: { maker: 'Sample Networks', makes: 'network equipment', sure: 0.94, via: 'dns', because: ['It is this network’s way out'], services: [page('Firewall sign-in', 443)], ms: 0.4 },
  modem: { maker: 'Sample Mobile', makes: 'mobile modems', sure: 0.88, via: 'web', services: [page('4G modem, signal good')], ms: 2.2 },
  'access-point': { maker: 'Sample Networks', makes: 'network equipment', sure: 0.9, via: 'lldp', services: [page('Access point', 443)], ms: 1.3 },
  server: { maker: 'Sample Computers', makes: 'computers', sure: 0.86, via: 'dns', because: ['Farend is running on it', 'It shares files'], services: [door(22, 'Remote login'), page('Recipe system', 443), door(445, 'File sharing')], ms: 0.1 },
  storage: { maker: 'Sample Storage', makes: 'network storage', sure: 0.93, via: 'mdns', because: ['It shares files'], services: [page('Backup storage', 443), door(445, 'File sharing')], ms: 0.5 },
  recorder: { maker: 'Sample Cameras', makes: 'cameras and camera recorders', sure: 0.92, via: 'wsd', because: ['It says it records cameras', 'It serves live video'], services: [page('Camera recorder', 443), door(554, 'Camera video')], ms: 0.6 },
  ups: { maker: 'Sample Power', makes: 'battery backups', sure: 0.91, via: 'snmp', services: [page('Battery backup: 25 minutes at this load')], ms: 3.4 },
  camera: { maker: 'Sample Cameras', makes: 'cameras and camera recorders', sure: 0.93, via: 'wsd', because: ['It speaks the language of security cameras (ONVIF)', 'It serves live video'], services: [page('Camera'), door(554, 'Camera video')], ms: 1.8 },
  phone: { maker: 'Sample Phones', makes: 'desk phones', sure: 0.89, via: 'lldp', because: ['It takes calls'], services: [door(5060, 'Calls')], ms: 1.5 },
  printer: { maker: 'Sample Printers', makes: 'printers', sure: 0.95, via: 'mdns', because: ['It offers printing', 'It takes print jobs'], services: [page('Printer status'), door(631, 'Printing'), door(9100, 'Printing')], ms: 2.7 },
  computer: { maker: 'Sample Computers', makes: 'computers', sure: 0.82, via: 'dns', because: ['It shares files'], services: [door(445, 'File sharing')], ms: 0.7 },
  tv: { maker: 'Sample Screens', makes: 'screens', sure: 0.87, via: 'mdns', because: ['It can be cast to'], services: [door(8009, 'Casting')], ms: 4.1 },
  speaker: { maker: 'Sample Audio', makes: 'speakers and amplifiers', sure: 0.88, via: 'upnp', because: ['It takes music from a speaker app'], ms: 2.4 },
  till: { maker: 'Sample Tills', makes: 'tills', sure: 0.81, via: 'dns', ms: 0.9 },
  controller: { maker: 'Sample Controls', makes: 'industrial controllers', sure: 0.84, via: 'web', ms: 3.8 },
  sensor: { maker: 'Sample Sensors', makes: 'sensors', sure: 0.83, via: 'upnp', ms: 5.2 },
  door: { maker: 'Sample Doors', makes: 'door access equipment', sure: 0.72, via: 'dns', ms: 6.3 },
};

/** Where one of them has more to say than the rest of its kind, or less. */
const ALSO: Record<string, Partial<Pick<Host, 'name' | 'model' | 'services'>>> = {
  music: { model: 'Tunebox 2', services: [page('Tunebox 2, serial number SAMPLE-MUSIC-07')] },
  'tank-control': { services: [page('Fermentation, tanks 1 to 8')] },
  'mash-control': { services: [page('Mash and boil')] },
  'line-control': { services: [page('Canning line')] },
  'sensor-cold': { name: '', services: [page('Cold store: 2.4 °C')] },
  'pc-manager': { services: [door(445, 'File sharing'), door(3389, 'Remote desktop')] },
  'door-dock': { name: '' },
};

/** Not in the record. Their hardware addresses carry on from the last one in it. */
const SENSOR = { id: 'barrel-sensor', name: 'Barrel room sensor', kind: 'sensor', ip: '10.20.0.56', mac: '00:00:5e:00:53:26', hostname: '' } as const;
const VISITOR = { id: 'visitor-phone', ip: '10.20.0.186', mac: '00:00:5e:00:53:25' } as const;
/** The way things really are. The record has the printer on port 6, and nothing at all on the sensor's port. */
const REALLY: Record<string, Record<string, string | null>> = { 'office-switch': { 'lan-6': null, 'lan-7': 'printer' }, 'pack-switch': { 'lan-9': SENSOR.id } };
const REALLY_BEHIND: Record<string, string[]> = { 'pack-switch': [SENSOR.id], 'ap-taproom': [VISITOR.id] };

/** What people typed on the switches, to say what a port is for. */
const TYPED: Record<string, Record<string, string>> = { core: { 'lan-24': 'Canning crew', 'lan-41': 'Brew server', 'lan-42': 'Brew server', 'lan-47': 'Firewall', 'sfp-1': 'To packaging', 'sfp-2': 'To office' }, 'office-switch': { 'sfp-1': 'To core' }, 'pack-switch': { 'sfp-1': 'To core' } };
/** Errors since each switch was last started: a tired cable, and a joint that lets water in. */
const ERRORS: Record<string, Record<string, number>> = { 'office-switch': { 'lan-5': 1284 }, core: { 'lan-13': 57 } };
const TIRED = { deviceId: 'office-switch', portId: 'lan-5' };
const QUIET = 'till-3';

const slug = (name: string): string => name.toLowerCase().replace(/’/g, '').replace(/[^a-z0-9]+/g, '-');
const keyOf = (d: Pick<Device, 'mac'>): string => hostKey(d.mac, '');
const NAMES_WITH_SPACES: NameSource[] = ['mdns', 'upnp', 'wsd'];

function hostFor(d: Pick<Device, 'id' | 'name' | 'kind' | 'ip' | 'mac' | 'hostname'>, i: number, at: string): Host {
  const about = KINDS[d.kind]!;
  const also = ALSO[d.id] ?? {};
  const plain = d.hostname || slug(d.name);
  const name = also.name ?? (!d.hostname && NAMES_WITH_SPACES.includes(about.via) ? d.name : plain);
  const services = also.services ?? about.services ?? [];
  const web = services.find((s) => s.name === 'Web page');
  return {
    key: keyOf(d), mac: d.mac, ips: [d.ip], name,
    names: name ? [{ source: about.via, name }, ...(about.via !== 'dns' ? [{ source: 'dns' as const, name: `${plain}.sbc.example` }] : [])] : [],
    maker: about.maker, model: also.model ?? '', system: '', kind: d.kind, confidence: about.sure,
    because: [...(about.because ?? []), ...(name && !d.hostname ? [`It calls itself “${name}”`] : []), `Made by ${about.maker}, who make ${about.makes}`],
    services, link: web ? `${web.port === 443 ? 'https' : 'http'}://${d.ip}` : '',
    online: true, rtt: Math.round((about.ms + (i % 7) * 0.1) * 10) / 10, privateMac: false, wifiVia: '', firstSeen: at, lastSeen: at,
  };
}

/** Everything the scan sees, by the record's id for it. Things nobody wrote down have ids of their own. */
function hostsAt(site: Site, at: string): Map<string, Host> {
  const found = new Map(site.devices.filter((d) => d.ip).map((d, i) => [d.id, hostFor(d, i, at)]));
  found.set(SENSOR.id, { ...hostFor(SENSOR, 2, at), services: [page('Barrel room: 14.2 °C, 71% humidity')], link: `http://${SENSOR.ip}` });
  found.set(VISITOR.id, {
    key: keyOf(VISITOR), mac: VISITOR.mac, ips: [VISITOR.ip], name: '', names: [], maker: '', model: '', system: '', kind: 'mobile', confidence: 0.63,
    because: ['It hides its real hardware address, as phones and tablets do', 'It is on Wi-Fi'], services: [], link: '', online: true, rtt: 38.5,
    privateMac: true, wifiVia: found.get('ap-taproom')!.key, firstSeen: at, lastSeen: at,
  });
  return found;
}

/** Gear that tells a switch who it is. */
const ANNOUNCES = new Set<DeviceKind>(['switch', 'access-point', 'phone', 'firewall']);

/** What one of the switches says about its ports, going by the record and by what is really different. */
function viewOf(site: Site, id: string, hosts: Map<string, Host>): SwitchView {
  const l = lookup(site);
  const map = networkMap(site);
  const under = (x: string): string[] => [x, ...[...(map.children.get(x) ?? []), ...(REALLY_BEHIND[x] ?? [])].flatMap(under)];
  const mine = new Set(under(id));
  const everyone = ['firewall', ...under('core')];
  const d = l.device.get(id)!;
  const template = templateOf(site, d);
  const copper = template.groups[0].count;

  const ports = [...portsOf(template).values()].map((p, i): SwitchPort => {
    const end = followFrom(site, { deviceId: id, portId: p.id }).end;
    const recorded = end.type === 'port' ? end : null;
    const really = REALLY[id]?.[p.id];
    const farId = really !== undefined ? really : recorded?.deviceId ?? null;
    const far = farId ? hosts.get(farId) : undefined;
    const base = { index: i + 1, name: p.kind === 'rj45' ? `Port ${p.label}` : p.label, alias: TYPED[id]?.[p.id] ?? '', number: p.kind === 'rj45' ? i + 1 : copper + p.index + 1, kind: p.kind, poe: p.group.poe, maxSpeed: p.group.speed, vlan: '', enabled: !d.ports[p.id]?.off };
    if (!farId || !far || farId === QUIET) return { ...base, up: false, speed: null, watts: p.group.poe === 'none' ? null : 0, macs: [], neighbour: null, errors: 0 };

    const farPort = recorded?.deviceId === farId ? portInfo(site, farId, recorded.portId) : undefined;
    const isTired = id === TIRED.deviceId && p.id === TIRED.portId;
    // Down a cable is everything that hangs off it. Up towards the internet is everything else. The server only uses the first of its two.
    const beyond = farPort?.id === 'nic-2' ? [] : mine.has(farId) ? under(farId) : everyone.filter((x) => !mine.has(x));
    const watts = l.cableAt.get(endKey(id, p.id))?.watts;
    return {
      ...base, up: true, speed: isTired ? 100 : Math.min(p.group.speed ?? 0, farPort?.group.speed ?? (far.kind === 'sensor' ? 100 : 1000)),
      watts: p.group.poe === 'none' ? null : farId === SENSOR.id ? 2.4 : watts ? Math.round((watts + ((i % 5) - 2) / 10) * 10) / 10 : 0,
      macs: beyond.filter((x) => x !== QUIET).flatMap((x) => hosts.get(x)?.mac ?? []),
      neighbour: ANNOUNCES.has(far.kind) ? { source: 'lldp', name: far.name, port: farPort?.label ?? '', mac: far.mac, ip: far.ips[0], about: `${far.maker} ${DEVICE_KINDS[far.kind].one.toLowerCase()}` } : null,
      errors: ERRORS[id]?.[p.id] ?? 0,
    };
  });
  return {
    hostKey: hosts.get(id)!.key, name: d.hostname, maker: 'Sample Networks', model: template.model, serial: d.serial, firmware: '7.1.66', source: 'snmp', ports,
  };
}

/** What each switch proves: whoever introduced itself on a port, or the only thing it can hear there. */
function linksFrom(views: SwitchView[], hosts: Iterable<Host>): SeenLink[] {
  const byMac = new Map([...hosts].map((h) => [h.mac, h.key]));
  return views.flatMap((v) => v.ports.flatMap((p): SeenLink[] => {
    const hostKey = byMac.get(p.neighbour?.mac ?? (p.macs.length === 1 ? p.macs[0] : ''));
    if (!hostKey) return [];
    return [{
      switchKey: v.hostKey, portIndex: p.index, hostKey, farPort: p.neighbour?.port ?? '', confidence: p.neighbour ? 'certain' : 'likely',
      because: p.neighbour ? `The switch hears it announce itself on port ${p.number}` : `The switch hears only this device on port ${p.number}`,
    }];
  }));
}

const PRETEND: Advice = {
  id: 'pretend', tone: 'info', title: 'This network is made up',
  text: 'Nothing was really scanned, and nothing left this page. On your own network Farend takes the same eight steps for real.',
};
const VANTAGE: Vantage = { machine: 'sbc-vm1', networks: [{ adapter: 'Sample network', ip: '10.20.0.10', cidr: NETWORK, gateway: '10.20.0.1' }], targets: [NETWORK] };

function notesFor(hosts: Host[], switches: SwitchView[], links: SeenLink[]): Record<StageId, string> {
  const n = hosts.length;
  const makers = new Set(hosts.map((h) => h.maker).filter(Boolean)).size;
  const inUse = switches.reduce((sum, v) => sum + v.ports.filter((p) => p.up).length, 0);
  return {
    network: `On ${NETWORK}`, sweep: `${n} answered`, addresses: `${count(n, 'hardware address', 'hardware addresses')}, ${count(makers, 'maker')}`,
    names: `${hosts.filter((h) => h.name).length} of ${count(n, 'device')} gave a name`, services: `${count(hosts.filter((h) => h.services.length).length, 'device')} with something open`,
    switches: `${count(switches.length, 'switch', 'switches')}, ${count(inUse, 'port')} in use`, cables: `${count(new Set(links.map((k) => k.hostKey)).size, 'device')} matched to a port`,
    kinds: `${hosts.filter((h) => h.kind !== 'other').length} of ${count(n, 'device')} recognised`,
  };
}

const order = (h: Host): number => h.ips[0].split('.').reduce((n, part) => n * 256 + Number(part), 0);

/** What a scan of the sample network finds. Till 3 stays quiet, and the 4G modem is on a network of its own, so neither is in it. */
export function demoReport(id: string, startedAt: string, finishedAt: string): ScanReport {
  const site = demoSite();
  const all = hostsAt(site, startedAt);
  const switches = ['core', 'office-switch', 'pack-switch'].map((x) => viewOf(site, x, all));
  const hosts = [...all].filter(([x, h]) => x !== QUIET && h.ips[0].startsWith('10.20.0.')).map(([, h]) => h).sort((a, b) => order(a) - order(b));
  for (const v of switches) { const h = hosts.find((x) => x.key === v.hostKey)!; h.because = [`It told us about its ${count(v.ports.length, 'port')}`, ...h.because]; h.system = `Version ${v.firmware}`; }
  const links = linksFrom(switches, hosts);
  const notes = notesFor(hosts, switches, links);
  const stages = (Object.keys(notes) as StageId[]).map((stage): Stage => ({ id: stage, state: 'done', progress: 1, note: notes[stage] }));
  return { id, startedAt, finishedAt, vantage: VANTAGE, stages, hosts, switches, links, advice: [PRETEND] };
}

/** `now` is an ISO time; everything is dated relative to it, so the sample always looks fresh. */
export function demoLive(now: string): SiteLive {
  const t = Date.parse(now);
  const ago = (ms: number): string => new Date(t - ms).toISOString();
  const { hosts, switches, links, ...lastScan } = demoReport('sample-scan', ago(4 * MINUTE + 41_000), ago(4 * MINUTE));
  // Most of it turned up in the first scan, on the day the record was started.
  const began = new Date(Math.min(Date.parse(DEMO_AT) + 180 * MINUTE, t - 3 * DAY)).toISOString();
  const first: Record<string, string> = { [keyOf(SENSOR)]: ago(DAY + 95 * MINUTE), [keyOf(VISITOR)]: lastScan.startedAt };
  const before = hostsAt(demoSite(), began);
  const others: Host[] = [
    { ...before.get(QUIET)!, online: false, rtt: null, lastSeen: ago(121 * MINUTE) },
    { ...before.get('lte')!, key: 'ip-192-168-8-1', mac: '', lastSeen: ago(2 * DAY + 310 * MINUTE) }, // beyond the firewall, where hardware addresses can't be seen
  ];
  return {
    ...emptyLive(DEMO_SITE_ID), switches: switches.map((v) => ({ ...v, readAt: lastScan.finishedAt })), links, lastScan,
    hosts: [...hosts.map((h) => ({ ...h, firstSeen: first[h.key] ?? began })), ...others].sort((a, b) => order(a) - order(b)),
    watch: { on: false, every: 15, request: { targets: [NETWORK], speed: 'normal', services: true, credentialIds: [] } },
  };
}
