// HPE Aruba switches: Instant On 1830, 1930 and 1960, the older 2530 and 2930F, and the CX 6100 and 6200F.
// Ports, PoE and sizes are from HPE's QuickSpecs for each range. Positions were measured on the photos in them (straightened
// first where the photo was taken at an angle) and on the drawings in the 2530 installation guide. Only that guide shows the
// back. The photos of the other ranges show no power socket on the front, so it is drawn on the back, but its place there is not known.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, plugPack, slots, usb, usbConsole, type Codes } from './parts.ts';

type Face = Partial<Template> & { groups: PortGroup[] };
const doc = (code: string): string => `https://support.hpe.com/hpesc/public/api/document/${code}`;
const range = (prefix: string, finish: Template['finish'], source: string) => (name: string, model: string, depth: number, face: Face): Template =>
  makeTemplate({ id: `aruba-${prefix}-${name}`, maker: 'HPE Aruba', model, kind: 'switch', finish, depth, source, ...face });

const two = (count: 24 | 48, poe: Poe, x: number, y: number): PortGroup => jacks('lan', count, { rows: 2, block: 6, poe, x, y });
/** Four slots in a square, numbered on from the jacks. */
const square = (start: number, x: number, y: number, extra: Partial<PortGroup> = {}): PortGroup => slots('up', 4, { rows: 2, start, x, y, ...extra });
/** A row of two with a gap between, 10 Gb/s unless told otherwise. Really they are up to 9 mm further apart, so they are drawn evenly about their middle. */
const pair = (start: number, x: number, y: number, extra: Partial<PortGroup> = {}): PortGroup => slots('up', 2, { start, block: 1, x, y, ...extra });
const small = (width: number, height = 43.9) => ({ form: 'desktop', width, height }) as const;
const GIG = { speed: 1000 };

/* ------------------------------------------------------------------ Instant On, for small offices */

const i1830 = range('1830', 'white', doc('a50004271enw'));
const i1930 = range('1930', 'white', doc('a50000620enw'));
const i1960 = range('1960', 'white', doc('a50002593enw'));

/** The 1960s have two 10 Gb/s jacks and two 10 Gb/s slots, each pair one above the other. */
const uplinks1960 = (start: number): PortGroup[] => [
  jacks('up', 2, { rows: 2, start, speed: 10_000, role: 'uplink', x: 390.3, y: 10.9 }), slots('up2', 2, { rows: 2, start: start + 2, x: 411.2, y: 13.8 })];

const INSTANT_ON: Template[] = [
  // Port 1 can take its power from another switch instead of the plug pack. It gives none out, so it isn't marked as PoE.
  i1830('8g', 'Instant On 1830 8G', 157, { ...small(173, 39.1), groups: [jacks('lan', 8, { block: 4, x: 14.5, y: 17.5 }), plugPack()] }),
  i1830('8g-poe', 'Instant On 1830 8G PoE', 195, { ...small(245), groups: [
    jacks('lan', 4, { poe: 'at', x: 83.3, y: 22.2 }), jacks('lan2', 4, { start: 5, x: 151.6, y: 22.2 }), mains()] }),
  i1830('24g', 'Instant On 1830 24G 2SFP', 216, { groups: [two(24, 'none', 207.7, 9.4), pair(25, 390.2, 25.6, GIG), mains()] }),
  i1830('24g-poe', 'Instant On 1830 24G PoE 2SFP', 253, { groups: [
    jacks('lan', 12, { rows: 2, poe: 'at', x: 207.9, y: 9.4 }), jacks('lan2', 12, { rows: 2, start: 13, x: 296.8, y: 9.4 }), pair(25, 390.2, 25.6, GIG), mains()] }),
  i1830('48g', 'Instant On 1830 48G 4SFP', 253, { groups: [two(48, 'none', 29.7, 9.4), square(49, 389.7, 11.8, GIG), mains()] }),
  i1830('48g-poe', 'Instant On 1830 48G PoE 4SFP', 351, { groups: [
    two(24, 'at', 30.2, 9.4), jacks('lan2', 24, { rows: 2, block: 6, start: 25, x: 207.8, y: 9.4 }), square(49, 389.7, 11.8, GIG), mains()] }),

  i1930('8g', 'Instant On 1930 8G 2SFP', 159.5, { ...small(254), groups: [jacks('lan', 8, { block: 4, x: 49.2, y: 22.8 }), pair(9, 182.3, 26.2, GIG), plugPack()] }),
  i1930('8g-poe', 'Instant On 1930 8G PoE 2SFP', 159.5, { ...small(254), groups: [
    jacks('lan', 8, { block: 4, poe: 'at', x: 50.4, y: 23.1 }), pair(9, 183.4, 26.3, GIG), mains()] }),
  i1930('24g', 'Instant On 1930 24G 4SFP+', 221.5, { groups: [two(24, 'none', 208, 10.3), square(25, 391.7, 12.7, { block: 1 }), mains()] }),
  i1930('24g-poe', 'Instant On 1930 24G PoE 4SFP+', 264.7, { groups: [two(24, 'at', 208, 10.3), square(25, 391.7, 12.7, { block: 1 }), mains()] }),
  i1930('48g', 'Instant On 1930 48G 4SFP+', 282.4, { groups: [two(48, 'none', 29.8, 10.2), square(49, 392.3, 12.7, { block: 1 }), mains()] }),
  i1930('48g-poe', 'Instant On 1930 48G PoE 4SFP+', 322.6, { groups: [two(48, 'at', 29.8, 10.2), square(49, 392.3, 12.7, { block: 1 }), mains()] }),

  i1960('12xgt', 'Instant On 1960 12XGT 4SFP+', 350.5, {
    groups: [jacks('lan', 12, { block: 4, speed: 10_000, x: 157.3, y: 24.2 }), slots('up', 4, { block: 1, start: 13, x: 350.1, y: 27.2 }), mains()] }),
  i1960('24g', 'Instant On 1960 24G 2XGT 2SFP+', 350.5, { groups: [two(24, 'none', 208.6, 11.5), ...uplinks1960(25), mains()] }),
  i1960('24g-poe', 'Instant On 1960 24G PoE 2XGT 2SFP+', 350.5, {
    groups: [jacks('lan', 4, { rows: 2, poe: 'bt', x: 208.6, y: 11.5 }), jacks('lan2', 8, { rows: 2, start: 5, poe: 'at', x: 236.8, y: 11.5 }),
      jacks('lan3', 12, { rows: 2, start: 13, poe: 'at', x: 298, y: 11.5 }), ...uplinks1960(25), mains()] }),
  i1960('48g', 'Instant On 1960 48G 2XGT 2SFP+', 350.5, { groups: [two(48, 'none', 29.9, 11.4), ...uplinks1960(49), mains()] }),
  i1960('48g-poe', 'Instant On 1960 48G PoE 2XGT 2SFP+', 402.75, {
    groups: [jacks('lan', 8, { rows: 2, poe: 'bt', x: 28.7, y: 11.4 }), jacks('lan2', 4, { rows: 2, start: 9, poe: 'at', x: 85.1, y: 11.4 }),
      jacks('lan3', 36, { rows: 2, block: 6, start: 13, poe: 'at', x: 118.8, y: 11.4 }), ...uplinks1960(49), mains()] }),
];

/* ------------------------------------------------------------------ 2530 and 2930F */

const a2530 = range('2530', 'graphite', doc('c04623600'));
const a2930 = range('2930f', 'graphite', doc('c05052929'));

/** All of these have two consoles, an RJ45 one and a micro-USB one. Only one works at a time. */
const consoles = (x: number, y: number, usbX: number, usbY: number): PortGroup[] => [consolePort({ x, y }), usbConsole(usbX, usbY)];

/** Ports 9 and 10 are there twice, as a jack (9T) and as a slot (9S). Only one of each pair works at a time. */
const eight2530 = (poe: Poe): Face => ({ ...small(254, 44), groups: [
  ...consoles(6.7, 25.7, 41.5, 32.2), jacks('lan', 8, { rows: 2, poe, x: 85.2, y: 10.8 }),
  jacks('lan2', 2, { labels: ['9T', '10T'], block: 1, x: 160, y: 23.4 }), pair(9, 207.4, 27.1, { ...GIG, labels: ['9S', '10S'] }), plugPack({ x: 230.9, y: 25 })] });
const BACK_2530 = mains(1, { x: 402.2, y: 11.8 });
const gig2530 = (count: 24 | 48, poe: Poe, power = BACK_2530): Face => ({ groups: [
  ...(count === 24 ? consoles(26.1, 26.1, 61, 32.4) : consoles(26.2, 25.9, 49.4, 13.6)),
  two(count, poe, count === 24 ? 243.2 : 64.8, 10.9), square(count + 1, count === 24 ? 420.5 : 421, 13.2, GIG), power] });
const fast2530 = (poe: Poe): Face => ({ groups: [
  ...consoles(26.1, 26.1, 61, 32.3), jacks('lan', 24, { rows: 2, block: 6, speed: 100, poe, x: 190.2, y: 10.9 }),
  jacks('lan2', 2, { start: 25, block: 1, role: 'uplink', x: 370, y: 23.6 }), pair(27, 416.7, 27.2, GIG), BACK_2530] });

/** The slots are at the far left. The consoles are at the far right, the micro-USB one under the other. */
const rack2930 = (count: 24 | 48, poe: Poe, extra: Partial<PortGroup> = {}): Face => ({ groups: [
  square(count + 1, 26.4, 14, { block: 1, ...extra }), two(count, poe, count === 24 ? 248.4 : 68.5, 10.9), ...consoles(433.3, 23.6, 433.2, 36.2), mains()] });

const CAMPUS: Template[] = [
  a2530('8g', '2530-8G', 159.5, eight2530('none')),
  a2530('8g-poe', '2530-8G-PoE+', 159.5, eight2530('at')),
  a2530('24', '2530-24', 246.1, fast2530('none')),
  a2530('24-poe', '2530-24-PoE+', 322.6, fast2530('at')),
  a2530('24g', '2530-24G', 246.1, gig2530(24, 'none')),
  a2530('24g-poe', '2530-24G-PoE+', 322.6, gig2530(24, 'at')),
  a2530('48g', '2530-48G', 246.1, gig2530(48, 'none')),
  a2530('48g-poe', '2530-48G-PoE+', 322.6, gig2530(48, 'at', mains(1, { x: 420, y: 11 }))),

  // The 8G runs from a separate power supply (54 V). All the other 2930Fs have theirs inside.
  a2930('8g-poe-2sfp-plus', '2930F 8G PoE+ 2SFP+', 254, { ...small(254), groups: [
    pair(9, 11.8, 28.4), jacks('lan', 8, { rows: 2, poe: 'at', x: 110, y: 11.1 }), ...consoles(223.9, 23.5, 224.2, 36), plugPack({ id: 'in' })] }),
  a2930('12g-poe-2sfp-plus', '2930F 12G PoE+ 2G/2SFP+', 254, { ...small(254), groups: [
    pair(15, 22, 28.3), jacks('lan2', 2, { start: 13, block: 1, role: 'uplink', x: 79.8, y: 24.2 }),
    jacks('lan', 12, { rows: 2, poe: 'at', x: 124.7, y: 11.2 }), ...consoles(223.9, 23.5, 224.2, 36), mains()] }),
  a2930('24g-4sfp', '2930F 24G 4SFP', 200.2, rack2930(24, 'none', GIG)),
  a2930('24g-4sfp-plus', '2930F 24G 4SFP+', 200.2, rack2930(24, 'none')),
  a2930('24g-poe-4sfp', '2930F 24G PoE+ 4SFP', 304.2, rack2930(24, 'at', GIG)),
  a2930('24g-poe-4sfp-plus', '2930F 24G PoE+ 4SFP+', 304.2, rack2930(24, 'at')),
  a2930('48g-4sfp', '2930F 48G 4SFP', 246.3, rack2930(48, 'none', GIG)),
  a2930('48g-4sfp-plus', '2930F 48G 4SFP+', 246.3, rack2930(48, 'none')),
  a2930('48g-poe-4sfp', '2930F 48G PoE+ 4SFP', 304.2, rack2930(48, 'at', GIG)),
  a2930('48g-poe-4sfp-plus', '2930F 48G PoE+ 4SFP+', 304.2, rack2930(48, 'at')),
];

/* ------------------------------------------------------------------ CX 6100 and 6200F */

const a6100 = range('6100', 'graphite', doc('a00021859enw'));
const a6200 = range('6200f', 'graphite', doc('a00059762enw'));
/** The console is a USB-C socket. */
const usbCConsole = (x: number, y: number): PortGroup => consolePort({ kind: 'usb', x, y });
/** The ordinary USB socket really stands upright. It is drawn flat in the upper half of its place, which leaves room for the name of the console. */
const auxPort = (x: number, y: number): PortGroup => usb(1, { labels: ['Aux Port'], x, y });
const rack6100 = (count: 24 | 48, poe: Poe): Face => ({ groups: [
  square(count + 1, 28.4, 14.4, { block: 1 }), two(count, poe, count === 24 ? 256 : 76.5, 11.4), auxPort(437, 25), usbCConsole(446, 37.5), mains()] });
/** The management jack stands above the USB socket. A later batch, with codes ending in B, has an RJ45 console as well. */
const rack6200 = (count: 24 | 48, poe: Poe): Face => ({ groups: [
  two(count, poe, count === 24 ? 215.3 : 33.9, 10.6), square(count + 1, 399.6, 13), usbCConsole(428.5, 2),
  jack('mgmt', 'Mgmt', { role: 'management', x: 437.3, y: 14.2 }), usb(1, { x: 437.3, y: 28.7 }), mains()] });

const CX: Template[] = [
  a6100('12g-poe', 'CX 6100 12G PoE 2G/2SFP+', 255, { ...small(254), groups: [
    pair(15, 19.6, 26.6), jacks('lan2', 2, { start: 13, block: 1, role: 'uplink', x: 75.7, y: 23.2 }),
    jacks('lan', 12, { rows: 2, poe: 'at', x: 121.2, y: 10.6 }), auxPort(228.4, 24.1), usbCConsole(237.3, 36.6), mains()] }),
  a6100('24g', 'CX 6100 24G 4SFP+', 201.2, rack6100(24, 'none')),
  a6100('24g-poe', 'CX 6100 24G PoE 4SFP+', 268.2, rack6100(24, 'at')),
  a6100('48g', 'CX 6100 48G 4SFP+', 247.4, rack6100(48, 'none')),
  a6100('48g-poe', 'CX 6100 48G PoE 4SFP+', 304.8, rack6100(48, 'at')),
  a6200('24g', 'CX 6200F 24G 4SFP+', 327, rack6200(24, 'none')),
  a6200('24g-poe', 'CX 6200F 24G PoE 4SFP+', 327, rack6200(24, 'at')),
  a6200('48g', 'CX 6200F 48G 4SFP+', 327, rack6200(48, 'none')),
  a6200('48g-poe', 'CX 6200F 48G PoE 4SFP+', 327, rack6200(48, 'at')),
];

export const ARUBA: Template[] = [...INSTANT_ON, ...CAMPUS, ...CX];

/**
 * Order codes and full names from the same QuickSpecs. One face can have several codes: a B at the end is a later batch,
 * and some come with a bigger power supply. The switches themselves write PoE+ as PoEP.
 */
export const ARUBA_CODES: Codes = {
  'aruba-1830-8g': ['JL810A'],
  'aruba-1830-8g-poe': ['JL811A', 'Instant On 1830 8G 4p Class4 PoE 65W'],
  'aruba-1830-24g': ['JL812A'],
  'aruba-1830-24g-poe': ['JL813A', 'Instant On 1830 24G 12p Class4 PoE 2SFP 195W'],
  'aruba-1830-48g': ['JL814A'],
  'aruba-1830-48g-poe': ['JL815A', 'Instant On 1830 48G 24p Class4 PoE 4SFP 370W'],
  'aruba-1930-8g': ['JL680A'],
  'aruba-1930-8g-poe': ['JL681A', 'Instant On 1930 8G Class4 PoE 2SFP 124W'],
  'aruba-1930-24g': ['JL682A', 'Instant On 1930 24G 4SFP/SFP+'],
  'aruba-1930-24g-poe': ['JL683A', 'JL683B', 'JL684A', 'JL684B', 'Instant On 1930 24G Class4 PoE 4SFP/SFP+ 195W', 'Instant On 1930 24G Class4 PoE 4SFP/SFP+ 370W'],
  'aruba-1930-48g': ['JL685A', 'Instant On 1930 48G 4SFP/SFP+'],
  'aruba-1930-48g-poe': ['JL686A', 'JL686B', 'Instant On 1930 48G Class4 PoE 4SFP/SFP+ 370W'],
  'aruba-1960-12xgt': ['JL805A'],
  'aruba-1960-24g': ['JL806A'],
  'aruba-1960-24g-poe': ['JL807A', 'Instant On 1960 24G 20p Class4 4p Class6 PoE 2XGT 2SFP+ 370W'],
  'aruba-1960-48g': ['JL808A'],
  'aruba-1960-48g-poe': ['JL809A', 'Instant On 1960 48G 40p Class4 8p Class6 PoE 2XGT 2SFP+ 600W'],
  'aruba-2530-8g': ['J9777A'],
  'aruba-2530-8g-poe': ['J9774A', '2530-8G-PoEP'],
  'aruba-2530-24': ['J9782A'],
  'aruba-2530-24-poe': ['J9779A', '2530-24-PoEP'],
  'aruba-2530-24g': ['J9776A'],
  'aruba-2530-24g-poe': ['J9773A', '2530-24G-PoEP'],
  'aruba-2530-48g': ['J9775A'],
  'aruba-2530-48g-poe': ['J9772A', '2530-48G-PoEP'],
  'aruba-2930f-8g-poe-2sfp-plus': ['JL258A', 'JL692A'],
  'aruba-2930f-12g-poe-2sfp-plus': ['JL693A'],
  'aruba-2930f-24g-4sfp': ['JL259A'],
  'aruba-2930f-24g-4sfp-plus': ['JL253A'],
  'aruba-2930f-24g-poe-4sfp': ['JL261A'],
  'aruba-2930f-24g-poe-4sfp-plus': ['JL255A', 'JL263A'],
  'aruba-2930f-48g-4sfp': ['JL260A'],
  'aruba-2930f-48g-4sfp-plus': ['JL254A'],
  'aruba-2930f-48g-poe-4sfp': ['JL262A', 'JL557A', '2930F 48G PoE+ 4SFP 740W'],
  'aruba-2930f-48g-poe-4sfp-plus': ['JL256A', 'JL264A', 'JL558A', 'JL559A', '2930F 48G PoE+ 4SFP+ 740W'],
  'aruba-6100-12g-poe': ['JL679A', 'CX 6100 12G Class4 PoE 2G/2SFP+ 139W'],
  'aruba-6100-24g': ['JL678A'],
  'aruba-6100-24g-poe': ['JL677A', 'CX 6100 24G Class4 PoE 4SFP+ 370W'],
  'aruba-6100-48g': ['JL676A'],
  'aruba-6100-48g-poe': ['JL675A', 'R9Y04A', 'CX 6100 48G Class4 PoE 4SFP+ 370W', 'CX 6100 48G Class4 PoE 4SFP+ 740W'],
  'aruba-6200f-24g': ['JL724A', 'JL724B'],
  'aruba-6200f-24g-poe': ['JL725A', 'JL725B', 'CX 6200F 24G Class4 PoE 4SFP+ 370W'],
  'aruba-6200f-48g': ['JL726A', 'JL726B'],
  'aruba-6200f-48g-poe': ['JL727A', 'JL727B', 'JL728A', 'JL728B', 'CX 6200F 48G Class4 PoE 4SFP+ 370W', 'CX 6200F 48G Class4 PoE 4SFP+ 740W'],
};
