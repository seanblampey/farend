// Ubiquiti UniFi gateways and routers.
// Ports, power and sizes are from each model's page on techspecs.ui.com, and places were measured on the pictures there.
// The small ones have nothing on the front: every socket is on the back. Only the industrial one is the other way round.
import { makeGroup, makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { backupPower, consolePort, jack, jacks, mains, onBack, onTop, plugPack, slots, usb, type Codes } from './parts.ts';

type Size = [width: number, height: number, depth: number];
type Extra = Partial<Template>;
/** Millimetres from the left and from the top of the face it is on. */
type Spot = [x: number, y: number];

const rack = (slug: string, model: string, depth: number, groups: PortGroup[], extra: Extra = {}): Template =>
  makeTemplate({ id: `ubnt-${slug}`, maker: 'Ubiquiti', model, kind: 'firewall', finish: 'silver', depth, groups, source: `https://techspecs.ui.com/unifi/cloud-gateways/${slug}`, ...extra });
const small = (slug: string, model: string, [width, height, depth]: Size, groups: PortGroup[], extra: Extra = {}): Template =>
  makeTemplate({ id: `ubnt-${slug}`, maker: 'Ubiquiti', model, kind: 'firewall', form: 'desktop', finish: 'white', width, height, depth, groups: onBack(...groups), source: `https://techspecs.ui.com/unifi/cloud-gateways/${slug}`, ...extra });

const inlet = ([x, y]: Spot) => mains(1, { x, y });

/** The stacked pair of 10 Gb/s slots on the rack models: internet on top, network below. */
const slotPair = (from: number) => [
  slots('sfp', 1, { ...onTop, labels: [`${from} WAN`], x: 426.9, y: 9.4, role: 'wan' }), slots('sfp2', 1, { start: from + 1, x: 426.9, y: 25, role: 'lan' })];

// The jacks on the flat ones are really a millimetre or two higher. At 7.4 mm there is just enough room for the names above them, where they are printed.
const fiberFace = [
  jacks('lan', 3, { x: 30.2, y: 7.4, speed: 2500 }), jack('lan2', '4', { x: 73.4, y: 7.4, speed: 2500, poe: 'at' }), jack('wan', '5 WAN', { x: 91.6, y: 7.4, speed: 10_000, role: 'wan' }),
  slots('sfp', 1, { start: 6, x: 109.3, y: 9.2, role: 'lan' }), slots('sfp2', 1, { labels: ['7 WAN'], x: 128.7, y: 9.2, role: 'wan' }), plugPack({ x: 185.6, y: 7.6 })];
/** Two jacks and a USB-C socket for power. */
const pairFace = (lan: number, wan: number, [first, second]: [number, number], y: number, [powerX, powerY]: Spot) => [
  jack('lan', 'LAN', { x: first, y, speed: lan }), jack('wan', 'WAN', { x: second, y, speed: wan, role: 'wan' }), plugPack({ x: powerX, y: powerY })];

// The round ones have all their jacks in one column, 16 mm apart, with the numbers down its left side. Here they are 19 mm apart, so that each name
// fits above its jack. A group of two gets three rows to be spaced the same way: two rows are drawn closer, with one name above and one below.
/** Heights are for jack 1, jack 2 and the internet jack. */
const udr7Face = (x: number, [one, two, internet]: [number, number, number], slot: Spot) => [
  jack('lan', '1', { x, y: one, speed: 2500, poe: 'af' }), jacks('lan2', 2, { rows: 3, start: 2, x, y: two, speed: 2500 }),
  jack('wan', '4 WAN', { x, y: internet, speed: 2500, role: 'wan' }), slots('sfp', 1, { labels: ['5 WAN'], x: slot[0], y: slot[1], role: 'wan' })];

export const UBIQUITI_GATEWAYS: Template[] = [
  /* small gateways */
  small('ucg-ultra', 'UCG-Ultra', [141.8, 30, 127.6], [
    jacks('lan', 4, { x: 18.9, y: 7.4, block: 1 }), jack('wan', '5 WAN', { x: 95, y: 7.4, speed: 2500, role: 'wan' }), plugPack({ x: 114.2, y: 8.2 })]),
  small('ucg-max', 'UCG-Max', [141.8, 30, 127.6], [
    jack('wan', '5 WAN', { x: 33.5, y: 7.4, speed: 2500, role: 'wan' }), jacks('lan', 4, { x: 53.4, y: 7.4, block: 1, speed: 2500, labels: ['4', '3', '2', '1'] }), plugPack({ x: 18.8, y: 8.3 })]),
  small('ucg-fiber', 'UCG-Fiber', [212.8, 30, 127.6], fiberFace),
  small('uxg-lite', 'UXG-Lite', [98, 30, 98], pairFace(1000, 1000, [42.4, 62.1], 7.3, [25.9, 12.7])),
  small('uxg-max', 'UXG-Max', [141.8, 30, 127.6], [
    jacks('lan', 4, { x: 18.8, y: 7.4, block: 1, speed: 2500 }), jack('wan', '5 WAN', { x: 94.8, y: 7.4, speed: 2500, role: 'wan' }), plugPack({ x: 113.9, y: 8.3 })]),
  small('uxg-fiber', 'UXG-Fiber', [212.8, 30, 127.6], fiberFace),
  // Two ways to power it: a round socket for its own 54 V power supply, and a four-pin one for 48 V.
  small('ucg-industrial', 'UCG-Industrial', [307.9, 43.7, 203.5], [], { finish: 'black', groups: [
    jacks('lan', 2, { block: 1, x: 98.5, y: 15.2, speed: 2500, poe: 'at' }), jack('lan2', '3', { x: 137.6, y: 15.2, speed: 2500, poe: 'bt' }),
    jack('wan', '4 WAN', { x: 157.1, y: 15.2, speed: 2500, poe: 'bt', role: 'wan' }), jack('wan2', '5 WAN', { x: 177.1, y: 15.2, speed: 10_000, poe: 'bt', role: 'wan' }),
    slots('sfp', 1, { labels: ['6 WAN'], x: 196.3, y: 19, role: 'wan' }),
    plugPack({ labels: ['54VDC'], face: 'front', x: 235.5, y: 17.2 }), plugPack({ id: 'dc2', labels: ['Power socket'], face: 'front', x: 219.9, y: 17.6 })] }),

  /* gateways for a rack */
  rack('udm-pro', 'UDM-Pro', 285.6, [
    jacks('lan', 8, { rows: 2, x: 332.6 }), jack('wan', '9 WAN', { x: 408.7, y: 22, role: 'wan' }), ...slotPair(10), inlet([401.6, 14.5]), backupPower('USP Connect', 65.1, 24.7)], { drives: 1 }),
  rack('udm-se', 'UDM-SE', 285.6, [
    jacks('lan', 2, { rows: 2, x: 330.1, poe: 'at' }), jacks('lan2', 6, { rows: 2, start: 3, x: 347.6, poe: 'af' }),
    jack('wan', '9 WAN', { x: 408.7, y: 22, speed: 2500, role: 'wan' }), ...slotPair(10), inlet([400.4, 14.3]), backupPower('USP Connect', 65.1, 24.7)], { drives: 1 }),
  rack('udm-pro-max', 'UDM-Pro-Max', 285.6, [
    jacks('lan', 8, { rows: 2, x: 332.6 }), jack('wan', '9 WAN', { x: 408.7, y: 22, speed: 2500, role: 'wan' }), ...slotPair(10), inlet([399.6, 14.7]), backupPower('USP Connect', 65.1, 24.7)], { drives: 2 }),
  rack('udm-beast', 'UDM-Beast', 325, [
    jacks('lan', 2, { rows: 2, x: 307.6 }), jacks('lan2', 6, { rows: 2, start: 3, block: 1, x: 328.9, speed: 10_000 }),
    jack('wan', '9 WAN', { ...onTop, x: 388.1, y: 9, speed: 10_000, role: 'wan' }), jack('lan3', '10', { x: 388.1, y: 23, speed: 10_000 }),
    slots('sfp', 2, { rows: 2, start: 11, x: 410.7, role: 'lan' }),
    slots('sfp28', 1, { ...onTop, labels: ['13 WAN'], x: 426.9, y: 11.6, speed: 25_000, role: 'wan' }), slots('sfp28b', 1, { start: 14, x: 426.9, y: 23, speed: 25_000, role: 'lan' }),
    consolePort({ face: 'rear', x: 109.8, y: 21.7 }), inlet([399.6, 14.5]), backupPower('Redundant power', 65.1, 24.7)], { drives: 2 }),
  // The mains outlet on the back is for a modem. The picture shows the American one.
  rack('uxg-pro', 'UXG-Pro', 285.6, [
    jack('wan', '1 WAN', { ...onTop, x: 408.4, y: 8.8, role: 'wan' }), jack('lan', '2', { x: 408.4, y: 23.3 }), ...slotPair(3),
    makeGroup({ id: 'out', kind: 'outlet', count: 1, labels: ['AC outlet'], face: 'rear', x: 353.1, y: 13.2 }), inlet([399.7, 13.2]), backupPower('USP Connect', 65.4, 23.4)]),
  rack('efg', 'EFG', 325, [
    jack('wan', '1 WAN', { ...onTop, x: 388.8, y: 10.1, speed: 2500, role: 'wan' }), jack('lan', '2', { x: 388.8, y: 24.7, speed: 2500 }),
    slots('sfp', 2, { rows: 2, start: 3, x: 408, y: 12.7, role: 'lan' }),
    slots('sfp28', 1, { ...onTop, labels: ['5 WAN'], x: 426.7, y: 12.7, speed: 25_000, role: 'wan' }), slots('sfp28b', 1, { start: 6, x: 426.7, y: 24.1, speed: 25_000, role: 'lan' }),
    mains(1, { labels: ['PSU 1'], x: 333.1, y: 9.6 }), mains(1, { id: 'in2', labels: ['PSU 2'], x: 413.4, y: 9.6 })]),

  /* routers with Wi-Fi built in */
  small('udm', 'UDM', [110, 184.2, 110], [jacks('lan', 4, { rows: 4, x: 48.4, y: 54.4 }), jack('wan', 'WAN', { x: 48.4, y: 130.4, role: 'wan' }), inlet([42, 148.1])], { kind: 'router' }),
  small('udr', 'UDR', [110, 184.1, 110], [
    jacks('lan', 2, { rows: 3, x: 48.4, y: 56.1 }), jacks('lan2', 2, { rows: 3, start: 3, x: 48.4, y: 94.1, poe: 'af' }),
    jack('wan', 'WAN', { x: 48.4, y: 132.1, role: 'wan' }), inlet([42, 148])], { kind: 'router' }),
  small('udr7', 'UDR7', [110, 184.1, 110], [...udr7Face(48.4, [46.3, 65.3, 103.3], [45.5, 123.4]), inlet([42, 148.4])], { kind: 'router' }),
  // Its round power socket is underneath, and is drawn at the notch the lead comes out of.
  small('udr-5g-max', 'UDR-5G-Max', [110, 250, 110], [...udr7Face(48.6, [121.4, 140.4, 178.4], [45.4, 198.2]), plugPack({ x: 50.6, y: 240 })], { kind: 'router' }),
  small('ux', 'UX', [98, 30, 98], pairFace(1000, 1000, [42.4, 62.1], 7.3, [25.9, 12.8]), { kind: 'router' }),
  small('ux7', 'UX7', [117, 42.5, 117], pairFace(2500, 10_000, [51.9, 71], 9.2, [35.5, 12]), { kind: 'router' }),
  // Its sockets are in two hollows in the front: the upper ones face up and the lower ones face down. One mains lead feeds both of its slide-in power supplies.
  small('udw', 'UDW', [342, 549, 62], [], { kind: 'router', form: 'wall', groups: [
    jacks('lan', 4, { x: 35.6, y: 80, poe: 'af' }), jacks('lan2', 4, { start: 5, x: 99.6, y: 80, poe: 'at' }), jacks('lan3', 4, { start: 9, x: 163.5, y: 80, poe: 'bt' }),
    jacks('lan4', 4, { start: 13, x: 227.4, y: 80 }), slots('sfp', 1, { start: 17, x: 289.9, y: 80, role: 'lan' }),
    jack('lan5', '18', { x: 268.6, y: 233.9 }), jack('wan', '19 WAN', { x: 284.3, y: 233.9, speed: 2500, role: 'wan' }), slots('sfp2', 1, { labels: ['20 WAN'], x: 304, y: 236.5, role: 'wan' }),
    mains(1, { face: 'front', x: 223, y: 225.5 })] }),

  /* the older security gateways */
  // Names are from the picture in its datasheet. The one in its quick start guide says WAN 1, LAN 1 and WAN 2 / LAN 2 instead.
  // The power socket was measured in that guide: https://dl.ui.com/qsg/USG/USG_EN.html
  makeTemplate({
    id: 'ubnt-usg', maker: 'Ubiquiti', model: 'USG', kind: 'firewall', form: 'desktop', finish: 'white', width: 135, height: 28.3, depth: 135,
    source: 'https://dl.ui.com/datasheets/unifi/UniFi_Security_Gateway_DS.pdf',
    groups: [
      consolePort({ x: 13, y: 7.3 }), jack('wan', 'WAN', { x: 52.9, y: 7.3, role: 'wan' }), jack('lan', 'LAN', { x: 80.7, y: 7.3 }), jack('lan2', 'VOIP', { x: 108.5, y: 7.3 }),
      plugPack({ x: 110, y: 11.5 })],
  }),
  // WAN1 and SFP1 are two sockets for one port, and so are WAN2 and SFP2: use one or the other.
  rack('usg-pro-4', 'USG-PRO-4', 164, [
    consolePort({ x: 92.5, y: 15 }), usb(1, { x: 115.8, y: 17.4 }), jacks('lan', 2, { prefix: 'LAN', block: 1, x: 255.7, y: 15 }),
    jacks('wan', 2, { prefix: 'WAN', block: 1, x: 311.6, y: 15, role: 'wan' }), slots('sfp', 2, { prefix: 'SFP', block: 1, x: 397, y: 18.3, speed: 1000, role: 'wan' }), inlet([407.2, 13.8])],
    { source: 'https://dl.ui.com/datasheets/unifi/UniFi_Security_Gateway_DS.pdf' }),
];

/** Codes are from Ubiquiti's own public device list: https://static.ui.com/fingerprint/ui/public.json (read December 2026). The longer names are the ones it sells these under. */
export const UBIQUITI_GATEWAY_CODES: Codes = {
  'ubnt-ucg-ultra': ['UDRULT', 'UDR-Ultra', 'UniFi Cloud Gateway Ultra'],
  'ubnt-ucg-max': ['UCGMAX', 'UCG-Max-NS', 'UniFi Cloud Gateway Max'],
  'ubnt-ucg-fiber': ['UDMA6A8', 'UCGF', 'UniFi Cloud Gateway Fiber'],
  'ubnt-uxg-lite': ['UXG', 'UniFi Gateway Lite'],
  'ubnt-uxg-max': ['UXGB', 'UniFi Gateway Max'],
  'ubnt-uxg-fiber': ['UXGA6AA', 'UniFi Gateway Fiber'],
  'ubnt-ucg-industrial': ['UDMA6AD', 'UCGA6AD', 'UniFi Cloud Gateway Industrial'],
  'ubnt-udm-pro': ['UDMPRO', 'UDMP', 'UniFi Dream Machine Pro'],
  'ubnt-udm-se': ['UDMPROSE', 'UDMSE', 'UDM-Pro-SE', 'UniFi Dream Machine Special Edition'],
  'ubnt-udm-pro-max': ['UDMPROMAX', 'UniFi Dream Machine Pro Max'],
  'ubnt-udm-beast': ['UDMEA4C', 'UniFi Dream Machine Beast'],
  'ubnt-uxg-pro': ['UXGPRO', 'UniFi Gateway Pro'],
  'ubnt-efg': ['UDMENT', 'UniFi Enterprise Firewall'],
  'ubnt-udm': ['UniFi Dream Machine'],
  'ubnt-udr': ['UniFi Dream Router'],
  'ubnt-udr7': ['UDMA67A', 'UniFi Dream Router 7'],
  'ubnt-udr-5g-max': ['UDMA6B9', 'UDR5G', 'UniFi Dream Router 5G Max'],
  'ubnt-ux': ['UEX', 'UniFi Express'],
  'ubnt-ux7': ['UDMA69B', 'UXMAX', 'UniFi Express 7'],
  'ubnt-udw': ['UniFi Dream Wall'],
  'ubnt-usg': ['UGW3', 'UGWHD4', 'USG-3P', 'UniFi Security Gateway'],
  'ubnt-usg-pro-4': ['UGW4', 'UniFi Security Gateway Pro'],
};
