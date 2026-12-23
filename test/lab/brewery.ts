// The sample brewery as a working network: every device in the sample site with an address gets one here, and its switches
// have learned exactly what the sample's cables say. If a scan can draw the sample back from nothing, it can draw a real site.
import { demoSite } from '../../shared/demo/site.ts';
import { portsOf } from '../../shared/faceplate.ts';
import { portEnd } from '../../shared/make.ts';
import { followFrom, networkMap } from '../../shared/trace.ts';
import type { Device, DeviceKind, Site } from '../../shared/schema.ts';
import { macBytes, type SimPort } from '../sim/snmp-switch.ts';
import type { Truth } from './check.ts';
import { macBy, privateMac } from './makers.ts';
import type { Thing } from './things.ts';

type Role = { maker: string; kind: DeviceKind[]; name?: string | RegExp; is: (d: Device) => Partial<Thing> };

const camera = (name: string): Partial<Thing> => ({
  open: [554], web: { 80: { title: 'WEB SERVICE' } },
  wsd: { types: 'dn:NetworkVideoTransmitter tds:Device', scopes: `onvif://www.onvif.org/name/${encodeURIComponent(name)} onvif://www.onvif.org/hardware/IPC-HFW4431R-Z onvif://www.onvif.org/type/video_encoder` },
});
const windows = (netbios: string): Partial<Thing> => ({ quiet: true, netbios, open: [135, 445, 3389], wsd: { types: 'wsdp:Device pub:Computer', computer: netbios } });

/** What each device in the sample is really like on the wire. */
const ROLES: Record<string, Role> = {
  firewall: { maker: 'Ubiquiti', kind: ['router', 'firewall'], name: 'sbc-gw', is: () => ({ web: { 80: { status: 302, headers: { location: 'https://10.20.0.1/' } }, 443: { secure: true, title: 'UniFi OS', certificate: 'unifi.local' } }, says: { 22: 'SSH-2.0-dropbear\r\n' }, ubiquiti: [[11, 'sbc-gw'], [21, 'UDM-Pro'], [22, '4.1.13']] }) },
  server: { maker: 'Dell', kind: ['server', 'computer'], is: () => ({}) }, // the computer Farend runs on
  storage: { maker: 'Synology', kind: ['storage'], name: 'sbc-nas', is: () => ({ host: 'sbc-nas', netbios: 'SBC-NAS', open: [445, 548], says: { 22: 'SSH-2.0-OpenSSH_8.2\r\n' }, web: { 5000: { title: 'sbc-nas - Synology DiskStation', server: 'nginx' } }, mdns: [{ type: '_smb._tcp', label: 'sbc-nas', port: 445 }, { type: '_http._tcp', label: 'sbc-nas', port: 5000, text: ['vendor=Synology', 'model=DS920+', 'version_major=7', 'version_minor=2'] }] }) },
  recorder: { maker: 'Hikvision', kind: ['recorder'], is: () => ({ open: [554, 8000], web: { 80: { title: 'index', server: 'App-webs/' } }, wsd: { types: 'dn:NetworkVideoTransmitter', scopes: 'onvif://www.onvif.org/name/Embedded%20Net%20DVR onvif://www.onvif.org/hardware/DS-7608NI-I2' } }) },
  ups: { maker: 'APC', kind: ['ups'], is: () => ({ web: { 80: { title: 'APC | Log On', server: 'Allegro-Software-RomPager/4.40' } } }) },
  till: { maker: 'Lenovo', kind: ['till', 'computer'], is: (d) => windows(d.name.toUpperCase().replace(' ', '-')) },
  tv: { maker: 'Samsung', kind: ['tv'], name: 'Menu screen', is: (d) => ({ host: 'Samsung', open: [8009], mdns: [{ type: '_airplay._tcp', label: d.name, port: 7000, text: ['manufacturer=Samsung', 'model=QN55Q80TAFXZA'] }], upnp: { port: 9197, friendlyName: d.name, manufacturer: 'Samsung Electronics', modelName: 'QN55Q80TAFXZA', deviceType: 'MediaRenderer' } }) },
  speaker: { maker: 'Sonos', kind: ['speaker'], is: (d) => ({ web: { 1400: { status: 404 } }, mdns: [{ type: '_sonos._tcp', label: `RINCON_00005E00530A01400@${d.name}`, port: 1443 }], upnp: { port: 1400, friendlyName: `${d.ip} - Sonos One`, roomName: d.name, manufacturer: 'Sonos, Inc.', modelName: 'Sonos One', modelNumber: 'S18', deviceType: 'ZonePlayer', server: 'Linux UPnP/1.0 Sonos/83.1' } }) },
  camera: { maker: 'Dahua', kind: ['camera'], is: (d) => camera(d.name) },
  controller: { maker: 'Siemens', kind: ['controller'], is: () => ({ open: [102, 502], web: { 80: { title: 'S7-1200 station', server: 'Siemens' } } }) },
  sensor: { maker: 'Espressif', kind: ['sensor', 'iot'], is: (d) => ({ host: 'cold-store', mdns: [{ type: '_esphomelib._tcp', label: 'cold-store', port: 6053, text: [`friendly_name=${d.name}`, 'version=2026.6.1', 'platform=ESP32'] }] }) },
  door: { maker: 'Axis', kind: ['door', 'camera', 'iot', 'other'], is: () => ({ web: { 80: { title: 'AXIS A1001' } } }) },
  'access-point': { maker: 'Ubiquiti', kind: ['access-point'], is: (d) => ({ ubiquiti: [[11, d.name], [12, 'U7PRO'], [21, 'U7-Pro'], [22, '8.0.62']], says: { 22: 'SSH-2.0-dropbear\r\n' } }) },
  phone: { maker: 'Yealink', kind: ['phone'], is: () => ({ open: [5060], web: { 443: { secure: true, title: 'Yealink T46U Phone', certificate: '00005e00530d' } } }) },
  computer: { maker: 'Dell', kind: ['computer', 'laptop'], is: (d) => windows(d.name.replace(/[^A-Za-z]+/g, '-').toUpperCase().slice(0, 15)) },
  printer: { maker: 'Brother', kind: ['printer'], is: (d) => ({ quiet: true, host: `BRW${d.id}`, open: [631, 515, 9100], web: { 80: { title: 'Brother HL-L2350DW series', server: 'debut/1.30' } }, mdns: [{ type: '_ipp._tcp', label: d.name, port: 631, text: ['ty=Brother HL-L2350DW series', 'usb_MFG=Brother'] }] }) },
  switch: { maker: 'HPE', kind: ['switch'], is: () => ({ web: { 80: { title: 'Aruba Instant On' } } }) },
};

const NETWORK = '10.20.0.';
const DOMAIN = 'brewery.example';
/** Phones and tablets that come and go on the Wi-Fi, and which access point each is on. They aren't in the sample's record. */
const VISITORS: { on: string; thing: Thing }[] = [
  { on: 'ap-taproom', thing: { ip: '10.20.0.171', mac: privateMac(1), host: 'Taproom-iPad', mdns: [{ type: '_companion-link._tcp', label: 'Taproom iPad', port: 49152 }] } },
  { on: 'ap-office', thing: { ip: '10.20.0.172', mac: privateMac(2), quiet: true } },
];

export type Brewery = {
  me: { ip: string; mac: string }; things: Thing[]; truth: Truth;
  /** The sample site, as someone would have written it down before anything changed. */
  record: Site;
};

/** The same place some weeks after it was written down. */
export const LATER = 'later';

/** Someone unplugged a till, moved a camera to another port, gave the printer a new address and put a slow lead on an access point. */
const changed = (site: Site): Site => ({
  ...site,
  devices: site.devices.map((d) => (d.id === 'printer' ? { ...d, ip: `${NETWORK}77` } : d)),
  cables: site.cables.filter((c) => c.id !== 'lead-core-2').map((c) => (c.id === 'lead-core-12' ? { ...c, a: portEnd('core', 'lan-15') } : c.id === 'lead-core-18' ? { ...c, speed: 100 } : c)),
});
/** What Farend should say about each of those. */
export const NOTICED: Record<string, RegExp> = {
  'The till has gone quiet': /^quiet: .*Till 2/, 'The dock camera is in another port': /^(moved|different-far-end): .*Dock camera/i,
  'The printer has a new address': /^new-address: .*printer/i, 'The brewhouse access point is running slowly': /^slow-link: .*(Brewhouse|A-18|port 18)/i,
};

export function brewery(when: 'now' | typeof LATER = 'now'): Brewery {
  const site = when === LATER ? changed(demoSite()) : demoSite();
  const gone = when === LATER ? ['till-2'] : [];
  const here = site.devices.filter((d) => d.ip.startsWith(NETWORK));
  const role = (d: Device): Role => ROLES[d.id] ?? ROLES[d.kind];
  const macs = new Map(here.map((d, i) => [d.id, macBy(role(d).maker, i + 1)]));
  const macOf = (id: string): string => macs.get(id)!;
  const byId = new Map(site.devices.map((d) => [d.id, d]));

  // Who can be reached through each neighbour, walking the real cables and never back through where we came from.
  const near = new Map<string, Set<string>>();
  for (const l of networkMap(site).links) for (const [a, b] of [[l.a.deviceId, l.b.deviceId], [l.b.deviceId, l.a.deviceId]]) near.set(a, (near.get(a) ?? new Set()).add(b));
  const beyond = (from: string, to: string): string[] => {
    const seen = new Set([from]);
    const walk = (id: string): void => { if (seen.has(id)) return; seen.add(id); for (const n of near.get(id) ?? []) walk(n); };
    walk(to);
    return [...seen].filter((id) => id !== from);
  };
  const learned = (ids: string[]): string[] => ids.flatMap((id) => [...(macs.has(id) ? [macOf(id)] : []), ...VISITORS.filter((v) => v.on === id).map((v) => v.thing.mac)]);

  const links: NonNullable<Truth['links']> = [];
  const switchPorts = (sw: Device): SimPort[] => {
    const claimed = new Set<string>(); // a server with two leads talks on one of them at a time
    return [...portsOf(site.templates[sw.templateId]).values()].filter((p) => p.kind === 'rj45' || p.kind === 'sfp').map((p, i): SimPort => {
      const index = i + 1;
      const cage = p.kind === 'sfp';
      const base = { index, name: `0/${index}`, about: `Slot: 0 Port: ${index} ${cage ? '10G' : 'Gigabit'} - Level`, up: false, speed: cage ? 10_000 : 1000, ...(cage ? {} : { poe: { on: false } }) };
      const run = followFrom(site, { deviceId: sw.id, portId: p.id });
      if (run.end.type !== 'port' || !run.cables.length) return base;
      const far = byId.get(run.end.deviceId)!;
      const cable = site.cables.find((c) => c.id === run.cables[0])!;
      const twin = claimed.has(far.id);
      claimed.add(far.id);
      if (macs.has(far.id) && !twin) links.push([sw.ip, index, far.ip]);
      const talks = far.kind === 'switch' || far.kind === 'access-point';
      return {
        ...base, up: true, speed: cable.speed ?? 1000, vlan: far.kind === 'till' ? 20 : far.kind === 'camera' || far.kind === 'recorder' ? 30 : 1,
        ...(far.kind === 'switch' ? { tagged: [20, 30] } : {}),
        macs: twin ? [] : learned(beyond(sw.id, far.id)),
        ...(cage ? {} : { poe: { on: (cable.watts ?? 0) > 0, class: 3 } }),
        ...(talks ? { lldp: [{ chassis: [4, macBytes(macOf(far.id))], port: far.kind === 'switch' ? [5, `0/${switchPortBack(far, sw)}`] : [3, macBytes(macOf(far.id))], portAbout: 'eth0', name: far.kind === 'switch' ? far.hostname : far.name, about: far.kind === 'switch' ? 'Aruba Instant On 1930' : 'U7-Pro, 8.0.62', does: far.kind === 'switch' ? 0x20 : 0x30, address: far.ip }] } : {}),
      };
    });
  };
  /** The number of the port on `sw` that leads to `to`. */
  function switchPortBack(sw: Device, to: Device): number {
    const ports = [...portsOf(site.templates[sw.templateId]).values()].filter((p) => p.kind === 'rj45' || p.kind === 'sfp');
    return ports.findIndex((p) => { const e = followFrom(site, { deviceId: sw.id, portId: p.id }).end; return e.type === 'port' && e.deviceId === to.id; }) + 1;
  }

  const record: Site = { ...demoSite(), devices: demoSite().devices.map((d) => (macs.has(d.id) ? { ...d, mac: macOf(d.id) } : d)) };
  const names = Object.fromEntries(here.filter((d) => d.hostname).map((d) => [d.ip, `${d.hostname}.${DOMAIN}`]));
  const things = here.map((d): Thing => ({
    ip: d.ip, mac: macOf(d.id), ...(gone.includes(d.id) ? { away: true } : {}), ...role(d).is(d),
    ...(d.kind === 'switch' ? { snmp: { box: { name: d.hostname, about: `Aruba Instant On 1930 ${switchPorts(d).length > 28 ? '48G Class4 PoE 4SFP/SFP+ 370W' : '24G Class4 PoE 4SFP/SFP+ 195W'} Switch`, objectId: '1.3.6.1.4.1.11.2.3.7.11.181.19', mac: macOf(d.id), vlans: { 1: 'default', 20: 'Tills', 30: 'Cameras' }, ports: switchPorts(d) } } } : {}),
    ...(d.id === 'firewall' ? { names } : {}),
  }));
  const me = byId.get('server')!;
  return {
    me: { ip: me.ip, mac: macOf('server') }, record,
    things: [...things.filter((t) => t.ip !== me.ip), ...VISITORS.map((v) => v.thing)],
    truth: {
      links,
      hosts: {
        ...Object.fromEntries(here.filter((d) => !gone.includes(d.id)).map((d) => [d.ip, { mac: macOf(d.id), kind: role(d).kind, ...(d.id === 'server' ? {} : { maker: role(d).maker }), ...(role(d).name || d.hostname ? { name: role(d).name ?? d.hostname } : {}) }])),
        ...Object.fromEntries(VISITORS.map((v) => [v.thing.ip, { mac: v.thing.mac, visits: true as const }])),
      },
    },
  };
}
