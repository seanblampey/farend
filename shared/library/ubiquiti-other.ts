// The rest of the Ubiquiti UniFi range: camera recorders, storage, the small boxes that run its software, and desk phones.
// Ports and sizes are from each model's page on techspecs.ui.com, and x positions were measured on the drawings there.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { jack, jacks, mains, onBack, slots, type Codes } from './parts.ts';

type Size = [width: number, height: number, depth: number];
/** The part of Ubiquiti's site a model is listed under. */
type Shelf = 'physical-security' | 'integrations' | 'cloud-gateways';

const make = (shelf: Shelf, slug: string, model: string, kind: Template['kind'], rest: Partial<Template>): Template =>
  makeTemplate({ id: `ubnt-${slug}`, maker: 'Ubiquiti', model, kind, finish: 'silver', source: `https://techspecs.ui.com/unifi/${shelf}/${slug}`, ...rest });

const recorder = (slug: string, model: string, units: number, groups: PortGroup[]) => make('physical-security', slug, model, 'recorder', { units, depth: 325, groups });
const storage = (slug: string, model: string, units: number, depth: number, groups: PortGroup[]) => make('integrations', slug, model, 'storage', { units, depth, groups });
const small = ([width, height, depth]: Size, groups: PortGroup[]): Partial<Template> => ({ form: 'desktop', width, height, depth, groups: onBack(...groups) });

const inlet = mains(1, { x: 401 });

/** The network socket is really underneath. This is where its cable comes out, through a notch at the back. */
const tower = (slug: string, model: string, size: Size) =>
  make('integrations', slug, model, 'storage', { ...small(size, [jack('lan', 'LAN', { x: 57.9, speed: 2500, poe: 'bt' })]), finish: 'black' });

/** The wall socket comes first, as it does on the plain desk phone this may be taking the place of. The other one only has a symbol on it. */
const phone = (slug: string, model: string, size: Size, wall: number, computer: number) =>
  make('integrations', slug, model, 'phone', { ...small(size, [jack('lan', 'PoE in', { x: wall, poe: 'af' }), jack('pc', 'PC', { x: computer })]), finish: 'black' });

export const UBIQUITI_OTHER: Template[] = [
  recorder('unvr', 'UNVR', 1, [jack('lan', '1', { x: 112, face: 'rear' }), slots('sfp', 1, { start: 2, x: 132, face: 'rear' }), inlet]),
  recorder('unvr-pro', 'UNVR-Pro', 2, [jack('lan', '1', { x: 407 }), slots('sfp', 1, { start: 2, x: 426 }), mains(1, { x: 396 })]),
  recorder('unvr-g2', 'UNVR-G2', 1, [jack('lan', '1', { x: 111.6, speed: 2500, face: 'rear' }), slots('sfp', 1, { start: 2, x: 129.7, face: 'rear' }), inlet]),
  recorder('unvr-g2-pro', 'UNVR-G2-Pro', 2, [jack('lan', '1', { x: 111.9, speed: 2500, face: 'rear' }), slots('sfp', 1, { start: 2, x: 130.3, face: 'rear' }), inlet]),
  make('physical-security', 'unvr-instant', 'UNVR-Instant', 'recorder', {
    ...small([220, 47, 220], [jacks('lan', 6, { x: 21, poe: 'af' }), jack('up', '7', { x: 113.5, role: 'uplink' })]), finish: 'white' }),

  tower('unas-2', 'UNAS-2', [129, 223.7, 135]),
  tower('unas-4', 'UNAS-4', [129, 224.5, 246]),
  storage('unas-pro', 'UNAS-Pro', 2, 325, [jack('lan', '1', { x: 408.4 }), slots('sfp', 1, { start: 2, x: 426.5 }), inlet]),
  storage('unas-pro-4', 'UNAS-Pro-4', 1, 400, [jack('lan', '1', { x: 110.7, face: 'rear' }), slots('sfp', 2, { rows: 2, start: 2, x: 128.9, face: 'rear' }), inlet]),
  // Room for two power supplies. The drawing has one of them, and a cover over the other space.
  storage('unas-pro-8', 'UNAS-Pro-8', 2, 480, [
    jack('lan', '1', { x: 38.4, speed: 10_000, face: 'rear' }), slots('sfp', 2, { start: 2, x: 58.5, face: 'rear' }), mains(1, { x: 334 })]),

  make('cloud-gateways', 'uck-g2', 'UCK-G2', 'server', small([46.8, 27.1, 119.8], [jack('lan', 'LAN', { x: 27, poe: 'af' })])),
  make('cloud-gateways', 'uck-g2-plus', 'UCK-G2-Plus', 'server', small([131.2, 27.1, 134.2], [jack('lan', 'LAN', { x: 28, poe: 'af' })])),

  phone('utp-touch', 'UTP-Touch', [166, 183, 140], 48.9, 67.4),
  phone('utp-g3-touch-pro', 'UTP-G3-Touch-Pro', [165.4, 185.3, 139.5], 52.1, 34.4),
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
