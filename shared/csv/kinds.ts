// What kind of thing a device is, going by what somebody wrote.
import type { DeviceKind } from '../schema.ts';
import { DEVICE_KINDS } from '../words.ts';
import { key } from './rules.ts';

const KIND_WORDS: Partial<Record<DeviceKind, string>> = {
  switch: 'switch sw', 'patch-panel': 'pp patch panel', 'access-point': 'ap wap wifi', firewall: 'firewall fw fortigate', router: 'router rtr gateway gw', modem: 'modem nbn ntd ont cpe',
  server: 'server srv vm vmhost esx esxi hypervisor proxmox pve', storage: 'storage nas san', recorder: 'recorder nvr dvr', ups: 'ups battery', pdu: 'pdu', camera: 'camera cam cctv ptz', phone: 'phone voip handset',
  printer: 'printer mfp copier', computer: 'computer pc desktop workstation imac', laptop: 'laptop notebook macbook', mobile: 'tablet ipad iphone', tv: 'tv telly television screen display signage projector chromecast',
  speaker: 'speaker speakers sonos music amplifier', till: 'till pos eftpos register', controller: 'controller plc bms', sensor: 'sensor thermometer probe', door: 'door reader intercom doorbell',
};
const KIND_OF = new Map(Object.entries(KIND_WORDS).flatMap(([kind, words]) => words.split(' ').map((w) => [w, kind as DeviceKind])));

/** What a device probably is, going by its name. The last telling word wins: a 'Door camera' is a camera. But not 'server' in 'Server room'. */
export function guessKind(name: string): DeviceKind {
  const words = name.toLowerCase().replace(/access point/g, 'ap').replace(/wi-?fi/g, 'wifi').replace(/power (strip|board|rail)/g, 'pdu').replace(/(internet|fibre|fiber) box/g, 'modem')
    .replace(/([a-z])(\d)/g, '$1 $2').split(/[^a-z0-9]+/);
  return words.reduce<DeviceKind>((kind, w, i) => (/^(room|cupboard|closet|rack|cabinet)$/.test(words[i + 1]) ? kind : KIND_OF.get(w) ?? kind), 'other');
}

/** Words for a kind that a guess would miss or get wrong, as other programs and inventories write them. */
const ALSO: Partial<Record<DeviceKind, string>> = {
  modem: 'ISP box, Fibre box, Fiber box, Network terminator', router: 'Internet gateway', firewall: 'Security gateway, Security appliance, UTM', 'patch-panel': 'Panel, Patch bay',
  'access-point': 'Access point, Wireless access point, Wireless AP, UAP', server: 'Virtual machine, Virtual server, Host, Blade', storage: 'File server, Network storage, Disk array', recorder: 'Video recorder, Network video recorder',
  ups: 'Uninterruptible power supply', pdu: 'Power distribution unit, Power board, Power rail', phone: 'Telephone, IP phone, VoIP, VoIP phone, Desk phone', printer: 'Scanner, Multifunction, Multifunction printer, Plotter',
  computer: 'Thin client, All in one, Mini PC, Mac, Mac mini, Client PC', laptop: 'Chromebook, Ultrabook', mobile: 'Mobile, Mobile phone, Smartphone, Smart phone, Cell phone, Cellphone, Android, Android phone, Handheld, Tablet computer',
  tv: 'Smart TV, Media player, Streamer, Streaming device, Set top box', speaker: 'Audio, Smart speaker', till: 'POS terminal, Point of sale, Cash register, Payment terminal, Card terminal', controller: 'Building management',
  door: 'Access control, Door controller, Card reader', iot: 'IoT, IoT device, Smart home, Smart plug, Smart light, Smart bulb, Thermostat, Home automation', 'cable-manager': 'Cable management, Cable manager, Cable organiser, Cable organizer',
  blank: 'Blank, Blanking panel, Blanking plate, Filler panel', other: 'Other, Unknown, Misc, Miscellaneous, Generic, Generic device',
};
let exact: Map<string, DeviceKind> | null = null;
/** The kind a cell names and nothing else, so 'Printer' but not 'Office printer'. */
export function kindNamed(s: string): DeviceKind | null {
  exact ??= new Map((Object.keys(DEVICE_KINDS) as DeviceKind[]).flatMap((kind) => [kind, DEVICE_KINDS[kind].one, DEVICE_KINDS[kind].many, ...(ALSO[kind]?.split(', ') ?? [])].map((word) => [key(word), kind] as const)));
  return exact.get(key(s)) ?? exact.get(key(s).replace(/s$/, '')) ?? null;
}
/** How something is connected, which many a router has under 'Type'. A phone on the Wi-Fi is no access point. */
const CONNECTION = /^(wi-?fi|wireless|wlan|wired|ethernet|lan)( ?\d.*)?$/i;
/** The kind somebody wrote down, or null when the words don't say. */
export function readKind(s: string): DeviceKind | null {
  const guess = kindNamed(s) ?? (CONNECTION.test(s) ? 'other' : guessKind(s));
  return guess === 'other' && !kindNamed(s) ? null : guess;
}
