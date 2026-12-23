// Synology storage boxes. Sockets, speeds and sizes are from Synology's own data sheets, and positions were measured on the photos in them.
// Left out: eSATA and expansion sockets, which only take Synology's drive boxes, and the round plug of models with a separate power brick.
import { RACK_UNIT, makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { frontUsb, jack, jacks, mains, rearLan as lan, rearUsb, twoMains } from './parts.ts';

type Size = [width: number, height: number, depth: number];
const FAST = { speed: 2500 };
const REAR = { face: 'rear' } as const;

const SHEETS = 'https://global.download.synology.com/download/Document/Hardware/DataSheet';
const make = (range: string, year: number, model: string, file: string, extra: Partial<Template>): Template => makeTemplate({
  id: `synology-${model.toLowerCase().replace('+', '-plus')}`, maker: 'Synology', model, kind: 'storage',
  source: `${SHEETS}/${range}/${year}-year/${model}/enu/${file}_Data_Sheet_enu.pdf`, ...extra,
});
const desk = (year: number, model: string, [width, height, depth]: Size, groups: PortGroup[], file = `Synology_${model}`): Template =>
  make('DiskStation', year, model, file, { form: 'desktop', width, height, depth, groups });
/** Until 2021 most files had the plus written out. */
const plus = (year: number, model: string, size: Size, groups: PortGroup[]): Template => desk(year, model, size, groups, `Synology_${model.replace('+', '_Plus')}`);
const rack = (year: number, model: string, units: number, depth: number, groups: PortGroup[]): Template =>
  make('RackStation', year, model, `Synology_${model}`, { units, height: units * RACK_UNIT - 0.8, depth, groups });

const ONE_BAY: Size = [71, 166, 224];
const TWO_BAY: Size = [108, 165, 232.2];
const TWO_BAY_PLUS: Size = [106, 166, 223];
const FOUR_BAY: Size = [199, 166, 223];
const FIVE_BAY: Size = [230, 166, 223];
const EIGHT_BAY: Size = [343, 166, 243];

/** On the smaller boxes the jacks lie on their side. Where a USB socket is really under them it is drawn just to the left. */
const oneJack = (x: number): PortGroup => jack('lan', 'LAN', { ...REAR, x });
const firstFast = (x: number): PortGroup[] => [lan(1, x, FAST), jacks('lan2', 1, { ...REAR, prefix: 'LAN ', start: 2, x: x + 14.1 })];

export const SYNOLOGY: Template[] = [
  desk(18, 'DS118', ONE_BAY, [rearUsb(2, 31.6, { rows: 2 }), oneJack(46.5)]),
  desk(24, 'DS124', ONE_BAY, [rearUsb(2, 32.2, { rows: 2 }), oneJack(47.9)]),

  plus(18, 'DS218+', TWO_BAY, [frontUsb(87), rearUsb(2, 23.8, { rows: 2 }), oneJack(39.9)]),
  plus(20, 'DS220+', TWO_BAY, [frontUsb(87), rearUsb(1, 7), lan(2, 21.2)]),
  desk(23, 'DS223', [108, 165, 232.7], [frontUsb(87), rearUsb(2, 23.3, { rows: 2 }), oneJack(39.8)]),
  { ...desk(23, 'DS223j', [100, 165, 225.5], [rearUsb(2, 30.3, { rows: 2 }), oneJack(46.6)]), finish: 'white' },
  desk(24, 'DS224+', TWO_BAY, [frontUsb(87), rearUsb(1, 7), lan(2, 21)], 'DS224+'),
  desk(25, 'DS225+', TWO_BAY, [frontUsb(87), rearUsb(1, 7), ...firstFast(20.9)]),
  plus(20, 'DS720+', TWO_BAY_PLUS, [frontUsb(85), lan(2, 19.7), rearUsb(1, 74.2)]),
  desk(23, 'DS723+', TWO_BAY_PLUS, [frontUsb(85), lan(2, 20)]),
  desk(25, 'DS725+', TWO_BAY_PLUS, [frontUsb(85), ...firstFast(19.7)]),

  plus(20, 'DS420+', FOUR_BAY, [frontUsb(178), rearUsb(1, 5.2), lan(2, 20)]),
  desk(23, 'DS423', [168, 184, 230], [lan(2, 45.8, { block: 1 }), rearUsb(2, 85.5, { rows: 2 })]),
  desk(23, 'DS423+', FOUR_BAY, [frontUsb(178), rearUsb(1, 5.2), lan(2, 19.6)]),
  desk(25, 'DS425+', FOUR_BAY, [frontUsb(178), rearUsb(1, 5.2), ...firstFast(19.6)]),
  plus(18, 'DS918+', FOUR_BAY, [frontUsb(178), lan(2, 20.1), rearUsb(1, 132.1)]),
  plus(20, 'DS920+', FOUR_BAY, [frontUsb(178), lan(2, 20.4), rearUsb(1, 132.3)]),
  desk(23, 'DS923+', FOUR_BAY, [frontUsb(178), lan(2, 20.1), rearUsb(1, 114.7)]),
  desk(25, 'DS925+', FOUR_BAY, [frontUsb(178), rearUsb(1, 5.2), lan(2, 19.6, FAST)]),

  plus(20, 'DS1520+', FIVE_BAY, [frontUsb(210), lan(4, 51.2), rearUsb(1, 109.6)]),
  desk(22, 'DS1522+', FIVE_BAY, [frontUsb(208), rearUsb(1, 110.3), lan(4, 124.9)]),
  desk(25, 'DS1525+', FIVE_BAY, [frontUsb(208), rearUsb(1, 6), lan(2, 20.7, FAST)]),
  plus(21, 'DS1621+', [282, 166, 243], [frontUsb(253.9), mains(1, { x: 10.5 }), rearUsb(2, 40, { block: 1 }), lan(4, 89.7)]),
  desk(21, 'DS1821+', EIGHT_BAY, [frontUsb(314), mains(1, { x: 14.6 }), lan(4, 106.1), rearUsb(3, 186, { block: 1 })]),
  desk(25, 'DS1825+', EIGHT_BAY, [frontUsb(314), mains(1, { x: 11.7 }), lan(1, 109.2, FAST), jacks('lan2', 1, { ...REAR, ...FAST, prefix: 'LAN ', start: 2, x: 144.3 }),
    rearUsb(2, 196, { block: 1 })]),

  rack(22, 'RS422+', 1, 327.5, [mains(1, { x: 78.9 }), lan(2, 288.7, { block: 1 }), rearUsb(1, 333.1)]),
  rack(19, 'RS819', 1, 327.5, [mains(1, { x: 95.7 }), lan(2, 300.7, { block: 1 }), rearUsb(2, 342, { rows: 2 })]),
  rack(22, 'RS822+', 1, 492.6, [mains(1, { x: 70 }), lan(4, 255.2), rearUsb(2, 375.4, { block: 1 })]),
  rack(22, 'RS822RP+', 1, 518.6, [...twoMains(37.1, 120.8), lan(4, 255.2), rearUsb(2, 375.4, { block: 1 })]),
  rack(21, 'RS1221+', 2, 306.6, [mains(1, { x: 140 }), rearUsb(2, 231.5, { rows: 2 }), lan(4, 250.9)]),
  // The second power supply is really underneath the network jacks, so the jacks are drawn about 3 cm further right.
  rack(21, 'RS1221RP+', 2, 407.5, [...twoMains(163.4, 248.8), rearUsb(2, 231.5, { rows: 2 }), lan(4, 279)]),
  rack(23, 'RS2423+', 2, 552, [mains(1, { x: 54 }), lan(2, 206.3, { block: 1 }), jacks('lan2', 1, { ...REAR, prefix: 'LAN ', start: 3, speed: 10000, x: 246.2 }),
    rearUsb(2, 306.9, { rows: 2 })]),
];
