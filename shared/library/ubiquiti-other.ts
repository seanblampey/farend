// The rest of the Ubiquiti UniFi range: camera recorders, storage, the small boxes that run its software, and desk phones.
// Ports, power and sizes are from each model's page on techspecs.ui.com, and places were measured on the pictures there.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { backupPower, jack, jacks, mains, onBack, plugPack, slots, usb, type Codes } from './parts.ts';

type Size = [width: number, height: number, depth: number];
/** Millimetres from the left and from the top of the face it is on. */
type Spot = [x: number, y: number];
/** The part of Ubiquiti's site a model is listed under. */
type Shelf = 'physical-security' | 'integrations' | 'cloud-gateways';

const make = (shelf: Shelf, slug: string, model: string, kind: Template['kind'], rest: Partial<Template>): Template =>
  makeTemplate({ id: `ubnt-${slug}`, maker: 'Ubiquiti', model, kind, finish: 'silver', source: `https://techspecs.ui.com/unifi/${shelf}/${slug}`, ...rest });

const recorder = (slug: string, model: string, units: number, drives: number, groups: PortGroup[]) => make('physical-security', slug, model, 'recorder', { units, depth: 325, drives, groups });
const storage = (slug: string, model: string, units: number, depth: number, drives: number, groups: PortGroup[]) => make('integrations', slug, model, 'storage', { units, depth, drives, groups });
const small = ([width, height, depth]: Size, groups: PortGroup[]): Partial<Template> => ({ form: 'desktop', width, height, depth, groups: onBack(...groups) });

const inlet = ([x, y]: Spot) => mains(1, { x, y });

/** The drives go in from underneath. The network socket is there too, near the back, and is drawn at the notch its lead comes out of. */
const tower = (slug: string, model: string, [width, height, depth]: Size, usbTop: number) => make('integrations', slug, model, 'storage', {
  form: 'desktop', finish: 'black', width, height, depth, drives: 0, groups: [
    jack('lan', 'PoE in', { x: 57.9, y: height - 12.6, speed: 2500, poe: 'bt', face: 'rear' }), usb(1, { labels: ['USB-C'], x: 58, y: usbTop })] });

/** The wall socket comes first, as it does on the plain desk phone this may be taking the place of. The other one only has a symbol on it. */
const phone = (slug: string, model: string, size: Size, wall: number, computer: number, y: number) =>
  make('integrations', slug, model, 'phone', { ...small(size, [jack('lan', 'PoE in', { x: wall, y, poe: 'af' }), jack('pc', 'PC', { x: computer, y })]), finish: 'black' });

export const UBIQUITI_OTHER: Template[] = [
  recorder('unvr', 'UNVR', 1, 4, [
    jack('lan', '1', { x: 111.8, y: 21.7, face: 'rear' }), slots('sfp', 1, { start: 2, x: 132, y: 25.6, face: 'rear' }), inlet([401.4, 13.8]), backupPower('USP Connect', 64.7, 24.6)]),
  recorder('unvr-pro', 'UNVR-Pro', 2, 7, [
    jack('lan', '1', { x: 408.4, y: 21.9 }), slots('sfp', 1, { start: 2, x: 426.5, y: 26.1 }), inlet([400.8, 55.7]), backupPower('USP Connect', 66.1, 65.2)]),
  recorder('unvr-g2', 'UNVR-G2', 1, 4, [
    jack('lan', '1', { x: 111.3, y: 20.8, speed: 2500, face: 'rear' }), slots('sfp', 1, { start: 2, x: 130, y: 23.9, face: 'rear' }), inlet([399.7, 12.6]), backupPower('Redundant power', 65, 23.5)]),
  recorder('unvr-g2-pro', 'UNVR-G2-Pro', 2, 8, [
    jack('lan', '1', { x: 111.8, y: 65, speed: 2500, face: 'rear' }), slots('sfp', 1, { start: 2, x: 130.3, y: 68.5, face: 'rear' }), inlet([399.7, 56.9]), backupPower('Redundant power', 65, 66.9)]),
  // Drawn a millimetre high, because the numbers go below the jacks, as they are printed, only when there is no room for them above.
  make('physical-security', 'unvr-instant', 'UNVR-Instant', 'recorder', {
    ...small([220, 47, 220], [jacks('lan', 6, { x: 22.2, y: 7.3, poe: 'af' }), jack('up', '7', { x: 115.2, y: 7.3, role: 'uplink' }), inlet([163.4, 4.4])]), finish: 'white', drives: 0 }),

  tower('unas-2', 'UNAS-2', [129, 223.7, 135], 201.3),
  tower('unas-4', 'UNAS-4', [129, 224.5, 246], 202),
  storage('unas-pro', 'UNAS-Pro', 2, 325, 7, [
    jack('lan', '1', { x: 408, y: 21.6 }), slots('sfp', 1, { start: 2, x: 426.2, y: 25.6 }), inlet([400.8, 55.8]), backupPower('USP Connect', 65.5, 65.3)]),
  storage('unas-pro-4', 'UNAS-Pro-4', 1, 400, 4, [
    jack('lan', '1', { x: 110.3, y: 21.9, face: 'rear' }), slots('sfp', 2, { rows: 2, start: 2, x: 128.9, y: 11.8, face: 'rear' }), inlet([399.7, 14.2]), backupPower('Redundant power', 64.8, 24.2)]),
  // Its page lists two power supplies. The picture there has a cover over the space for the second.
  storage('unas-pro-8', 'UNAS-Pro-8', 2, 480, 8, [
    jack('lan', '1', { x: 38.5, y: 66, speed: 10_000, face: 'rear' }), slots('sfp', 2, { start: 2, x: 58.5, y: 69.1, face: 'rear' }),
    mains(1, { labels: ['PSU 1'], x: 333, y: 53.7 }), mains(1, { id: 'in2', labels: ['PSU 2'], x: 412, y: 53.7 })]),

  // They run on PoE, or on USB-C power without it.
  make('cloud-gateways', 'uck-g2', 'UCK-G2', 'server', { ...small([46.8, 27.1, 119.8], [jack('lan', 'PoE in', { x: 26.8, y: 9.6, poe: 'af' }), plugPack({ x: 12.9, y: 6.6 })]), drives: 0 }),
  make('cloud-gateways', 'uck-g2-plus', 'UCK-G2-PLUS', 'server', { ...small([131.2, 27.1, 134.2], [
    jack('lan', 'PoE in', { x: 29.5, y: 11.4, poe: 'af' }), plugPack({ labels: ['QC 2.0'], x: 14.7, y: 8.1 }), usb(1, { labels: ['USB-C'], x: 111.4, y: 9.9 })]), drives: 0 }),

  phone('utp-touch', 'UTP-Touch', [166, 183, 140], 48.9, 67.4, 124.8),
  phone('utp-g3-touch-pro', 'UTP-G3-Touch-Pro', [165.4, 185.3, 139.5], 52.1, 34.4, 125.4),
];

/** Codes are from Ubiquiti's own public device list: https://static.ui.com/fingerprint/ui/public.json (read December 2026). The longer names are the ones it sells these under. */
export const UBIQUITI_OTHER_CODES: Codes = {
  'ubnt-unvr': ['UNVR4', 'UNVR-4', 'UniFi Network Video Recorder'],
  'ubnt-unvr-pro': ['UNVRPRO', 'UniFi Network Video Recorder Pro'],
  'ubnt-unvr-g2': ['UNVREA68', 'UNVRAI4', 'UNVR-AI', 'UniFi Network Video Recorder G2'],
  'ubnt-unvr-g2-pro': ['UNVREA69', 'UNVRAI8', 'UniFi Network Video Recorder G2 Pro'],
  'ubnt-unvr-instant': ['UNVRINS', 'UniFi Network Video Recorder Instant'],
  'ubnt-unas-2': ['UNAS2B', 'UNAS2W', 'UNAS-2-B', 'UNAS-2-W'],
  'ubnt-unas-4': ['UNASEA65', 'UNASEA66', 'UNAS4B', 'UNAS4W', 'UNAS-4-B', 'UNAS-4-W'],
  'ubnt-unas-pro-4': ['UNASEA67'],
  'ubnt-unas-pro-8': ['UNASEA63'],
  'ubnt-uck-g2': ['UCKG2', 'UniFi Cloud Key Gen2'],
  'ubnt-uck-g2-plus': ['UCKP', 'UniFi CloudKey+', 'UniFi Cloud Key Gen2 Plus'],
  'ubnt-utp-touch': ['UVP-Touch', 'UTP-Touch-W', 'UTP-Touch-White', 'UniFi Phone Touch', 'UniFi Phone G2 Touch'],
  'ubnt-utp-g3-touch-pro': ['UTP-G3-PRO', 'UniFi Phone G3 Touch Pro'],
};
