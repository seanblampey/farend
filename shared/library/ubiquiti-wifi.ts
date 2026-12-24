// Ubiquiti UniFi access points. The network socket is on the back, out of sight once it is mounted.
// Sizes, speeds and the power each one needs are from its page on techspecs.ui.com. Places were measured on the pictures of its back there
// and in its store. On most of them the socket is in the side of a hollow in the back, and it is drawn where the lead goes in.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { jack, jacks, usb, type Codes } from './parts.ts';

const wifi = (slug: string, model: string, [width, height, depth]: [number, number, number], groups: PortGroup[], form: Template['form'] = 'ceiling'): Template =>
  makeTemplate({ id: `ubnt-${slug}`, maker: 'Ubiquiti', model, kind: 'access-point', form, finish: 'white', width, height, depth, groups, source: `https://techspecs.ui.com/unifi/wifi/${slug}` });

/** Millimetres from the left and from the top, looking at the back. */
type Spot = [x: number, y: number];
/** The socket the network and the power come in by. */
const powered = ([x, y]: Spot, poe: 'af' | 'at' | 'bt', speed = 1000, label = 'PoE in'): PortGroup => jack('lan', label, { poe, speed, face: 'rear', x, y });
/** A second one, only for the network. */
const second = ([x, y]: Spot, label = 'LAN 2'): PortGroup => jack('lan2', label, { face: 'rear', x, y });

/** Most of them are a round disc with one socket. */
const disc = (slug: string, model: string, across: number, thick: number, at: Spot, poe: 'af' | 'at' | 'bt', speed = 1000): Template =>
  wifi(slug, model, [across, across, thick], [powered(at, poe, speed)]);
/** Taller ones, and the ones for outdoors. */
const slab = (slug: string, model: string, size: [number, number, number], at: Spot, poe: 'af' | 'at', speed = 1000, form: Template['form'] = 'wall'): Template =>
  wifi(slug, model, size, [powered(at, poe, speed)], form);
/**
 * These replace a wall socket: the lead from the wall goes in the middle of the back. They pass the network on through jacks underneath,
 * which are drawn along the bottom of the front.
 */
const inWall = (slug: string, model: string, size: [number, number, number], needs: Partial<PortGroup>, underneath: PortGroup[]): Template =>
  wifi(slug, model, size, [
    jack('up', 'PoE in', { x: size[0] / 2 - 6.6, poe: 'af', role: 'uplink', face: 'rear', ...needs }), ...underneath.map((g) => ({ ...g, y: size[1] - 13.6 }))], 'wall');

export const UBIQUITI_WIFI: Template[] = [
  disc('u6-lite', 'U6-Lite', 160, 33, [45, 102.1], 'af'),
  disc('u6-plus', 'U6+', 160, 33, [45, 102.1], 'af'),
  disc('u6-lr', 'U6-LR', 220, 48, [103.4, 153], 'at'),
  disc('u6-pro', 'U6-Pro', 197, 35, [129.4, 142.4], 'af'), // the back says PoE+, but its page and its datasheet both say PoE will do
  disc('u6-enterprise', 'U6-Enterprise', 220, 48, [103.4, 153], 'at', 2500),
  slab('u6-mesh', 'U6-Mesh', [48.5, 159.5, 48.5], [17.6, 142.7], 'af', 1000, 'desktop'), // really underneath, with a notch in the back for the lead
  wifi('u6-mesh-pro', 'U6-Mesh-Pro', [181.2, 343.2, 60.2], [powered([78.1, 309], 'af'), second([103.8, 309])], 'wall'),
  disc('u7-lite', 'U7-Lite', 171.5, 33, [37.4, 120.9], 'af', 2500),
  disc('u7-lr', 'U7-LR', 175.7, 43, [37.6, 122.5], 'af', 2500),
  disc('u7-pro', 'U7-Pro', 206, 46, [132.3, 148.2], 'at', 2500),
  disc('u7-pro-max', 'U7-Pro-Max', 206, 46, [132.3, 148.2], 'at', 2500),
  disc('u7-pro-xg', 'U7-Pro-XG', 206, 32.5, [96.4, 125.6], 'at', 10_000),
  disc('u7-pro-xgs', 'U7-Pro-XGS', 215, 32.5, [100.9, 130.2], 'bt', 10_000),
  slab('u7-outdoor', 'U7-Outdoor', [170, 208, 54.5], [78.4, 145.9], 'at', 2500),
  { ...slab('u7-pro-outdoor-us', 'U7-Pro-Outdoor', [170, 208, 66.5], [78.4, 145.6], 'at', 2500), id: 'ubnt-u7-pro-outdoor' },
  slab('u7-pro-wall', 'U7-Pro-Wall', [103, 150, 36], [60.8, 103.4], 'at', 2500),
  slab('u7-pro-xg-wall', 'U7-Pro-XG-Wall', [108, 155, 33.5], [63.3, 102.9], 'at', 10_000),
  // Either socket can power it. The slower one takes over when the main one goes quiet; the back calls it 'High Availability'.
  wifi('e7', 'E7', [250, 250, 43.5], [{ ...second([83.4, 180.6], 'High avail.'), poe: 'bt' }, powered([153.4, 180.6], 'bt', 10_000, 'Primary')]),
  disc('uap-ac-lite', 'UAP-AC-LITE', 160, 31.45, [45, 102.1], 'af'),
  { ...disc('unifi-ac-lr', 'UAP-AC-LR', 175.7, 43.2, [53, 137.5], 'af'), id: 'ubnt-uap-ac-lr' },
  wifi('uap-ac-pro', 'UAP-AC-PRO', [196.7, 196.7, 35], [
    second([55.7, 143.5]), usb(1, { face: 'rear', x: 91.9, y: 140.3 }), powered([128.3, 143.5], 'af')]),
  disc('uap-nanohd', 'UAP-nanoHD', 160, 32.7, [45, 102.1], 'af'),
  wifi('uap-ac-mesh', 'UAP-AC-M', [46, 353, 34.4], [powered([19.9, 327], 'af', 1000, 'LAN')], 'wall'), // faces down, behind a lid, with only a symbol beside it
  wifi('uap-ac-mesh-pro', 'UAP-AC-M-PRO', [181.2, 343.2, 60.2], [second([77.5, 309], 'Secondary'), powered([104.2, 309], 'af', 1000, 'Main')], 'wall'),
  slab('uk-ultra', 'UK-Ultra', [84, 137, 34], [43.6, 89.8], 'af'),

  /* for the wall, with a small switch inside */
  inWall('u6-iw', 'U6-IW', [96, 139.7, 31.2], {}, [jack('out', 'PoE out', { x: 14.2, poe: 'af' }), jacks('lan', 3, { start: 2, block: 1, x: 32 })]),
  inWall('u6-enterprise-iw', 'U6-Enterprise-IW', [156.7, 159.7, 33.8], { poe: 'at', speed: 2500 }, [jack('out', '1', { x: 47.5, poe: 'af' }), jacks('lan', 3, { start: 2, x: 65.8 })]),
  inWall('u7-iw', 'U7-IW', [98.7, 137, 30.2], { speed: 2500 }, [jack('lan', '1', { x: 28.7, speed: 2500 }), jack('out', '2', { x: 56.8, speed: 2500, poe: 'af' })]),
  inWall('uap-iw-hd', 'UAP-IW-HD', [86.7, 139.7, 25.8], {}, [jack('out', '1', { x: 12.1, poe: 'af' }), jacks('lan', 3, { start: 2, x: 30.8 })]),
  inWall('uap-ac-iw', 'UAP-AC-IW', [86.7, 139.7, 25.8], { labels: ['PoE in + data'] }, [jack('out', 'PoE out + data', { x: 22.7, poe: 'af' }), jack('lan', 'Data', { x: 50.8 })]),
];

/**
 * Codes are from Ubiquiti's own public device list: https://static.ui.com/fingerprint/ui/public.json (read December 2026).
 * The longer names are the ones it sells these under. Take care with the old codes: an AC LR reports 'U7LR' and an AC In-Wall 'U7IW',
 * although U7-LR and U7-IW are now the names of newer models.
 */
export const UBIQUITI_WIFI_CODES: Codes = {
  'ubnt-u6-lite': ['UAL6', 'UniFi Access Point U6 Lite'],
  'ubnt-u6-plus': ['UAPL6', 'U6-Plus', 'UniFi Access Point U6+'],
  'ubnt-u6-lr': ['UALR6', 'UALR6v2', 'UALR6v3', 'U6-LR-EA', 'U6 Long-Range', 'UniFi Access Point U6 Long-Range'],
  'ubnt-u6-pro': ['UAP6MP', 'UniFi Access Point U6 Pro'],
  'ubnt-u6-enterprise': ['U6ENT', 'UniFi Access Point U6 Enterprise'],
  'ubnt-u6-mesh': ['U6M', 'UAM6', 'UniFi Access Point U6 Mesh'],
  'ubnt-u6-mesh-pro': ['U6MP', 'UniFi Access Point U6 Mesh Pro'],
  'ubnt-u6-enterprise-iw': ['U6ENTIW', 'U6 Enterprise In-Wall', 'UniFi Access Point U6 Enterprise In-Wall'],
  'ubnt-u6-iw': ['U6IW', 'UAIW6', 'U6 In-Wall', 'UniFi Access Point U6 In-Wall'],
  'ubnt-u7-lite': ['UAPA693', 'G7LT', 'UniFi Access Point U7 Lite'],
  'ubnt-u7-lr': ['UAPA6B3', 'G7LRv2', 'U7 Long-Range', 'UniFi Access Point U7 Long-Range'],
  'ubnt-u7-pro': ['U7PRO', 'UniFi Access Point U7 Pro'],
  'ubnt-u7-pro-max': ['U7PROMAX', 'UniFi Access Point U7 Pro Max'],
  'ubnt-u7-pro-xg': ['UAPA6A9', 'UAPA6AE', 'U7PROXG', 'U7PROXGB', 'U7-Pro-XG-B', 'UniFi Access Point U7 Pro XG'],
  'ubnt-u7-pro-xgs': ['UAPA6A4', 'UAPA6AC', 'U7PROXGS', 'U7-Pro-XGS-B', 'UniFi Access Point U7 Pro XGS'],
  'ubnt-u7-pro-outdoor': ['UAPA6A6', 'UAPA6B0', 'U7PO', 'UniFi Access Point U7 Pro Outdoor'],
  'ubnt-u7-pro-xg-wall': ['UAPA6BA', 'U7PROXGW', 'UniFi Access Point U7 Pro XG Wall'],
  'ubnt-u7-iw': ['UAPA6A5', 'G7IW', 'U7-In-Wall', 'UniFi Access Point U7 In-Wall'],
  'ubnt-e7': ['UAPA697', 'UniFi Access Point E7'],
  'ubnt-u7-outdoor': ['UKPW', 'UK-Pro', 'UniFi Access Point U7 Outdoor'],
  'ubnt-u7-pro-wall': ['U7PIW', 'U7-Pro-IW', 'UniFi Access Point U7 Pro Wall'],
  'ubnt-uap-ac-lite': ['U7LT', 'UniFi AC Lite', 'UniFi Access Point AC Lite'],
  'ubnt-uap-ac-lr': ['U7LR', 'UniFi AC LR', 'UniFi Access Point AC Long-Range'],
  'ubnt-uap-ac-pro': ['U7PG2', 'UniFi AC Pro', 'UniFi Access Point AC Pro'],
  'ubnt-uap-nanohd': ['U7NHD', 'nanoHD', 'UniFi Access Point Nano HD'],
  'ubnt-uap-ac-mesh': ['U7MSH', 'UniFi AC Mesh', 'UniFi Access Point AC Mesh'],
  'ubnt-uap-ac-mesh-pro': ['U7MP', 'UniFi AC Mesh Pro', 'UniFi Access Point AC Mesh Pro'],
  'ubnt-uk-ultra': ['U7UKU', 'UniFi Swiss Army Knife'],
  'ubnt-uap-iw-hd': ['UHDIW', 'UniFi Access Point In-Wall HD'],
  'ubnt-uap-ac-iw': ['U7IW', 'UniFi AC In-Wall', 'UniFi Access Point AC In-Wall'],
};
