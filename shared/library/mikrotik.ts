// MikroTik routers and switches. Ports, PoE and sizes are from MikroTik's product pages, and positions were measured on the
// dimension drawings and photos there. Power goes in by a plug pack unless there is a mains socket below.
// MikroTik also has its own kind of power over the cable. Only the ports that give out the standard kind are marked as PoE.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jacks, mains, slots, usb, type Codes } from './parts.ts';

type Box = Partial<Template> & { groups: PortGroup[] };
const make = (id: string, model: string, page: string, box: Box): Template =>
  makeTemplate({ id: `mikrotik-${id}`, maker: 'MikroTik', model, kind: 'firewall', form: 'desktop', source: `https://mikrotik.com/product/${page}`, ...box });
const rack = (id: string, model: string, page: string, depth: number, groups: PortGroup[]): Template =>
  make(id, model, page, { kind: 'switch', form: 'rack', units: 1, width: 482.6, height: 43.65, finish: 'white', depth, groups });

/** The first jack is the internet one, as it comes out of the box. The hEX prints Internet over it and the RB5009 2.5G, but RouterOS calls it port 1 on all of them. */
const internet = (x: number, extra: Partial<PortGroup> = {}): PortGroup => jacks('wan', 1, { role: 'wan', x, ...extra });
const small = { width: 113, height: 28, depth: 89 };

export const MIKROTIK: Template[] = [
  // Both of these also have a USB socket, on the side.
  make('hex', 'hEX', 'RB750Gr3', { ...small, finish: 'white', groups: [internet(36.6), jacks('lan', 4, { start: 2, x: 50.7 })] }),
  make('hex-s', 'hEX S', 'hex_s', { ...small, finish: 'graphite', groups: [
    slots('sfp', 1, { labels: ['SFP'], speed: 1000, role: 'wan', x: 18.3 }), internet(37.1), jacks('lan', 4, { start: 2, x: 51.2 })] }),
  // Comes with ears so it can bolt to a rack, but the box itself is this size.
  make('rb4011', 'RB4011iGS+RM', 'rb4011igs_rm', { width: 228, height: 30, depth: 120, groups: [
    slots('sfp', 1, { labels: ['SFP+'], x: 25.2 }), internet(45.2), jacks('lan', 4, { start: 2, x: 59.3 }), jacks('lan2', 5, { start: 6, x: 147.2 }),
    consolePort({ face: 'rear', x: 185.4 })] }),
  make('rb5009', 'RB5009UG+S+IN', 'rb5009ug_s_in', { width: 220, height: 22, depth: 125, groups: [
    slots('sfp', 1, { labels: ['SFP+'], x: 37.3 }), usb(1, { x: 55.5 }), internet(78.7, { speed: 2500 }), jacks('lan', 3, { start: 2, x: 92.8 }),
    jacks('lan2', 4, { start: 5, x: 139.7 })] }),

  // The jacks are really about 55 mm further left, with the console under the name.
  rack('crs326-24g-2s', 'CRS326-24G-2S+RM', 'CRS326-24G-2SplusRM', 144, [
    consolePort({ x: 97 }), jacks('lan', 24, { rows: 2, block: 4, x: 114 }), slots('up', 2, { prefix: 'SFP+ ', block: 1, x: 304 })]),
  rack('crs328-24p-4s', 'CRS328-24P-4S+RM', 'crs328_24p_4s_rm', 300, [
    jacks('lan', 24, { rows: 2, block: 4, poe: 'at', x: 94.8 }), slots('up', 4, { rows: 2, prefix: 'SFP+ ', x: 295.3 }), consolePort({ x: 333.4 }), mains(1, { x: 395 })]),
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
