// HPE Aruba switches: Instant On 1830, 1930 and 1960, the older 2530 and 2930F, and the CX 6100 and 6200F.
// Ports, PoE and sizes are from HPE's QuickSpecs for each range. Positions were measured on the photos in them (straightened
// first where the photo was taken at an angle) and on the drawings in the 2530 installation guide.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, slots, usb, type Codes } from './parts.ts';

type Face = Partial<Template> & { groups: PortGroup[] };
const doc = (code: string): string => `https://support.hpe.com/hpesc/public/api/document/${code}`;
const range = (prefix: string, finish: Template['finish'], source: string) => (name: string, model: string, depth: number, face: Face): Template =>
  makeTemplate({ id: `aruba-${prefix}-${name}`, maker: 'HPE Aruba', model, kind: 'switch', finish, depth, source, ...face });

/** Rack models fix the jacks at their real place. With 48 there is no room left to choose, so those are laid out by themselves. */
const two = (count: 24 | 48, poe: Poe, x: number | null = null): PortGroup => jacks('lan', count, { rows: 2, block: 6, poe, x });
/** Four slots in a square, numbered on from the jacks. */
const square = (start: number, x: number | null = null, extra: Partial<PortGroup> = {}): PortGroup => slots('up', 4, { rows: 2, start, x, ...extra });
/** A row of two with a gap between, 10 Gb/s unless told otherwise. */
const pair = (start: number, x: number, extra: Partial<PortGroup> = {}): PortGroup => slots('up', 2, { start, block: 1, x, ...extra });
const small = (width: number, height = 43.9) => ({ form: 'desktop', width, height }) as const;
const GIG = { speed: 1000 };

/* ------------------------------------------------------------------ Instant On, for small offices */

const i1830 = range('1830', 'white', doc('a50004271enw'));
const i1930 = range('1930', 'white', doc('a50000620enw'));
const i1960 = range('1960', 'white', doc('a50002593enw'));

/** The 1960s have two 10 Gb/s jacks and two 10 Gb/s slots, each pair one above the other. */
const uplinks1960 = (start: number, x: [number | null, number | null] = [null, null]): PortGroup[] => [
  jacks('up', 2, { rows: 2, start, speed: 10_000, role: 'uplink', x: x[0] }), slots('up2', 2, { rows: 2, start: start + 2, x: x[1] })];

const INSTANT_ON: Template[] = [
  i1830('8g', 'Instant On 1830 8G', 157, { ...small(173, 39.1), groups: [jacks('lan', 8, { block: 4, x: 14.7 })] }), // port 1 can take its power from another switch
  i1830('8g-poe', 'Instant On 1830 8G PoE', 195, { ...small(245), groups: [jacks('lan', 4, { poe: 'at', x: 83.7 }), jacks('lan2', 4, { start: 5, x: 151.3 }), mains()] }),
  i1830('24g', 'Instant On 1830 24G 2SFP', 216, { groups: [two(24, 'none', 207.7), pair(25, 389.3, GIG), mains()] }),
  i1830('24g-poe', 'Instant On 1830 24G PoE 2SFP', 253, {
    groups: [jacks('lan', 12, { rows: 2, poe: 'at', x: 207.7 }), jacks('lan2', 12, { rows: 2, start: 13, x: 296.9 }), pair(25, 389.3, GIG), mains()] }),
  i1830('48g', 'Instant On 1830 48G 4SFP', 253, { groups: [two(48, 'none'), square(49, null, GIG), mains()] }),
  i1830('48g-poe', 'Instant On 1830 48G PoE 4SFP', 351, {
    groups: [two(24, 'at'), jacks('lan2', 24, { rows: 2, block: 6, start: 25 }), square(49, null, GIG), mains()] }),

  i1930('8g', 'Instant On 1930 8G 2SFP', 159.5, { ...small(254), groups: [jacks('lan', 8, { block: 4, x: 49 }), pair(9, 181.8, GIG)] }),
  i1930('8g-poe', 'Instant On 1930 8G PoE 2SFP', 159.5, { ...small(254), groups: [jacks('lan', 8, { block: 4, poe: 'at', x: 50 }), pair(9, 183.2, GIG), mains()] }),
  i1930('24g', 'Instant On 1930 24G 4SFP+', 221.5, { groups: [two(24, 'none', 208), square(25, 391.7, { block: 1 }), mains()] }),
  i1930('24g-poe', 'Instant On 1930 24G PoE 4SFP+', 264.7, { groups: [two(24, 'at', 208), square(25, 391.7, { block: 1 }), mains()] }),
  i1930('48g', 'Instant On 1930 48G 4SFP+', 282.4, { groups: [two(48, 'none'), square(49), mains()] }),
  i1930('48g-poe', 'Instant On 1930 48G PoE 4SFP+', 322.6, { groups: [two(48, 'at'), square(49), mains()] }),

  i1960('12xgt', 'Instant On 1960 12XGT 4SFP+', 350.5, {
    groups: [jacks('lan', 12, { block: 4, speed: 10_000, x: 157.7 }), slots('up', 4, { block: 1, start: 13, x: 350.7 }), mains()] }),
  i1960('24g', 'Instant On 1960 24G 2XGT 2SFP+', 350.5, { groups: [two(24, 'none', 208), ...uplinks1960(25, [389.9, 411]), mains()] }),
  i1960('24g-poe', 'Instant On 1960 24G PoE 2XGT 2SFP+', 350.5, {
    groups: [jacks('lan', 4, { rows: 2, poe: 'bt', x: 208 }), jacks('lan2', 8, { rows: 2, start: 5, poe: 'at', x: 236.2 }),
      jacks('lan3', 12, { rows: 2, start: 13, poe: 'at', x: 297.2 }), ...uplinks1960(25, [389.9, 411]), mains()] }),
  i1960('48g', 'Instant On 1960 48G 2XGT 2SFP+', 350.5, { groups: [two(48, 'none'), ...uplinks1960(49), mains()] }),
  i1960('48g-poe', 'Instant On 1960 48G PoE 2XGT 2SFP+', 402.75, {
    groups: [jacks('lan', 8, { rows: 2, poe: 'bt' }), jacks('lan2', 4, { rows: 2, start: 9, poe: 'at' }),
      jacks('lan3', 36, { rows: 2, block: 6, start: 13, poe: 'at' }), ...uplinks1960(49), mains()] }),
];

/* ------------------------------------------------------------------ 2530 and 2930F */

const a2530 = range('2530', 'graphite', doc('c04623600'));
const a2930 = range('2930f', 'graphite', doc('c05052929'));

/** Ports 9 and 10 are there twice, as a jack (9T) and as a slot (9S). Only one of each pair works at a time. */
const eight2530 = (poe: Poe): Face => ({ ...small(254, 44), groups: [
  consolePort({ x: 5.7 }), jacks('lan', 8, { rows: 2, poe, x: 84.8 }),
  jacks('lan2', 2, { labels: ['9T', '10T'], block: 1, x: 160.6 }), pair(9, 208.3, { ...GIG, labels: ['9S', '10S'] })] });
/** On rack models the console is really at the far left, where the name goes, so it moves a little to the right. */
const ASIDE = 97;
const gig2530 = (count: 24 | 48, poe: Poe, power: number): Face => count === 24
  ? { groups: [consolePort({ x: ASIDE }), two(24, poe, 247), square(25, 421.5, GIG), mains(1, { x: power })] }
  : { groups: [consolePort(), two(48, poe), square(49, null, GIG), mains(1, { x: power })] };
const fast2530 = (poe: Poe): Face => ({ groups: [
  consolePort({ x: ASIDE }), jacks('lan', 24, { rows: 2, block: 6, speed: 100, poe, x: 188.5 }),
  jacks('lan2', 2, { start: 25, block: 1, role: 'uplink', x: 367.6 }), pair(27, 414.3, GIG), mains(1, { x: 403 })] });

/** On these the slots are at the far left, so they move aside for the name too. */
const rack2930 = (count: 24 | 48, poe: Poe, extra: Partial<PortGroup> = {}): Face => count === 24
  ? { groups: [square(25, ASIDE, extra), two(24, poe, 248), consolePort({ x: 432.4 }), mains()] }
  : { groups: [square(49, null, extra), two(48, poe), consolePort(), mains()] };

const CAMPUS: Template[] = [
  a2530('8g', '2530-8G', 159.5, eight2530('none')),
  a2530('8g-poe', '2530-8G-PoE+', 159.5, eight2530('at')),
  a2530('24', '2530-24', 246.1, fast2530('none')),
  a2530('24-poe', '2530-24-PoE+', 322.6, fast2530('at')),
  a2530('24g', '2530-24G', 246.1, gig2530(24, 'none', 403)),
  a2530('24g-poe', '2530-24G-PoE+', 322.6, gig2530(24, 'at', 403)),
  a2530('48g', '2530-48G', 246.1, gig2530(48, 'none', 403)),
  a2530('48g-poe', '2530-48G-PoE+', 322.6, gig2530(48, 'at', 421.3)),

  a2930('8g-poe-2sfp-plus', '2930F 8G PoE+ 2SFP+', 254, { ...small(254), groups: [
    pair(9, 12), jacks('lan', 8, { rows: 2, poe: 'at', x: 110.3 }), consolePort({ x: 224 }), mains()] }),
  a2930('12g-poe-2sfp-plus', '2930F 12G PoE+ 2G/2SFP+', 254, { ...small(254), groups: [
    pair(15, 22), jacks('lan2', 2, { start: 13, block: 1, role: 'uplink', x: 79.8 }), jacks('lan', 12, { rows: 2, poe: 'at', x: 124.4 }), consolePort({ x: 224 }), mains()] }),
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
const rack6100 = (count: 24 | 48, poe: Poe): Face => count === 24
  ? { groups: [square(25, ASIDE, { block: 1 }), two(24, poe, 255.5), usb(1, { x: 437 }), mains()] }
  : { groups: [square(49), two(48, poe), usb(1), mains()] };
/** The management jack really sits above the USB socket. With 48 ports there is only room for the jack. */
const rack6200 = (count: 24 | 48, poe: Poe): Face => count === 24
  ? { groups: [two(24, poe, 215.5), square(25, 399.5), jack('mgmt', 'Mgmt', { role: 'management', x: 432 }), usb(1, { x: 446.3 }), mains()] }
  : { groups: [two(48, poe), square(49), jack('mgmt', 'Mgmt', { role: 'management' }), mains()] };

const CX: Template[] = [
  a6100('12g-poe', 'CX 6100 12G PoE 2G/2SFP+', 255, { ...small(254), groups: [
    pair(15, 19.7), jacks('lan2', 2, { start: 13, block: 1, role: 'uplink', x: 75.7 }), jacks('lan', 12, { rows: 2, poe: 'at', x: 121.4 }), usb(1, { x: 228.5 }), mains()] }),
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
