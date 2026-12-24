// Ordinary things from homes and offices, with what they really send, read the way a scan reads it. Whoever changes a
// rule sees here what else it changes.
import { describe, expect, it } from 'vitest';
import type { DeviceKind, Host } from '../../shared/schema.ts';
import { type Clue, clue } from '../names/clues.ts';
import { mdnsNotes } from '../names/mdns.ts';
import { readNetbios } from '../names/netbios.ts';
import { readDescription, readUpnp } from '../names/upnp.ts';
import { readWsd, readWsdDetails } from '../names/wsd.ts';
import { type Description, announced, mdnsReply, netbiosReply, upnpDescription, upnpReply, wsdDescription, wsdReply } from '../net/testing/packets.ts';
import { describe as put } from './describe.ts';
import { systemFromGreeting } from './doors.ts';
import { readPage } from './web.ts';

type Says = {
  /** Who made its network adapter. */
  maker?: string;
  /** It invented its own hardware address. */
  madeUp?: true;
  gateway?: true;
  dns?: string;
  netbios?: string;
  mdns?: [type: string, label: string, ...text: string[]][];
  upnp?: Description;
  /** The program that answers UPnP. */
  server?: string;
  wsd?: { types: string; scopes?: string; computer?: string };
  /** Web pages, by door. */
  web?: Record<number, { title?: string; server?: string; realm?: string; certificate?: string }>;
  /** What it says to anyone who wants to log in from afar. */
  ssh?: string;
  /** Doors with nothing to read behind them. */
  open?: number[];
};

const IP = '10.20.0.9';

function look(d: Says): Host {
  const notes = mdnsNotes();
  for (const [type, label, ...text] of d.mdns ?? []) notes.read(IP, mdnsReply(...announced({ type, label, host: 'device.local', ip: IP, port: 80, text })));
  const door = (port: number, said = ''): Clue => clue(IP, 'web', { services: [{ port, proto: 'tcp', name: 'Door', detail: '' }], said: [said], system: systemFromGreeting(said) });
  const clues = [
    d.dns && clue(IP, 'dns', { name: d.dns }), d.netbios && readNetbios(IP, netbiosReply([[d.netbios, 0], ['WORKGROUP', 0, true], [d.netbios, 0x20]])),
    d.upnp && readUpnp(IP, upnpReply(`http://${IP}/`, d.server))?.clue, d.upnp && readDescription(IP, { ip: IP, port: 80, secure: false }, upnpDescription(d.upnp)),
    d.wsd && readWsd(IP, wsdReply(d.wsd.types, '', d.wsd.scopes))?.clue, d.wsd && readWsdDetails(IP, wsdDescription({ computer: d.wsd.computer })), ...notes.clues(new Set([IP])),
    ...Object.entries(d.web ?? {}).map(([port, { title, server = '', realm, certificate }]) => readPage(IP, Number(port), false, {
      status: 200, headers: { server, ...(realm && { 'www-authenticate': `Basic realm="${realm}"` }) }, body: `<html><head><title>${title ?? ''}</title></head></html>`, certificate: certificate ? [certificate] : [],
    })),
    d.ssh && door(22, d.ssh), ...(d.open ?? []).map((p) => door(p)),
  ].filter((c) => c != null && c !== '');
  return put({ mac: d.madeUp ? '02:00:5e:00:53:09' : '00:00:5e:00:53:09', ips: [IP], rtt: 1, maker: d.maker ?? '', gateway: d.gateway ?? false, shared: '', self: false, machine: '', wifiVia: '', told: [], online: true, clues }, '2026-01-01T00:00:00.000Z');
}

const cast = (model: string, name: string): [string, string, ...string[]] => ['_googlecast._tcp', `${model.replaceAll(' ', '-')}-00005e00530900000000000000000000`, `md=${model}`, `fn=${name}`, 've=05', 'ca=199172'];
const CASTS = [8008, 8009];
const DEBIAN = 'SSH-2.0-OpenSSH_9.2p1 Debian-2+deb12u2';

/** `made` is the maker and the model. A device nobody can be sure about is 'other', which beats a wrong guess. */
const DEVICES: [what: string, kind: DeviceKind, name: string, made: string, says: Says][] = [
  // Speakers, screens and consoles
  ['a Sonos One', 'speaker', 'Kitchen', 'Sonos One S18', {
    maker: 'Sonos', upnp: { deviceType: 'ZonePlayer', friendlyName: '10.20.0.9 - Sonos One - RINCON_00005E00530901400', manufacturer: 'Sonos, Inc.', modelName: 'Sonos One', modelNumber: 'S18', roomName: 'Kitchen' },
    mdns: [['_sonos._tcp', 'RINCON_00005E00530901400@Kitchen'], ['_airplay._tcp', 'Kitchen', 'model=One'], ['_spotify-connect._tcp', 'sonosRINCON_00005E00530901400']],
  }],
  ['a Chromecast', 'tv', 'Lounge TV', 'Google Chromecast', { maker: 'Google', mdns: [cast('Chromecast', 'Lounge TV')], open: CASTS }],
  ['a Chromecast for a stereo', 'speaker', 'Hi-fi', 'Google Chromecast Audio', { maker: 'Google', mdns: [cast('Chromecast Audio', 'Hi-fi')], open: CASTS }],
  ['a Google speaker', 'speaker', 'Kitchen', 'Google Home Mini', { maker: 'Google', mdns: [cast('Google Home Mini', 'Kitchen')], open: CASTS }],
  ['a Google speaker that leads a group', 'speaker', 'Kitchen', 'Google Home Mini', { maker: 'Google', mdns: [cast('Google Cast Group', 'Whole house'), cast('Google Home Mini', 'Kitchen')], open: CASTS }],
  ['a Google display', 'speaker', 'Bedroom', 'Google Nest Hub', { maker: 'Google', mdns: [cast('Google Nest Hub', 'Bedroom')], open: CASTS }],
  ['a Google TV box', 'tv', 'Lounge', 'Google TV Streamer', { maker: 'Google', mdns: [cast('Google TV Streamer', 'Lounge'), ['_androidtvremote2._tcp', 'Lounge']], open: CASTS }],
  ['an Echo', 'speaker', 'Kitchen Echo', 'Amazon', { maker: 'Amazon', mdns: [['_amzn-wplay._tcp', 'amzn.dmgr:00005E:005309:1', 's=0', 'n=Kitchen Echo'], ['_spotify-connect._tcp', 'amzn-sc-0', 'CPath=/spotifyConnect']] }],
  ['an Echo that only plays Spotify', 'speaker', '', 'Amazon', { maker: 'Amazon', mdns: [['_spotify-connect._tcp', 'amzn-sc-0', 'CPath=/spotifyConnect']] }],
  ['a Fire TV stick', 'tv', 'Lounge Fire TV', 'Amazon', { maker: 'Amazon', mdns: [['_amzn-wplay._tcp', 'amzn.dmgr:00005E:005309:1', 's=0', 'n=Lounge Fire TV']] }],
  ['something of Amazon’s that won’t say what', 'other', 'Study', 'Amazon', { maker: 'Amazon', mdns: [['_amzn-wplay._tcp', 'amzn.dmgr:00005E:005309:1', 's=0', 'n=Study']] }],
  ['an Apple TV', 'tv', 'Lounge', 'Apple TV (AppleTV11,1)', { maker: 'Apple', mdns: [['_airplay._tcp', 'Lounge', 'model=AppleTV11,1', 'osvers=18.1'], ['_raop._tcp', '00005E005309@Lounge', 'am=AppleTV11,1'], ['_companion-link._tcp', 'Lounge', 'rpMd=AppleTV11,1'], ['_mediaremotetv._tcp', 'Lounge']] }],
  ['a HomePod', 'speaker', 'Kitchen', 'Apple HomePod (AudioAccessory5,1)', { maker: 'Apple', mdns: [['_airplay._tcp', 'Kitchen', 'model=AudioAccessory5,1', 'osvers=18.1'], ['_raop._tcp', '00005E005309@Kitchen', 'am=AudioAccessory5,1']] }],
  ['a Samsung TV', 'tv', '[TV] Samsung 7 Series (55)', 'Samsung UE55NU7100', { maker: 'Samsung', upnp: { deviceType: 'MediaRenderer', friendlyName: '[TV] Samsung 7 Series (55)', manufacturer: 'Samsung Electronics', modelName: 'UE55NU7100' }, mdns: [['_airplay._tcp', '[TV] Samsung 7 Series (55)', 'model=NU7100', 'manufacturer=Samsung']] }],
  ['a Samsung soundbar', 'speaker', 'Soundbar Q800', 'Samsung HW-Q800B', { maker: 'Samsung', upnp: { deviceType: 'MediaRenderer', friendlyName: '[AV] Samsung Soundbar Q800', manufacturer: 'Samsung Electronics', modelName: 'HW-Q800B' }, mdns: [['_airplay._tcp', 'Soundbar Q800', 'model=HW-Q800B'], ['_raop._tcp', '0@Soundbar Q800', 'am=HW-Q800B']] }],
  ['an LG TV', 'tv', '[LG] webOS TV OLED55C9PLA', 'LG Smart TV', { maker: 'LG', server: 'WebOS/4.1.0 UPnP/1.0', upnp: { deviceType: 'MediaRenderer', friendlyName: '[LG] webOS TV OLED55C9PLA', manufacturer: 'LG Electronics.', modelName: 'LG Smart TV' } }],
  ['a Humax TV box', 'tv', 'HUMAX HDR-FOX T2', 'Humax HDR-FOX T2', { maker: 'Humax', upnp: { deviceType: 'MediaRenderer', friendlyName: 'HUMAX HDR-FOX T2', manufacturer: 'HUMAX', modelName: 'HDR-FOX T2' } }],
  ['an Epson projector', 'tv', '', 'Epson', { maker: 'Epson', web: { 80: { title: 'EPSON Web Control' } } }],
  ['an Xbox One', 'tv', 'XboxOne', 'Microsoft', { maker: 'Microsoft', dns: 'XboxOne.lan' }],
  ['an Xbox', 'tv', 'XBOX', 'Microsoft', { maker: 'Microsoft', dns: 'XBOX.lan' }],
  ['a PlayStation', 'tv', 'PS5-005309', 'Sony', { maker: 'Sony', dns: 'PS5-005309.lan' }],
  ['a Nintendo Switch', 'tv', '', 'Nintendo', { maker: 'Nintendo' }],

  // Phones and computers
  ['an iPhone', 'mobile', 'Alex’s iPhone', '', { madeUp: true, mdns: [['_companion-link._tcp', 'Alex’s iPhone', 'rpAD=x', 'rpVr=600.1']], open: [62_078] }],
  ['a phone that others can share their screen with', 'mobile', '', '', { madeUp: true, open: [5000] }],
  ['a phone that shares a page', 'mobile', '', '', { madeUp: true, web: { 80: {} }, open: [62_078] }],
  ['a phone with nothing open', 'mobile', '', '', { madeUp: true }],
  ['a MacBook', 'laptop', 'Alex’s MacBook Air', 'Apple Mac (Mac14,2)', { maker: 'Apple', mdns: [['_airplay._tcp', 'Alex’s MacBook Air', 'model=Mac14,2', 'osvers=15.1'], ['_companion-link._tcp', 'Alex’s MacBook Air', 'rpMd=Mac14,2'], ['_smb._tcp', 'Alex’s MacBook Air']], open: [445] }],
  ['a Mac with a name of its own', 'computer', 'Falcon', 'Apple Mac (Mac14,2)', { maker: 'Apple', mdns: [['_airplay._tcp', 'Falcon', 'model=Mac14,2', 'osvers=15.1'], ['_raop._tcp', '00005E005309@Falcon', 'am=Mac14,2']] }],
  ['an iMac', 'computer', 'Front desk', 'Apple iMac (iMac21,1)', { maker: 'Apple', mdns: [['_airplay._tcp', 'Front desk', 'model=iMac21,1', 'osvers=15.1'], ['_rfb._tcp', 'Front desk']], open: [22, 5900] }],
  ['a Windows computer', 'computer', 'DESKTOP-1A2B3C4', 'Gigabyte', { maker: 'Gigabyte', netbios: 'DESKTOP-1A2B3C4', wsd: { types: 'wsdp:Device pub:Computer', computer: 'DESKTOP-1A2B3C4' }, open: [445] }],
  ['a Windows server', 'computer', 'HV01', 'Dell', { maker: 'Dell', netbios: 'HV01', open: [445, 3389] }],
  ['a computer that shares its printer', 'computer', 'front-desk', 'Dell', { maker: 'Dell', mdns: [['_ipp._tcp', 'Office printer @ front-desk', 'rp=printers/Office', 'ty=Brother HL-L2350DW series', 'usb_MFG=Brother']], open: [22, 631] }],
  ['a Raspberry Pi', 'computer', 'raspberrypi', 'Raspberry Pi', { maker: 'Raspberry Pi', mdns: [['_workstation._tcp', 'raspberrypi [00:00:5e:00:53:09]']], ssh: DEBIAN }],

  // Storage and servers
  ['Synology storage', 'storage', 'files', 'Synology DS920+', { maker: 'Synology', mdns: [['_http._tcp', 'files', 'vendor=Synology', 'model=DS920+', 'version_major=7', 'version_minor=2'], ['_smb._tcp', 'files'], ['_device-info._tcp', 'files', 'model=Xserve']], web: { 5000: { title: 'files - Synology DiskStation' } }, open: [22, 445] }],
  ['QNAP storage', 'storage', 'NAS005309', 'QNAP TS-253D', { maker: 'QNAP', mdns: [['_qdiscover._tcp', 'NAS005309', 'accessType=http,accessPort=8080,model=TS-X53D,displayModel=TS-253D,fwVer=5.1.0'], ['_smb._tcp', 'NAS005309']], web: { 8080: { title: 'NAS005309' } } }],
  ['TrueNAS', 'storage', 'truenas', 'Supermicro', { maker: 'Supermicro', mdns: [['_smb._tcp', 'truenas'], ['_device-info._tcp', 'truenas', 'model=MacPro7,1@ECOLOR=226,226,224'], ['_http._tcp', 'truenas'], ['_adisk._tcp', 'truenas', 'sys=waMa=0', 'dk0=adVN=backups,adVF=0x82']], web: { 80: { title: 'TrueNAS' }, 443: { title: 'TrueNAS', certificate: 'localhost' } }, open: [445], ssh: DEBIAN }],
  ['TrueNAS on a computer', 'storage', 'tank', 'Intel', { maker: 'Intel', mdns: [['_smb._tcp', 'tank'], ['_device-info._tcp', 'tank', 'model=MacPro7,1@ECOLOR=226,226,224']], web: { 80: { title: 'TrueNAS - 10.20.0.9' } }, open: [445] }],
  ['Unraid', 'storage', 'Tower', 'ASRock', { maker: 'ASRock', netbios: 'TOWER', mdns: [['_smb._tcp', 'Tower'], ['_device-info._tcp', 'Tower', 'model=Xserve'], ['_http._tcp', 'Tower']], web: { 80: { title: 'Tower/Login', server: 'nginx' } }, open: [445] }],
  ['Unraid that only shows its web page', 'storage', 'Tower', 'ASRock', { maker: 'ASRock', web: { 80: { title: 'Tower/Login', server: 'nginx' } }, open: [445] }],
  ['a Buffalo TeraStation', 'storage', '', 'Buffalo', { maker: 'Buffalo', web: { 80: { title: 'TeraStation' } }, open: [445] }],
  ['Proxmox', 'server', 'pve', 'Intel', { maker: 'Intel', web: { 8006: { title: 'pve - Proxmox Virtual Environment', server: 'pve-api-daemon/3.0', certificate: 'pve.home' } }, ssh: DEBIAN }],
  ['ESXi', 'server', '', 'Dell', { maker: 'Dell', web: { 80: { title: 'VMware ESXi' }, 443: { title: '" + ID_EESX_Welcome + "', certificate: 'localhost.localdomain' } } }],
  ['Home Assistant', 'server', 'Home Assistant', 'Raspberry Pi', { maker: 'Raspberry Pi', mdns: [['_home-assistant._tcp', 'Home', 'version=2026.6.1'], ['_hap._tcp', 'HASS Bridge 215A', 'md=HASS Bridge', 'ci=2'], ['_hap._tcp', 'Lounge TV 3C4D', 'md=Lounge TV', 'ci=31']], web: { 8123: { title: 'Home Assistant' } } }],
  ['Homebridge', 'server', 'homebridge', 'Raspberry Pi', { maker: 'Raspberry Pi', dns: 'homebridge.lan', mdns: [['_hap._tcp', 'Homebridge 1A2B', 'md=homebridge', 'ci=2'], ['_hap._tcp', 'Porch 3C4D', 'md=Porch', 'ci=17']], ssh: DEBIAN }],
  ['a container with a website', 'other', '', '', { madeUp: true, web: { 80: { title: 'Welcome to nginx!', server: 'nginx/1.25.3' } } }],
  ['a container with a program people use', 'other', 'Paperless-ngx', '', { madeUp: true, web: { 80: { title: 'Paperless-ngx sign in', server: 'nginx' } }, ssh: DEBIAN }],
  ['a container with a database', 'other', '', '', { madeUp: true, ssh: DEBIAN }],
  ['a phone system from Grandstream', 'server', 'UCM6302', 'Grandstream', { maker: 'Grandstream', web: { 443: { title: 'UCM6302' } }, open: [5060] }],

  // Printers and scanners
  ['an HP printer', 'printer', 'HP LaserJet Pro M404n', 'HP LaserJet Pro M404n', { maker: 'HP', mdns: [['_ipp._tcp', 'HP LaserJet Pro M404n [005309]', 'ty=HP LaserJet Pro M404n', 'usb_MFG=HP', 'usb_MDL=HP LaserJet Pro M404n']], web: { 80: { title: 'HP LaserJet Pro M404n   10.20.0.9' } }, open: [515, 631, 9100] }],
  ['a Canon printer', 'printer', 'Canon TS8300 series', 'Canon TS8300 series', { maker: 'Canon', mdns: [['_ipp._tcp', 'Canon TS8300 series', 'ty=Canon TS8300 series', 'usb_MFG=Canon']], open: [515, 631] }],
  ['an Epson printer', 'printer', 'EPSON ET-2850 Series', 'Epson ET-2850 Series', { maker: 'Epson', mdns: [['_ipp._tcp', 'EPSON ET-2850 Series', 'ty=EPSON ET-2850 Series', 'usb_MFG=EPSON']], open: [515, 631, 9100] }],
  ['an Epson receipt printer', 'printer', '', 'Epson', { maker: 'Epson', open: [9100] }],
  ['a Canon copier', 'printer', '', 'Canon', { maker: 'Canon', web: { 80: { title: 'Remote UI: Login Page' } } }],
  ['something quiet from Epson', 'other', '', 'Epson', { maker: 'Epson' }],
  ['a Zebra label printer', 'printer', '', 'Zebra', { maker: 'Zebra', open: [9100] }],
  ['a Zebra handheld scanner', 'other', '', 'Zebra', { maker: 'Zebra' }],

  // Cameras, doors and the building
  ['a Hikvision camera', 'camera', '', 'Hikvision DS-2CD2143G0-I', { maker: 'Hikvision', wsd: { types: 'dn:NetworkVideoTransmitter tds:Device', scopes: 'onvif://www.onvif.org/type/video_encoder onvif://www.onvif.org/name/HIKVISION%20DS-2CD2143G0-I onvif://www.onvif.org/hardware/DS-2CD2143G0-I onvif://www.onvif.org/location/city/hangzhou' }, web: { 80: { title: 'index' } }, open: [554] }],
  ['a Reolink camera', 'camera', '', 'Reolink IPC-BO', { maker: 'Reolink', wsd: { types: 'dn:NetworkVideoTransmitter', scopes: 'onvif://www.onvif.org/name/IPC-BO onvif://www.onvif.org/hardware/IPC-BO' }, web: { 443: { title: 'Reolink' } }, open: [554] }],
  ['a Dahua recorder', 'recorder', '', 'Dahua DHI-NVR4108-8P', { maker: 'Dahua', upnp: { friendlyName: 'NVR', manufacturer: 'Dahua', modelName: 'DHI-NVR4108-8P' }, web: { 80: { title: 'WEB SERVICE' } }, open: [554] }],
  ['a Ring chime', 'other', '', 'Ring', { maker: 'Ring' }],
  ['an Axis camera', 'camera', '', 'Axis P3245-LV', { maker: 'Axis', web: { 80: { title: 'AXIS P3245-LV Network Camera' } } }],
  ['an Axis door controller', 'door', '', 'Axis A1001', { maker: 'Axis', web: { 80: { title: 'AXIS A1001' } } }],
  ['a Siemens controller', 'controller', 'S7-1200 station', 'Siemens', { maker: 'Siemens', web: { 80: { title: 'S7-1200 station' } } }],
  ['a Square terminal', 'till', '', 'Square', { maker: 'Square' }],

  // The network and its power
  ['a FRITZ!Box', 'router', 'FRITZ!Box 7590', 'AVM FRITZ!Box 7590', { maker: 'AVM', gateway: true, upnp: { deviceType: 'InternetGatewayDevice', friendlyName: 'FRITZ!Box 7590', manufacturer: 'AVM Berlin', modelName: 'FRITZ!Box 7590' }, web: { 80: { title: 'FRITZ!Box' } } }],
  ['a FRITZ!Repeater', 'access-point', 'FRITZ!Repeater 2400', 'AVM FRITZ!Repeater 2400', { maker: 'AVM', upnp: { friendlyName: 'FRITZ!Repeater 2400', manufacturer: 'AVM Berlin', modelName: 'FRITZ!Repeater 2400' }, web: { 80: { title: 'FRITZ!Repeater' } } }],
  ['a Netgear router', 'router', 'R7000 (Gateway)', 'Netgear R7000', { maker: 'Netgear', gateway: true, upnp: { deviceType: 'InternetGatewayDevice', friendlyName: 'R7000 (Gateway)', manufacturer: 'NETGEAR, Inc.', modelName: 'R7000' }, web: { 80: { realm: 'NETGEAR R7000' } } }],
  ['a TP-Link mesh box', 'router', '', 'TP-Link', { maker: 'TP-Link', web: { 80: { title: 'Deco' } } }],
  ['a Google mesh box', 'router', 'Hall', 'Google Nest Wifi point', { maker: 'Google', mdns: [cast('Nest Wifi point', 'Hall')], open: CASTS }],
  ['a MikroTik router', 'router', '', 'MikroTik', { maker: 'MikroTik', web: { 80: { title: 'RouterOS' } }, ssh: 'SSH-2.0-ROSSSH' }],
  ['a Hitron internet box behind another router', 'router', '', 'Hitron Technologies', { maker: 'Hitron Technologies', web: { 80: { title: 'Login' } } }],
  ['something of ZTE’s with a login', 'other', '', 'ZTE', { maker: 'ZTE', web: { 80: { title: 'Anmeldung' } } }],
  ['a Buffalo router', 'router', '', 'Buffalo', { maker: 'Buffalo', web: { 80: { title: 'AirStation' } } }],
  ['an Asus router used as an access point', 'other', '', 'ASUS', { maker: 'ASUS', web: { 80: { title: 'ASUS Login' } } }],
  ['pfSense', 'firewall', 'pfSense', 'Intel', { maker: 'Intel', gateway: true, web: { 443: { title: 'pfSense - Login', certificate: 'pfSense-005309' } } }],
  ['OPNsense', 'firewall', 'OPNsense', 'Intel', { maker: 'Intel', gateway: true, web: { 443: { title: 'Login | OPNsense' } } }],
  ['a FortiGate', 'firewall', '', 'Fortinet', { maker: 'Fortinet', gateway: true, web: { 443: { title: 'FortiGate', certificate: 'FGT60F' } } }],
  ['a FortiGate with a blank login page', 'firewall', '', 'Fortinet', { maker: 'Fortinet', gateway: true, web: { 443: {} } }],
  ['a FortiGate that is not the way out', 'firewall', '', 'Fortinet', { maker: 'Fortinet', web: { 443: { certificate: 'FGT60F0000005309' } } }],
  ['a FortiAP', 'other', '', 'Fortinet', { maker: 'Fortinet' }],
  ['a FortiSwitch', 'other', '', 'Fortinet', { maker: 'Fortinet', web: { 443: {} }, ssh: 'SSH-2.0-1hs5C0' }],
  ['a FortiSwitch that says so', 'switch', '', 'Fortinet', { maker: 'Fortinet', web: { 443: { title: 'FortiSwitch' } } }],
  ['a Cisco something', 'other', '', 'Cisco', { maker: 'Cisco', ssh: 'SSH-2.0-Cisco-1.25', web: { 80: { realm: 'level_15_access' } } }],
  ['a TP-Link access point', 'access-point', 'EAP225', 'TP-Link', { maker: 'TP-Link', web: { 443: { title: 'EAP225', certificate: 'TP-Link' } }, ssh: 'SSH-2.0-dropbear_2016.74' }],
  ['a TP-Link something', 'other', '', 'TP-Link', { maker: 'TP-Link', web: { 443: { title: 'Omada', certificate: 'TP-Link' } }, ssh: 'SSH-2.0-dropbear_2016.74' }],
  ['a Grandstream access point', 'access-point', 'GWN7660', 'Grandstream', { maker: 'Grandstream', web: { 443: { title: 'GWN7660' } } }],
  ['a Ruckus access point', 'access-point', '', 'Ruckus', { maker: 'Ruckus', web: { 443: { title: 'Unleashed Login' } } }],
  ['an Aruba access point', 'access-point', '', 'HPE', { maker: 'HPE', web: { 443: { title: 'Aruba Instant', certificate: 'securelogin.arubanetworks.com' } } }],
  ['a Yealink phone', 'phone', '', 'Yealink T46U', { maker: 'Yealink', web: { 443: { title: 'Yealink T46U Phone' } }, open: [5060] }],
  ['a Polycom phone', 'phone', '', 'Poly', { maker: 'Poly', web: { 80: { title: 'Polycom - Configuration Utility', server: 'Polycom SoundPoint IP Telephone HTTPd' } } }],
  ['an APC battery backup', 'ups', '', 'APC', { maker: 'APC', web: { 80: { title: 'APC | Log On' } }, ssh: 'SSH-2.0-cryptlib' }],
  ['an Eaton battery backup', 'ups', 'UPS-1', 'Eaton', { maker: 'Eaton', dns: 'UPS-1.brewery.example' }],
  ['an Eaton battery backup that gives its model', 'ups', '', 'Eaton 9PX 1500i', { maker: 'Eaton', web: { 443: { title: 'Eaton 9PX 1500i' } } }],
  ['a Tripp Lite battery backup', 'ups', '', 'Tripp Lite', { maker: 'Tripp Lite', web: { 80: { title: 'Tripp Lite UPS' } } }],
  ['a Raritan power strip', 'pdu', '', 'Raritan', { maker: 'Raritan', web: { 443: { title: 'Raritan PDU' } } }],
  ['a Raritan remote console', 'other', '', 'Raritan', { maker: 'Raritan', web: { 443: { title: 'Raritan' } } }],
  ['something of Schneider’s with a login', 'other', '', 'Schneider Electric', { maker: 'Schneider Electric', web: { 443: { title: 'Schneider Electric | Log On' } } }],

  // Smart home
  ['a Hue bridge', 'iot', 'Hue Bridge - 005309', 'Philips Hue bridge 2015 BSB002', {
    maker: 'Philips Hue', upnp: { deviceType: 'Basic', friendlyName: 'Hue Bridge (10.20.0.9)', manufacturer: 'Signify', modelName: 'Philips hue bridge 2015', modelNumber: 'BSB002' },
    mdns: [['_hue._tcp', 'Hue Bridge - 005309', 'bridgeid=00005efffe005309', 'modelid=BSB002'], ['_hap._tcp', 'Hue Bridge - 005309', 'md=BSB002', 'ci=2']], web: { 80: { title: 'hue personal wireless lighting' } },
  }],
  ['a heating bridge', 'iot', 'Heating bridge', 'Murata IB01', { maker: 'Murata', mdns: [['_hap._tcp', 'Heating bridge', 'md=IB01', 'ci=2']] }],
  ['a Shelly switch', 'iot', 'shellyplus1-00005e005309', 'Shelly Plus1', { maker: 'Espressif', mdns: [['_shelly._tcp', 'shellyplus1-00005e005309', 'gen=2', 'app=Plus1'], ['_http._tcp', 'shellyplus1-00005e005309', 'gen=2']], web: { 80: { title: 'Shelly Web UI' } } }],
  ['a Tasmota plug', 'iot', 'tasmota-005309-0809', 'Espressif', { maker: 'Espressif', mdns: [['_http._tcp', 'tasmota-005309-0809', 'devicetype=tasmota']], web: { 80: { title: 'Tasmota - Main Menu', server: 'Tasmota/13.4.0 (ESP8266EX)' } } }],
  ['a Tasmota plug with a name', 'iot', 'Kitchen lamp', 'Espressif', { maker: 'Espressif', web: { 80: { title: 'Kitchen lamp - Main Menu', server: 'Tasmota/13.4.0 (ESP8266EX)' } } }],
  ['an ESPHome sensor', 'sensor', 'Hall sensor', 'Espressif', { maker: 'Espressif', mdns: [['_esphomelib._tcp', 'hall-sensor', 'friendly_name=Hall sensor', 'version=2026.6.0', 'platform=ESP32']] }],
  ['a Nest thermostat', 'iot', '', 'Google Nest', { maker: 'Google Nest' }],
  ['a robot vacuum', 'iot', '', 'Roborock roborock-vacuum-s5', { maker: 'Roborock', mdns: [['_miio._udp', 'roborock-vacuum-s5_miio005309']] }],
  ['a Fronius inverter', 'iot', 'Fronius Datamanager', 'Fronius', { maker: 'Fronius', web: { 80: { title: 'Fronius Datamanager' } } }],
  ['an Enphase gateway', 'iot', 'envoy', 'Enphase', { maker: 'Enphase', mdns: [['_enphase-envoy._tcp', 'envoy', 'serialnum=1', 'protovers=7.0']], web: { 80: { title: 'Enphase Envoy' } } }],
  ['a Tesla charger', 'iot', 'TeslaWallConnector_005309', 'Tesla', { maker: 'Tesla', dns: 'TeslaWallConnector_005309.lan' }],
];

describe('ordinary things, by what they say', () => {
  for (const [what, kind, name, made, says] of DEVICES) it(`${what}: ${kind}`, () => {
    const h = look(says);
    expect({ kind: h.kind, name: h.name, made: `${h.maker} ${h.model}`.trim() }, h.because.join('; ')).toEqual({ kind, name, made });
  });
});
