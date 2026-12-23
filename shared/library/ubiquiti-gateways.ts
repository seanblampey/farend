// Ubiquiti UniFi gateways and routers.
// Ports and sizes are from each model's page on techspecs.ui.com, and x positions were measured on the drawings there.
// The small ones have nothing on the front: every socket is on the back. Only the industrial one is the other way round.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, onBack, slots, usb, type Codes } from './parts.ts';

type Size = [width: number, height: number, depth: number];
type Extra = Partial<Template>;

const rack = (slug: string, model: string, depth: number, groups: PortGroup[], extra: Extra = {}): Template =>
  makeTemplate({ id: `ubnt-${slug}`, maker: 'Ubiquiti', model, kind: 'firewall', finish: 'silver', depth, groups, source: `https://techspecs.ui.com/unifi/cloud-gateways/${slug}`, ...extra });
const small = (slug: string, model: string, [width, height, depth]: Size, groups: PortGroup[], extra: Extra = {}): Template =>
  makeTemplate({ id: `ubnt-${slug}`, maker: 'Ubiquiti', model, kind: 'firewall', form: 'desktop', finish: 'white', width, height, depth, groups: onBack(...groups), source: `https://techspecs.ui.com/unifi/cloud-gateways/${slug}`, ...extra });

const inlet = mains(1, { x: 401 });
/** The stacked pair of 10 Gb/s slots on the rack models: internet on top, network below. */
const slotPair = (from: number) => slots('sfp', 2, { rows: 2, labels: [`${from} WAN`, `${from + 1}`], x: 426 });

const fiberFace = [
  jacks('lan', 3, { x: 30.5, speed: 2500 }), jack('lan2', '4', { x: 73.8, speed: 2500, poe: 'at' }), jack('wan', '5 WAN', { x: 92, speed: 10_000, role: 'wan' }),
  slots('sfp', 1, { start: 6, x: 109, role: 'lan' }), slots('sfp2', 1, { labels: ['7 WAN'], x: 128, role: 'wan' })];
const udr7Face = [
  jack('lan', '1', { x: 24, speed: 2500, poe: 'af' }), jacks('lan2', 2, { rows: 2, start: 2, x: 40, speed: 2500 }),
  jack('wan', '4 WAN', { x: 56, speed: 2500, role: 'wan' }), slots('sfp', 1, { labels: ['5 WAN'], x: 72, role: 'wan' })];
const pairFace = (lan: number, wan: number, x: [number, number]) => [jack('lan', 'LAN', { x: x[0], speed: lan }), jack('wan', 'WAN', { x: x[1], speed: wan, role: 'wan' })];

export const UBIQUITI_GATEWAYS: Template[] = [
  /* small gateways */
  small('ucg-ultra', 'UCG-Ultra', [141.8, 30, 127.6], [jacks('lan', 4, { x: 18.9, block: 1 }), jack('wan', '5 WAN', { x: 95, speed: 2500, role: 'wan' })]),
  small('ucg-max', 'UCG-Max', [141.8, 30, 127.6], [
    jack('wan', '5 WAN', { x: 33.5, speed: 2500, role: 'wan' }), jacks('lan', 4, { x: 53.3, block: 1, speed: 2500, labels: ['4', '3', '2', '1'] })]),
  small('ucg-fiber', 'UCG-Fiber', [212.8, 30, 127.6], fiberFace),
  small('uxg-lite', 'UXG-Lite', [98, 30, 98], pairFace(1000, 1000, [42.7, 62.4])),
  small('uxg-max', 'UXG-Max', [141.8, 30, 127.6], [
    jacks('lan', 4, { x: 18.9, block: 1, speed: 2500 }), jack('wan', '5 WAN', { x: 95, speed: 2500, role: 'wan' })]),
  small('uxg-fiber', 'UXG-Fiber', [212.8, 30, 127.6], fiberFace),
  small('ucg-industrial', 'UCG-Industrial', [307.9, 43.7, 203.5], [], { finish: 'black', groups: [
    jacks('lan', 2, { block: 1, x: 97.9, speed: 2500, poe: 'at' }), jack('lan2', '3', { x: 136.9, speed: 2500, poe: 'bt' }),
    jack('wan', '4 WAN', { x: 157.2, speed: 2500, poe: 'bt', role: 'wan' }), jack('wan2', '5 WAN', { x: 176.7, speed: 10_000, poe: 'bt', role: 'wan' }),
    slots('sfp', 1, { labels: ['6 WAN'], x: 196.2, role: 'wan' })] }),

  /* gateways for a rack */
  rack('udm-pro', 'UDM-Pro', 285.6, [jacks('lan', 8, { rows: 2, x: 334.5 }), jack('wan', '9 WAN', { x: 408, role: 'wan' }), slotPair(10), inlet]),
  rack('udm-se', 'UDM-SE', 285.6, [
    jacks('lan', 2, { rows: 2, x: 333.2, poe: 'at' }), jacks('lan2', 6, { rows: 2, start: 3, x: 349.5, poe: 'af' }),
    jack('wan', '9 WAN', { x: 408, speed: 2500, role: 'wan' }), slotPair(10), inlet]),
  rack('udm-pro-max', 'UDM-Pro-Max', 285.6, [
    jacks('lan', 8, { rows: 2, x: 334.5 }), jack('wan', '9 WAN', { x: 408, speed: 2500, role: 'wan' }), slotPair(10), inlet]),
  rack('udm-beast', 'UDM-Beast', 325, [
    jacks('lan', 2, { rows: 2, x: 307.7 }), jacks('lan2', 6, { rows: 2, start: 3, block: 1, x: 328.9, speed: 10_000 }),
    jacks('wan', 2, { rows: 2, labels: ['9 WAN', '10'], x: 387.9, speed: 10_000, role: 'wan' }), slots('sfp', 2, { rows: 2, start: 11, x: 410, role: 'lan' }),
    slots('sfp28', 2, { rows: 2, labels: ['13 WAN', '14'], x: 426.2, speed: 25_000 }), consolePort({ face: 'rear', x: 109.8 }), inlet]),
  rack('uxg-pro', 'UXG-Pro', 285.6, [jacks('wan', 2, { rows: 2, labels: ['1 WAN', '2'], x: 408.5, role: 'wan' }), slotPair(3), inlet]),
  rack('efg', 'EFG', 325, [
    jacks('wan', 2, { rows: 2, labels: ['1 WAN', '2'], x: 388, speed: 2500, role: 'wan' }), slots('sfp', 2, { rows: 2, start: 3, x: 407.5, role: 'lan' }),
    slots('sfp28', 2, { rows: 2, labels: ['5 WAN', '6'], x: 426, speed: 25_000 }), mains(2)]),

  /* routers with Wi-Fi built in */
  small('udm', 'UDM', [110, 184.2, 110], [jacks('lan', 4, { rows: 4, x: 40.4 }), jack('wan', 'WAN', { x: 56.4, role: 'wan' })], { kind: 'router' }),
  small('udr', 'UDR', [110, 184.1, 110], [
    jacks('lan', 2, { rows: 2, x: 32.4 }), jacks('lan2', 2, { rows: 2, start: 3, x: 48.4, poe: 'af' }), jack('wan', 'WAN', { x: 64.4, role: 'wan' })], { kind: 'router' }),
  small('udr7', 'UDR7', [110, 184.1, 110], udr7Face, { kind: 'router' }),
  small('udr-5g-max', 'UDR-5G-Max', [110, 250, 110], udr7Face, { kind: 'router' }),
  small('ux', 'UX', [98, 30, 98], pairFace(1000, 1000, [42.7, 62.4]), { kind: 'router' }),
  small('ux7', 'UX7', [117, 42.5, 117], pairFace(2500, 10_000, [52, 71]), { kind: 'router' }),

  /* the older security gateways */
  makeTemplate({
    id: 'ubnt-usg', maker: 'Ubiquiti', model: 'USG', kind: 'firewall', form: 'desktop', finish: 'white', width: 135, height: 28.3, depth: 135,
    source: 'https://dl.ui.com/datasheets/unifi/UniFi_Security_Gateway_DS.pdf',
    groups: [consolePort({ x: 13 }), jack('wan', 'WAN', { x: 52.9, role: 'wan' }), jack('lan', 'LAN', { x: 80.7 }), jack('lan2', 'VOIP', { x: 108.5 })],
  }),
  rack('usg-pro-4', 'USG-PRO-4', 164, [
    consolePort({ x: 91 }), usb(1, { x: 118 }), jacks('lan', 2, { prefix: 'LAN', block: 1, x: 254.7 }), jacks('wan', 2, { prefix: 'WAN', block: 1, x: 310.7, role: 'wan' }),
    slots('sfp', 2, { prefix: 'SFP', block: 1, x: 397.3, speed: 1000, role: 'wan' }), mains(1, { x: 422 })],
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
  'ubnt-usg': ['UGW3', 'UGWHD4', 'USG-3P', 'UniFi Security Gateway'],
  'ubnt-usg-pro-4': ['UGW4', 'UniFi Security Gateway Pro'],
};
