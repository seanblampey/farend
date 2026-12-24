// MikroTik routers and switches. Ports, PoE and sizes are from MikroTik's product pages, and positions were measured on the
// dimension drawings and photos there.
// MikroTik also has its own kind of power over the cable. Only the ports that give out the standard kind are marked as PoE.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jacks, mains, plugPack, slots, usb, type Codes } from './parts.ts';

type Box = Partial<Template> & { groups: PortGroup[] };
const make = (id: string, model: string, page: string, box: Box): Template =>
  makeTemplate({ id: `mikrotik-${id}`, maker: 'MikroTik', model, kind: 'firewall', form: 'desktop', source: `https://mikrotik.com/product/${page}`, ...box });
const rack = (id: string, model: string, page: string, depth: number, groups: PortGroup[]): Template =>
  make(id, model, page, { kind: 'switch', form: 'rack', units: 1, width: 482.6, height: 43.65, finish: 'white', depth, groups });

/**
 * MikroTik's user manuals say to put the internet cable in the first jack. The hEX and hEX S print Internet beside it and the RB4011 a plain 1.
 * The RB5009 prints 2.5G there, but it is port 1 in the router's own list.
 */
const internet = (x: number, extra: Partial<PortGroup> = {}): PortGroup => jacks('wan', 1, { role: 'wan', x, ...extra });

const small = { width: 113, height: 28, depth: 89 };
/** Both take a round plug at the left end of the front. The USB socket is really on the right-hand side of the case, so it is drawn just round the corner, on the back. */
const smallEnds = [plugPack({ face: 'front', x: 6, y: 9.6 }), usb(1, { labels: ['USB (side)'], face: 'rear', x: 3 })];

/** The switches count from the bottom row up: 1 is below 2, and 3 below 4. */
const upwards = (count: number, prefix = ''): string[] => Array.from({ length: count }, (_, i) => `${prefix}${i % 2 ? i : i + 2}`);

export const MIKROTIK: Template[] = [
  make('hex', 'hEX', 'RB750Gr3', { ...small, finish: 'white', groups: [internet(36.6, { labels: ['1 Internet'] }), jacks('lan', 4, { start: 2, x: 50.7 }), ...smallEnds] }),
  make('hex-s', 'hEX S', 'hex_s', { ...small, finish: 'graphite', groups: [
    slots('sfp', 1, { labels: ['SFP'], speed: 1000, role: 'wan', x: 18.3, y: 10.7 }), internet(37.1, { labels: ['1 Internet'] }), jacks('lan', 4, { start: 2, x: 51.2 }), ...smallEnds] }),
  // Comes with ears so it can bolt to a rack, but the box itself is this size.
  make('rb4011', 'RB4011iGS+RM', 'rb4011igs_rm', { width: 228, height: 30, depth: 120, groups: [
    slots('sfp', 1, { labels: ['SFP+'], x: 24.1 }), internet(45.2, { y: 10.7 }), jacks('lan', 4, { start: 2, x: 59.3, y: 10.7 }), jacks('lan2', 5, { start: 6, x: 147.2, y: 10.7 }),
    plugPack({ x: 173.6, y: 9 }), consolePort({ face: 'rear', x: 185.6, y: 7.7 })] }),
  // Takes a round plug on the front, bare wires in a screw terminal on its left-hand side, or both at once. The terminal is drawn just round the corner, on the back.
  make('rb5009', 'RB5009UG+S+IN', 'rb5009ug_s_in', { width: 220, height: 22, depth: 125, groups: [
    plugPack({ labels: ['DC1'], face: 'front', x: 24.9, y: 2.5 }), slots('sfp', 1, { labels: ['SFP+'], x: 36.8, y: 4.4 }), usb(1, { x: 55.3, y: 6.6 }),
    internet(74.3, { speed: 2500, y: 0.4 }), jacks('lan', 3, { start: 2, x: 90.7, y: 0.4 }), jacks('lan2', 4, { start: 5, x: 142.1, y: 0.4 }),
    plugPack({ id: 'dc2', labels: ['DC2 (side)'], x: 208, y: 5 })] }),

  rack('crs326-24g-2s', 'CRS326-24G-2S+RM', 'CRS326-24G-2SplusRM', 144, [
    consolePort({ x: 38.6, y: 23.4 }), jacks('lan', 24, { rows: 2, block: 4, x: 61.4, labels: upwards(24) }),
    slots('up', 2, { prefix: 'SFP+ ', block: 1, x: 252.4, y: 25.6 }), plugPack({ x: 432, y: 21.6 })]),
  // The gaps between its blocks of jacks are really 10 mm wider than this. MikroTik shows no picture of the back, but its drawing
  // has a clip there to hold a power lead, and the mains socket goes behind that.
  rack('crs328-24p-4s', 'CRS328-24P-4S+RM', 'crs328_24p_4s_rm', 300, [
    jacks('lan', 24, { rows: 2, block: 4, poe: 'at', x: 95, y: 11.4, labels: upwards(24) }), slots('up', 4, { rows: 2, x: 295, y: 13.8, labels: upwards(4, 'SFP+ ') }),
    consolePort({ x: 333.2, y: 25.5 }), mains(1, { x: 393.4 })]),
];

/** Product codes from the same pages, and the shorter names RouterOS gives, which leave off what kind of case it is. */
export const MIKROTIK_CODES: Codes = {
  'mikrotik-hex': ['RB750Gr3'],
  'mikrotik-hex-s': ['RB760iGS'],
  'mikrotik-rb4011': ['RB4011iGS+', 'RB4011iGS', 'RB4011'],
  'mikrotik-rb5009': ['RB5009UG+S+', 'RB5009'],
  'mikrotik-crs326-24g-2s': ['CRS326-24G-2S+'],
  'mikrotik-crs328-24p-4s': ['CRS328-24P-4S+'],
};
