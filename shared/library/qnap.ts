// QNAP storage boxes. Sockets, speeds and sizes are from the hardware page of each model on QNAP's own site, and positions were measured on the photos there.
// Left out: HDMI, and empty card slots.
// QNAP's guide says the TS-453E is 177 x 180 x 235 mm, and its hardware page says less. Its sockets are only life size in the photo at the smaller size, so that is the one here.
import { RACK_UNIT, makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { frontUsb, jack, jacks, mains, plugPack, rearLan, rearUsb } from './parts.ts';
import type { Codes } from './parts.ts';

type Size = [width: number, height: number, depth: number];
type Finish = Template['finish'];
const FAST = { speed: 2500 };
const REAR = { face: 'rear' } as const;

const make = (model: string, extra: Partial<Template>): Template => makeTemplate({
  // A model number starts with how many drives it takes. The one-drive box has to be opened up to get at it.
  id: `qnap-${model.toLowerCase()}`, maker: 'QNAP', model, kind: 'storage', drives: model === 'TS-133' ? 0 : Number(/(\d+)\d\d/.exec(model)![1]), source: `https://www.qnap.com/en-au/product/${model.toLowerCase()}/specs/hardware`, ...extra,
});
const desk = (model: string, finish: Finish, [width, height, depth]: Size, groups: PortGroup[]): Template => make(model, { form: 'desktop', finish, width, height, depth, groups });
const rack = (model: string, units: number, depth: number, groups: PortGroup[]): Template => make(model, { units, height: units * RACK_UNIT - 0.8, depth, groups });

const TWO_BAY: Size = [105, 165, 226.5];
const FOUR_BAY: Size = [170, 165, 226.5];
const SIX_BAY: Size = [235, 165, 226.5];
/** Four bays with the network jacks on the right. */
const SQUARE: Size = [160.2, 165, 220.5];

// Below, x is millimetres from the left of the face and y is millimetres from the top.
const lan = (count: number, x: number, y: number, extra: Partial<PortGroup> = {}): PortGroup => rearLan(count, x, { y, ...extra });
const oneJack = (x: number, y: number, extra: Partial<PortGroup> = {}): PortGroup => jack('lan', 'LAN', { ...REAR, x, y, ...extra });
/** Jack 1 above jack 2. Each is really about 3 mm further from the middle than two rows can be drawn. */
const pair = (x: number, y: number): PortGroup => lan(2, x, y, { ...FAST, rows: 2 });
const usb = (count: number, x: number, y: number, extra: Partial<PortGroup> = {}): PortGroup => rearUsb(count, x, { y, ...extra });
/** USB sockets that mostly stand on end, side by side. They are drawn lying down, one above the other, around the same spot. */
const usbStack = (count: number, x: number, y: number): PortGroup => usb(count, x, y, { rows: count });
/** For a round plug. The six-bay models have one with four pins. */
const plug = (x: number, y: number): PortGroup => plugPack({ x, y });
const lead = (x: number, y: number): PortGroup => mains(1, { x, y });
/** Counted from right to left on the back. */
const BACKWARDS = { ...FAST, labels: ['LAN 2', 'LAN 1'] };
const USB_BACKWARDS = { labels: ['USB 2', 'USB 1'] };

/** These five share one back: a fast USB socket with two more below it, then the jacks, then power in the corner. */
const x64 = (jackCount: 1 | 2, power: PortGroup): PortGroup[] => [jackCount === 1 ? oneJack(10.2, 106, FAST) : pair(10.2, 108.9), usbStack(3, 10.2, 38.2), power];
/** A USB-C socket sits below the other two. */
const x73a = (x: number): PortGroup[] => [lan(2, x, 122.5, BACKWARDS), usb(2, x + 12.1, 143.4, { rows: 2 }), usb(1, x + 18.9, 163.3, { id: 'usbc', labels: ['USB-C'] })];
/** Each jack has two USB sockets below it. The jacks are drawn 1.4 mm low, to leave room above them for their names. */
const x64u = (): PortGroup[] => [lan(2, 127.3, 6.7, { ...BACKWARDS, block: 1 }), usb(4, 127.5, 19.2, { rows: 2, block: 1 })];

export const QNAP: Template[] = [
  desk('TS-133', 'white', [66.1, 186, 157.6], [usb(2, 37.3, 105.1, USB_BACKWARDS), oneJack(42.8, 124.3), plug(43, 156.2)]),
  desk('TS-233', 'white', [91.7, 186, 157.6], [frontUsb(6.5, 139.8), usb(2, 60.9, 142.9, USB_BACKWARDS), oneJack(69.2, 121.2), plug(73.2, 159.1)]),
  desk('TS-433', 'white', SQUARE, [frontUsb(8.4, 136.6), usbStack(2, 134.3, 107.6), lan(1, 135.7, 70.7, FAST), jacks('lan2', 1, { ...REAR, prefix: 'LAN ', start: 2, x: 135.7, y: 89.1 }), plug(139.5, 137.8)]),

  desk('TS-262', 'white', TWO_BAY, [frontUsb(87, 129.2), ...x64(1, plug(10.6, 145.3))]),
  desk('TS-264', 'black', TWO_BAY, [frontUsb(87, 129.2), ...x64(2, plug(10.6, 145.3))]),
  desk('TS-462', 'white', FOUR_BAY, [frontUsb(151.9, 129.3), ...x64(1, plug(10.7, 145.3))]),
  desk('TS-464', 'black', FOUR_BAY, [frontUsb(152, 129.3), ...x64(2, plug(10.7, 145.3))]),
  desk('TS-664', 'black', SIX_BAY, [frontUsb(217.1, 129.3), ...x64(2, plug(12.8, 145.5))]),

  desk('TS-253D', 'black', [105, 168, 226], [frontUsb(87.4, 132.4), usbStack(4, 11.5, 100.9), pair(26.8, 110.8), plug(10.3, 148.3)]),
  desk('TS-453D', 'black', [170, 168, 226], [frontUsb(152.5, 132.6), usbStack(4, 12, 101.5), pair(27.3, 111.4), plug(10.7, 148.7)]),
  desk('TS-653D', 'black', [235, 171, 226], [frontUsb(217.5, 135.9), usbStack(4, 11.8, 104.1), pair(27.1, 114), plug(12.6, 151.6)]),
  desk('TS-253E', 'black', [102, 169.2, 220.6], [frontUsb(8.5, 140.9), usbStack(3, 76.4, 107.8), pair(77.5, 76.6), plug(81.2, 141.6)]),
  desk('TS-453E', 'black', SQUARE, [frontUsb(8.4, 136.8), usbStack(3, 134.6, 103.8), pair(135.7, 72.6), plug(139.4, 137.5)]),

  desk('TS-473A', 'black', [199.3, 180.2, 279.6], [frontUsb(160.5, 141.7), ...x73a(8.1), lead(117.2, 17.7)]),
  desk('TS-673A', 'black', [264.3, 180.2, 279.6], [frontUsb(225.7, 141.7), ...x73a(8.2), lead(182.5, 17.7)]),
  desk('TS-873A', 'black', [329.3, 180.2, 279.6], [frontUsb(290.9, 141.7), ...x73a(8.2), lead(247.7, 17.7)]),

  rack('TS-464U', 1, 479, [...x64u(), lead(393.2, 9.3)]),
  // QNAP's guide calls the right-hand supply unit 1.
  rack('TS-464U-RP', 1, 479, [...x64u(), mains(1, { labels: ['Power 1'], x: 375.2, y: 14.3 }), mains(1, { id: 'in2', labels: ['Power 2'], x: 300, y: 14.3 })]),
  // Its two supplies are really 9 mm further from the middle than two rows can be drawn.
  rack('TS-1264U-RP', 2, 370.7, [lan(2, 232.9, 51.1, { ...BACKWARDS, block: 1 }), usb(4, 233.2, 65, { rows: 2, block: 1 }), mains(2, { rows: 2, x: 413.7, y: 21.8 })]),
];

/** Order codes end in the memory size, which changes nothing on the outside. */
export const QNAP_CODES: Codes = Object.fromEntries(QNAP.map((t) => [t.id, [`${t.model}-2G`, `${t.model}-4G`, `${t.model}-8G`]]));
