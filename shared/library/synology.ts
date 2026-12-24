// Synology storage boxes. Sockets, speeds and sizes are from Synology's own data sheets, and positions were measured on the photos in them.
// Left out: eSATA and expansion sockets, which only take Synology's drive boxes, and empty card slots.
import { RACK_UNIT, makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { frontUsb, jack, jacks, mains, plugPack, rearLan, rearSerial, rearUsb, twoMains } from './parts.ts';

type Size = [width: number, height: number, depth: number];
const FAST = { speed: 2500 };
const REAR = { face: 'rear' } as const;

/** Drives that slide out of the front. The smallest boxes have to be opened up to get at theirs. */
const DRIVES: Record<string, number> = {
  DS118: 0, DS124: 0, DS223j: 0, 'DS218+': 2, 'DS220+': 2, DS223: 2, 'DS224+': 2, 'DS225+': 2, 'DS720+': 2, 'DS723+': 2, 'DS725+': 2,
  'DS420+': 4, DS423: 4, 'DS423+': 4, 'DS425+': 4, 'DS918+': 4, 'DS920+': 4, 'DS923+': 4, 'DS925+': 4, 'DS1520+': 5, 'DS1522+': 5, 'DS1525+': 5, 'DS1621+': 6, 'DS1821+': 8, 'DS1825+': 8,
  'RS422+': 4, RS819: 4, 'RS822+': 4, 'RS822RP+': 4, 'RS1221+': 8, 'RS1221RP+': 8, 'RS2423+': 12,
};
const SHEETS = 'https://global.download.synology.com/download/Document/Hardware/DataSheet';
const make = (range: string, year: number, model: string, file: string, extra: Partial<Template>): Template => makeTemplate({
  id: `synology-${model.toLowerCase().replace('+', '-plus')}`, maker: 'Synology', model, kind: 'storage', drives: DRIVES[model],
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
const SIX_BAY: Size = [282, 166, 243];
const EIGHT_BAY: Size = [343, 166, 243];

// Below, x is millimetres from the left of the face and y is millimetres from the top.
const lan = (count: number, x: number, y: number, extra: Partial<PortGroup> = {}): PortGroup => rearLan(count, x, { y, ...extra });
const oneJack = (x: number, y: number): PortGroup => jack('lan', 'LAN', { ...REAR, x, y });
/** The first jack is the faster one. */
const firstFast = (x: number, y: number): PortGroup[] => [lan(1, x, y, FAST), jacks('lan2', 1, { ...REAR, prefix: 'LAN ', start: 2, x: x + 14.1, y })];
const usb = (count: number, x: number, y: number, extra: Partial<PortGroup> = {}): PortGroup => rearUsb(count, x, { y, ...extra });
/** Two sockets standing on end side by side. They are drawn lying down, one above the other, on the same spot. */
const usbOnEnd = (x: number, y: number): PortGroup => usb(2, x, y, { rows: 2 });
/** USB sockets further apart than a group can be drawn. The middle of the group is right, and the outer ones are up to 6 mm too close to it. */
const usbApart = (count: number, x: number, y: number): PortGroup => usb(count, x, y, { block: 1 });
const plug = (x: number, y: number): PortGroup => plugPack({ x, y });
const lead = (x: number, y: number): PortGroup => mains(1, { x, y });
/** The nine-pin socket Synology calls the console port. */
const com = (x: number, y: number): PortGroup => rearSerial('COM', x, y);

export const SYNOLOGY: Template[] = [
  desk(18, 'DS118', ONE_BAY, [usbOnEnd(31.5, 118.7), oneJack(46.8, 120), plug(31.9, 134.5)]),
  desk(24, 'DS124', ONE_BAY, [usbOnEnd(31.8, 117.8), oneJack(47.8, 119), plug(31.8, 134.3)]),

  plus(18, 'DS218+', TWO_BAY, [frontUsb(86.8, 100.8), usbOnEnd(23.2, 113.5), oneJack(39.7, 114.7), plug(23.2, 141.9)]),
  plus(20, 'DS220+', TWO_BAY, [frontUsb(86.8, 100.8), usb(1, 22.1, 133), lan(2, 21.1, 114.8), plug(23.2, 142.3)]),
  desk(23, 'DS223', [108, 165, 232.7], [frontUsb(86.8, 100.8), usbOnEnd(23.2, 113.5), oneJack(39.7, 114.7), plug(23.2, 141.8)]),
  { ...desk(23, 'DS223j', [100, 165, 225.5], [usbOnEnd(31, 116.5), oneJack(47.6, 117.6), plug(31.4, 133)]), finish: 'white' },
  desk(24, 'DS224+', TWO_BAY, [frontUsb(86.8, 100.8), usb(1, 22.2, 132.9), lan(2, 21.2, 114.6), plug(23.3, 142.2)], 'DS224+'),
  desk(25, 'DS225+', TWO_BAY, [frontUsb(86.8, 100.8), usb(1, 22.3, 132.8), ...firstFast(21.1, 114.5), plug(23.3, 142.2)]),
  plus(20, 'DS720+', TWO_BAY_PLUS, [frontUsb(84.6, 117.1), lan(2, 20.1, 111.2), usb(1, 74.2, 140.8), plug(23, 137.7)]),
  desk(23, 'DS723+', TWO_BAY_PLUS, [frontUsb(84.6, 117.1), lan(2, 20, 111.2), plug(22.8, 138)]),
  desk(25, 'DS725+', TWO_BAY_PLUS, [frontUsb(84.6, 117.1), ...firstFast(20.2, 111.4), plug(23, 138.3)]),

  plus(20, 'DS420+', FOUR_BAY, [frontUsb(177.7, 117.1), usb(1, 21.5, 127.4), lan(2, 20.1, 111.2), plug(23.2, 137.8)]),
  desk(23, 'DS423', [168, 184, 230], [lan(2, 45.8, 163.4, { block: 1 }), usb(2, 85.2, 159.6, { rows: 2 }), plug(28.5, 164.2)]),
  desk(23, 'DS423+', FOUR_BAY, [frontUsb(177.7, 117.1), usb(1, 21.8, 127.6), lan(2, 20.2, 111.6), plug(23.5, 137.8)]),
  desk(25, 'DS425+', FOUR_BAY, [frontUsb(177.7, 117.1), usb(1, 21.9, 128.1), ...firstFast(20.3, 112), plug(23.2, 137.8)]),
  plus(18, 'DS918+', FOUR_BAY, [frontUsb(177.7, 117.1), lan(2, 20.1, 110.9), usb(1, 132, 140.4), plug(22.8, 137.5)]),
  plus(20, 'DS920+', FOUR_BAY, [frontUsb(177.7, 117.1), lan(2, 20.2, 110.9), usb(1, 131.9, 140.5), plug(23.5, 137.4)]),
  desk(23, 'DS923+', FOUR_BAY, [frontUsb(177.7, 117.1), lan(2, 20.1, 110.8), usb(1, 114.5, 138.6), plug(23.1, 137.4)]),
  desk(25, 'DS925+', FOUR_BAY, [frontUsb(177.7, 117.1), usb(1, 21.8, 128.1), lan(2, 20.1, 111.8, FAST), plug(23.5, 137.9)]),

  plus(20, 'DS1520+', FIVE_BAY, [frontUsb(208.2, 117.1), lan(4, 51.9, 133.2), usb(1, 109.8, 135.9), plug(23.2, 134.5)]),
  desk(22, 'DS1522+', FIVE_BAY, [frontUsb(208.7, 117.1), usb(1, 111, 136.1), lan(4, 124.9, 133.4), plug(23.2, 134.7)]),
  desk(25, 'DS1525+', FIVE_BAY, [frontUsb(208.7, 117.1), usb(1, 21.7, 127.3), lan(2, 20.1, 111.5, FAST), plug(23.2, 137.8)]),
  plus(21, 'DS1621+', SIX_BAY, [frontUsb(253.5, 158.1), lead(12, 72.3), usbApart(2, 33.5, 146), lan(4, 89.6, 139.9)]),
  desk(21, 'DS1821+', EIGHT_BAY, [frontUsb(314.5, 158.1), lead(12.3, 73), lan(4, 106.5, 140.4), usbApart(3, 187.2, 146.3)]),
  desk(25, 'DS1825+', EIGHT_BAY, [frontUsb(314.3, 157.6), lead(12.3, 73.7), lan(1, 108.7, 140.7, FAST), jacks('lan2', 1, { ...REAR, ...FAST, prefix: 'LAN ', start: 2, x: 143.4, y: 140.7 }),
    usbApart(2, 195.4, 147.1)]),

  rack(22, 'RS422+', 1, 327.5, [lead(77.8, 14.5), lan(2, 288.8, 20.9, { block: 1 }), usb(1, 332.7, 27), com(331.9, 5.7)]),
  rack(19, 'RS819', 1, 327.5, [lead(96.3, 17.8), lan(2, 300.7, 21.2, { block: 1 }), usb(2, 341.9, 18.2, { rows: 2 }), com(375.2, 8.2)]),
  rack(22, 'RS822+', 1, 492.6, [lead(69.5, 13.8), lan(4, 254.6, 24.4), usbApart(2, 375.2, 30), com(276, 5.7)]),
  rack(22, 'RS822RP+', 1, 518.6, [...twoMains(36, 120.3, 11.5), lan(4, 254.6, 24.2), usbApart(2, 375.1, 30), com(275.6, 5.7)]),
  // Its power socket is on the right-hand side of a deep recess, so the lead goes in sideways.
  rack(21, 'RS1221+', 2, 306.6, [lead(155, 57), usb(2, 231.4, 7.1, { rows: 2 }), lan(4, 250.3, 9.9), com(190.1, 30.9)]),
  rack(21, 'RS1221RP+', 2, 407.5, [...twoMains(164.5, 249.3, 49.5), usb(2, 231.4, 7.4, { rows: 2 }), lan(4, 250.3, 10), com(129.6, 33.9)]),
  rack(23, 'RS2423+', 2, 552, [lead(54, 53.2), lan(2, 205.8, 65.4, { block: 1 }), jacks('lan2', 1, { ...REAR, prefix: 'LAN ', start: 3, speed: 10000, x: 245.7, y: 66.4 }),
    usb(2, 306, 62.5, { rows: 2 }), com(212.4, 45.4)]),
];
