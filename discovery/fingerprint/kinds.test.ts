import { describe, expect, it } from 'vitest';
import type { DeviceKind } from '../../shared/schema.ts';
import { type Evidence, decideKind } from './kinds.ts';

const NOTHING: Evidence = { maker: '', model: '', known: null, names: [], said: [], offers: [], ports: [], gateway: false, shared: '', privateMac: false, wifi: false, self: false, told: [] };
const decide = (e: Partial<Evidence>): ReturnType<typeof decideKind> => decideKind({ ...NOTHING, ...e });

/** What we know about a real product, and what it is. */
const CASES: [string, Partial<Evidence>, DeviceKind][] = [
  // The way out
  ['any gateway', { gateway: true }, 'router'],
  ['a UniFi gateway', { gateway: true, maker: 'Ubiquiti', model: 'UDM-Pro', offers: ['ubnt'], ports: [22, 80, 443], said: ['UniFi OS'] }, 'router'],
  ['a FortiGate', { gateway: true, maker: 'Fortinet', said: ['FortiGate'], ports: [443] }, 'firewall'],
  ['pfSense on a home-made box', { gateway: true, maker: 'Intel', said: ['pfSense - Login'], ports: [22, 80, 443] }, 'firewall'],
  ['OPNsense in a virtual machine', { gateway: true, maker: 'QEMU', said: ['Login | OPNsense'] }, 'firewall'],
  ['an ISP’s box', { gateway: true, maker: 'Sagemcom', offers: ['upnp:internetgatewaydevice'], said: ['Livebox'] }, 'router'],
  ['a FRITZ!Box', { gateway: true, maker: 'AVM', names: ['fritz.box'], said: ['FRITZ!Box 7590'], ports: [80, 443, 5060] }, 'router'],
  ['a Synology router', { gateway: true, maker: 'Synology', model: 'RT6600ax' }, 'router'],
  ['a Windows server doing the routing', { gateway: true, maker: 'Dell', names: ['sbc-server'], offers: ['netbios:computer'], ports: [445, 3389] }, 'router'],
  ['a shared router address', { shared: 'VRRP' }, 'router'],
  ['a second router', { maker: 'MikroTik', model: 'RB5009UG+S+', offers: ['mndp'], ports: [22, 80, 8291] }, 'router'],
  ['a Cisco ASA that isn’t the way out', { maker: 'Cisco', said: ['Cisco ASA 5506'] }, 'firewall'],
  ['a cable modem', { maker: 'Arris', said: ['SURFboard SB8200 Cable Modem'] }, 'modem'],
  // Network gear
  ['a UniFi switch', { maker: 'Ubiquiti', model: 'USW-Pro-24-PoE', names: ['sbc-core'], offers: ['ubnt'], ports: [22] }, 'switch'],
  ['an older UniFi switch', { maker: 'Ubiquiti', model: 'US-16-150W', offers: ['ubnt'] }, 'switch'],
  ['a UniFi access point', { maker: 'Ubiquiti', model: 'U7-Pro', offers: ['ubnt'], ports: [22] }, 'access-point'],
  ['an older UniFi access point', { maker: 'Ubiquiti', model: 'UAP-AC-Pro', offers: ['ubnt'] }, 'access-point'],
  ['a wireless bridge', { maker: 'Ubiquiti', model: 'LiteAP AC', offers: ['ubnt'] }, 'access-point'],
  ['a MikroTik switch', { maker: 'MikroTik', model: 'CRS328-24P-4S+', offers: ['mndp'] }, 'switch'],
  ['a Netgear switch', { maker: 'Netgear', said: ['NETGEAR GS110TP'], ports: [80] }, 'switch'],
  ['a TP-Link switch', { maker: 'TP-Link', said: ['TL-SG108E'], ports: [80] }, 'switch'],
  ['a Cisco switch', { maker: 'Cisco', model: 'WS-C2960X-24TS-L', ports: [22, 23, 80] }, 'switch'],
  ['an Aruba switch', { maker: 'HPE', said: ['Aruba 2930F-24G-PoE+-4SFP+ Switch'] }, 'switch'],
  ['a Ruckus access point', { maker: 'Ruckus', ports: [22, 443] }, 'access-point'],
  ['a TP-Link access point', { maker: 'TP-Link', said: ['EAP660 HD'] }, 'access-point'],
  ['a Meraki access point', { maker: 'Cisco Meraki', model: 'MR46' }, 'access-point'],
  // In the rack
  ['Synology storage', { maker: 'Synology', model: 'DS920+', names: ['sbc-nas'], offers: ['mdns:_smb._tcp', 'mdns:_http._tcp', 'netbios:computer', 'netbios:files'], ports: [22, 80, 443, 445, 548, 5000, 5001] }, 'storage'],
  ['QNAP storage', { maker: 'QNAP', model: 'TS-251', offers: ['mdns:_qdiscover._tcp'], ports: [8080, 445] }, 'storage'],
  ['TrueNAS on a Supermicro', { maker: 'Supermicro', said: ['TrueNAS - 10.20.0.11'], ports: [22, 80, 443, 445] }, 'storage'],
  ['Proxmox', { maker: 'Supermicro', said: ['sbc-vm1 - Proxmox Virtual Environment', 'pve-api-daemon/3.0'], ports: [22, 8006] }, 'server'],
  ['a virtual machine', { maker: 'QEMU', ports: [22] }, 'server'],
  ['a domain controller', { maker: 'Dell', names: ['BREWERY-DC1'], offers: ['netbios:domain-controller', 'netbios:computer', 'wsd:computer'], ports: [445, 3389] }, 'server'],
  ['a server’s remote control', { maker: 'Dell', said: ['iDRAC9'], ports: [22, 443] }, 'server'],
  ['Home Assistant on a Raspberry Pi', { maker: 'Raspberry Pi', offers: ['mdns:_home-assistant._tcp'], ports: [8123, 22] }, 'server'],
  ['a Hikvision recorder', { maker: 'Hikvision', model: 'DS-7608NI-I2', offers: ['wsd:networkvideotransmitter'], ports: [80, 554] }, 'recorder'],
  ['a Dahua recorder', { maker: 'Dahua', model: 'DHI-NVR4108HS-8P', offers: ['wsd:networkvideotransmitter'], ports: [80, 554] }, 'recorder'],
  ['a UniFi recorder', { maker: 'Ubiquiti', model: 'UNVR', offers: ['ubnt'], ports: [22, 443] }, 'recorder'],
  ['an APC battery backup', { maker: 'APC', said: ['APC | Log On'], ports: [80] }, 'ups'],
  ['an APC power strip', { maker: 'APC', model: 'AP7921B', names: ['rack-pdu-1'], ports: [23, 80] }, 'pdu'],
  ['a Raritan power strip', { maker: 'Raritan', said: ['PX3 PDU'] }, 'pdu'],
  // Cameras and doors
  ['a Dahua camera', { maker: 'Dahua', model: 'IPC-HFW4431R-Z', offers: ['wsd:networkvideotransmitter'], ports: [80, 554] }, 'camera'],
  ['a camera that says nothing', { maker: 'Dahua', ports: [80, 554] }, 'camera'],
  ['an Axis camera', { maker: 'Axis', model: 'M3045-V', offers: ['mdns:_axis-video._tcp'], ports: [80, 554] }, 'camera'],
  ['a Reolink camera', { maker: 'Reolink', ports: [554, 443] }, 'camera'],
  ['a UniFi camera', { maker: 'Ubiquiti', model: 'G5 Bullet' }, 'camera'],
  ['a doorbell in Apple Home', { maker: 'Ring', offers: ['mdns:_hap._tcp', 'hap:18'] }, 'camera'],
  ['a door reader', { maker: 'Paxton', names: ['Dock door reader'] }, 'door'],
  ['a UniFi door hub', { maker: 'Ubiquiti', model: 'UA-Hub' }, 'door'],
  // Office
  ['a Brother printer', { maker: 'Brother', model: 'HL-L2350DW series', offers: ['mdns:_ipp._tcp', 'mdns:_printer._tcp'], ports: [80, 515, 631, 9100] }, 'printer'],
  ['an HP printer', { maker: 'HP', said: ['HP LaserJet Pro M404n'], ports: [80, 443, 9100] }, 'printer'],
  ['a label printer', { maker: 'Zebra', said: ['ZTC ZD421-203dpi ZPL'], ports: [80, 9100] }, 'printer'],
  ['an unknown printer', { ports: [515, 631, 9100] }, 'printer'],
  ['a Yealink phone', { maker: 'Yealink', said: ['Yealink T46U Phone'], ports: [80, 443, 5060] }, 'phone'],
  ['a Cisco desk phone', { maker: 'Cisco', said: ['Cisco IP Phone 8841'], ports: [80] }, 'phone'],
  ['a Windows computer', { maker: 'Dell', names: ['ACCOUNTS-PC'], offers: ['netbios:computer', 'wsd:computer'], ports: [445, 3389] }, 'computer'],
  ['a Windows computer with sharing off', { maker: 'Intel', offers: ['wsd:computer'] }, 'computer'],
  ['a Mac mini', { maker: 'Apple', model: 'Mac mini (Macmini9,1)', offers: ['mdns:_airplay._tcp', 'mdns:_rfb._tcp', 'mdns:_smb._tcp'], ports: [445, 5900] }, 'computer'],
  ['a MacBook', { maker: 'Apple', model: 'MacBook Pro (MacBookPro18,1)', offers: ['mdns:_airplay._tcp', 'mdns:_companion-link._tcp'] }, 'laptop'],
  ['a ThinkPad', { maker: 'LCFC Electronics Technology', names: ['sales-thinkpad'] }, 'laptop'],
  ['a laptop on Wi-Fi', { maker: 'Intel', wifi: true }, 'laptop'],
  ['a Raspberry Pi doing something', { maker: 'Raspberry Pi', ports: [22] }, 'computer'],
  // People’s things
  ['an iPhone', { privateMac: true, names: ['Alex’s iPhone'], ports: [62_078] }, 'mobile'],
  ['a quiet iPhone', { privateMac: true, ports: [62_078] }, 'mobile'],
  ['an Android phone', { privateMac: true, names: ['android-3f2a9c81d04b7e65'] }, 'mobile'],
  ['a Galaxy phone', { privateMac: true, names: ['Galaxy-S24'] }, 'mobile'],
  ['a phone that says nothing at all', { privateMac: true }, 'mobile'],
  // Screens and sound
  ['a Samsung TV', { maker: 'Samsung', model: 'QN55Q80TAFXZA', offers: ['upnp:mediarenderer', 'mdns:_airplay._tcp'], ports: [8080] }, 'tv'],
  ['an LG TV', { maker: 'LG', names: ['[LG] webOS TV UP7750PVB'], offers: ['upnp:mediarenderer', 'mdns:_airplay._tcp', 'mdns:_hap._tcp'] }, 'tv'],
  ['a Chromecast', { maker: 'Google', model: 'Chromecast Ultra', offers: ['mdns:_googlecast._tcp'], ports: [8008, 8009] }, 'tv'],
  ['an Apple TV', { maker: 'Apple', model: 'Apple TV (AppleTV11,1)', offers: ['mdns:_airplay._tcp', 'mdns:_raop._tcp'] }, 'tv'],
  ['an Android TV', { privateMac: true, names: ['Android TV'], offers: ['mdns:_androidtvremote2._tcp', 'mdns:_googlecast._tcp'] }, 'tv'],
  ['a Nintendo Switch', { maker: 'Nintendo', names: ['Nintendo Switch'] }, 'tv'],
  ['a Sonos speaker', { maker: 'Sonos', model: 'Sonos One S18', offers: ['mdns:_sonos._tcp', 'upnp:zoneplayer', 'mdns:_spotify-connect._tcp', 'mdns:_airplay._tcp'] }, 'speaker'],
  ['a HomePod', { maker: 'Apple', model: 'HomePod (AudioAccessory5,1)', offers: ['mdns:_airplay._tcp', 'mdns:_raop._tcp', 'mdns:_hap._tcp'] }, 'speaker'],
  ['a Google speaker', { maker: 'Google', model: 'Google Home Mini', offers: ['mdns:_googlecast._tcp'], ports: [8008, 8009] }, 'speaker'],
  // Around the building
  ['a card terminal', { maker: 'Ingenico' }, 'till'],
  ['a till by name', { maker: 'Samsung', names: ['Till 1'] }, 'till'],
  ['an industrial controller', { maker: 'Rockwell Automation', ports: [80] }, 'controller'],
  ['a room control system', { maker: 'Crestron', ports: [22, 80, 443] }, 'controller'],
  ['a home-made thermometer', { maker: 'Espressif', names: ['Cold store thermometer'], offers: ['mdns:_esphomelib._tcp'] }, 'sensor'],
  ['a home-made something', { maker: 'Espressif' }, 'iot'],
  ['a smart plug', { maker: 'Shelly', model: 'Plus1PM', offers: ['mdns:_shelly._tcp', 'mdns:_http._tcp'], ports: [80] }, 'iot'],
  ['a smart light switch', { maker: 'Tuya', names: ['Smart Switch'] }, 'iot'],
  ['a Hue bridge', { maker: 'Philips Hue', model: 'Philips hue bridge 2015 BSB002', offers: ['mdns:_hue._tcp', 'hap:2', 'upnp:basic'], ports: [80, 443] }, 'iot'],
  ['a solar inverter', { maker: 'Fronius', ports: [80] }, 'iot'],
  // Honest about not knowing
  ['nothing known at all', {}, 'other'],
  ['a chip maker’s name only', { maker: 'Murata' }, 'other'],
  ['a maker of everything', { maker: 'Samsung' }, 'other'],
  ['network gear that won’t say which kind', { maker: 'Ubiquiti', ports: [22] }, 'other'],
  ['an Apple something', { maker: 'Apple', offers: ['mdns:_companion-link._tcp'] }, 'other'],
  ['a designer’s laptop whose name looks like a model number', { maker: 'Intel', names: ['ux-7'] }, 'other'],
  ['a web page and nothing else', { ports: [80], said: ['Login'] }, 'other'],
  ['file sharing and nothing else', { ports: [445] }, 'other'],
];

describe('deciding what a device is', () => {
  for (const [title, evidence, kind] of CASES) {
    it(`${title}: ${kind}`, () => {
      const v = decide(evidence);
      expect([v.kind, v.because]).toEqual([kind, v.because]);
      if (kind === 'other') expect(v.confidence).toBeLessThan(0.3);
      else { expect(v.confidence).toBeGreaterThanOrEqual(0.4); expect(v.because.length).toBeGreaterThan(0); }
    });
  }
  it('has a good number of examples', () => expect(CASES.length).toBeGreaterThanOrEqual(60));

  it('gives its reasons in plain words, strongest first', () => {
    expect(decide({ maker: 'Dahua', model: 'IPC-HFW4431R-Z', offers: ['wsd:networkvideotransmitter'], ports: [554] }).because).toEqual([
      'Its model is IPC-HFW4431R-Z', 'Made by Dahua, who make cameras and camera recorders', 'It speaks the language of security cameras (ONVIF)', 'It serves live video',
    ]);
    expect(decide({ gateway: true }).because).toEqual(['It is this network’s way out']);
    expect(decide({ maker: 'Brother', ports: [80, 9100], offers: ['mdns:_ipp._tcp'] }).because).toContain('It offers printing');
  });
  it('doesn’t explain a storage box by how much it is like a computer, unless there is little else to say', () => {
    const nas = decide({ maker: 'Synology', names: ['sbc-nas'], said: ['sbc-nas - Synology DiskStation'], ports: [445, 548], offers: ['netbios:computer'] });
    expect(nas.kind).toBe('storage');
    expect(nas.because.filter((b) => /Windows/.test(b))).toEqual([]);
    expect(nas.because.length).toBeGreaterThanOrEqual(3);
    expect(decide({ maker: 'Dell', names: ['sbc-files'], ports: [445], offers: ['netbios:computer'] }).because.length).toBeGreaterThan(1);
  });
  it('is surer the more the clues agree, and less sure when they don’t', () => {
    const [weak, strong, mixed] = [decide({ maker: 'Brother' }), decide({ maker: 'Brother', ports: [9100, 515], offers: ['mdns:_ipp._tcp'] }), decide({ maker: 'Brother', ports: [554], offers: ['wsd:networkvideotransmitter'] })].map((v) => v.confidence);
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeGreaterThan(0.8);
    expect(mixed).toBeLessThan(0.7);
  });
  it('believes what a switch or console says over its own guess', () => {
    expect(decide({ maker: 'Espressif', told: [{ kind: 'camera', because: 'The UniFi console says it is a camera' }] })).toMatchObject({ kind: 'camera', because: ['The UniFi console says it is a camera'] });
  });
  it('doesn’t weigh what the equipment library knows about a model against its own guesses', () => {
    // A UniFi gateway has a firewall in it, so that is how it is written down. What it does for the network still counts as a reason.
    expect(decide({ known: 'firewall', gateway: true, maker: 'Ubiquiti', model: 'UDM-Pro', offers: ['ubnt'], ports: [22, 80, 443], said: ['UniFi OS'] }))
      .toMatchObject({ kind: 'firewall', because: ['Its model is UDM-Pro', 'It is this network’s way out'] });
    // A big switch often leads to the other networks too, and says so. It is still a switch.
    const told = [{ kind: 'router' as const, because: 'It announces itself as a router' }];
    expect(decide({ known: 'switch', gateway: true, maker: 'Cisco', model: 'C9300-24P', told })).toMatchObject({ kind: 'switch', because: ['Its model is C9300-24P', expect.any(String)] });
    expect(decide({ known: 'switch', gateway: true, shared: 'VRRP', maker: 'Sample', model: 'S-1', told })).toMatchObject({ kind: 'switch', because: ['Its model is S-1'] });
    expect(decide({ known: 'switch', gateway: true, shared: 'VRRP', maker: 'Sample', model: 'S-1', told }).confidence).toBeGreaterThan(0.95);
  });
  it('is not slowed down by long hostile text', () => {
    const start = performance.now();
    decide({ said: Array.from({ length: 80 }, (_, i) => `${'a-_. '.repeat(30)}${i}`), names: ['x'.repeat(200), '- '.repeat(100)] });
    expect(performance.now() - start).toBeLessThan(300);
  });
});
