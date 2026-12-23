// QNAP storage boxes. Sockets, speeds and sizes are from the hardware page of each model on QNAP's own site, and positions were measured on the photos there.
// Left out: HDMI, USB-C, and the round plug of models with a separate power brick.
import { RACK_UNIT, makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { frontUsb, jack, jacks, mains, rearLan as lan, rearUsb, twoMains } from './parts.ts';
import type { Codes } from './parts.ts';

type Size = [width: number, height: number, depth: number];
type Finish = Template['finish'];
const FAST = { speed: 2500 };

const make = (model: string, extra: Partial<Template>): Template => makeTemplate({
  id: `qnap-${model.toLowerCase()}`, maker: 'QNAP', model, kind: 'storage', source: `https://www.qnap.com/en-au/product/${model.toLowerCase()}/specs/hardware`, ...extra,
});
const desk = (model: string, finish: Finish, [width, height, depth]: Size, groups: PortGroup[]): Template => make(model, { form: 'desktop', finish, width, height, depth, groups });
const rack = (model: string, units: number, depth: number, groups: PortGroup[]): Template => make(model, { units, height: units * RACK_UNIT - 0.8, depth, groups });

const TWO_BAY: Size = [105, 165, 226.5];
const FOUR_BAY: Size = [170, 165, 226.5];
const SIX_BAY: Size = [235, 165, 226.5];
/** Four bays with the network jacks on the right. */
const SQUARE: Size = [160.2, 165, 220.5];

/** USB sockets are really above or below the network jacks. They are drawn beside them, because a face can only stack sockets of one kind. */
const oneJack = (x: number, extra: Partial<PortGroup> = {}): PortGroup => jack('lan', 'LAN', { face: 'rear', x, ...extra });
const usbStack = (x: number): PortGroup => rearUsb(3, x, { rows: 3 });
const pair = (x: number): PortGroup => lan(2, x, { ...FAST, rows: 2 });
/** Counted from right to left on the back. */
const BACKWARDS = { ...FAST, labels: ['LAN 2', 'LAN 1'] };
const USB_BACKWARDS = { labels: ['USB 2', 'USB 1'] };

export const QNAP: Template[] = [
  desk('TS-133', 'white', [66.1, 186, 157.6], [rearUsb(2, 16.5, USB_BACKWARDS), oneJack(44)]),
  desk('TS-233', 'white', [91.7, 186, 157.6], [frontUsb(6.5), rearUsb(2, 40.8, USB_BACKWARDS), oneJack(68.7)]),
  desk('TS-433', 'white', SQUARE, [frontUsb(8.2), rearUsb(2, 107.8, { rows: 2 }), lan(1, 121.8, FAST), jacks('lan2', 1, { face: 'rear', prefix: 'LAN ', start: 2, x: 135.9 })]),

  desk('TS-262', 'white', TWO_BAY, [frontUsb(86.6), oneJack(10, FAST), usbStack(24.2)]),
  desk('TS-264', 'black', TWO_BAY, [frontUsb(86.6), pair(10), usbStack(24.2)]),
  desk('TS-462', 'white', FOUR_BAY, [frontUsb(152), oneJack(10, FAST), usbStack(24.2)]),
  desk('TS-464', 'black', FOUR_BAY, [frontUsb(152), pair(10), usbStack(24.2)]),
  desk('TS-664', 'black', SIX_BAY, [frontUsb(215.6), pair(10), usbStack(24.2)]),

  desk('TS-253D', 'black', [105, 168, 226], [frontUsb(86.6), rearUsb(4, 2.5, { rows: 2 }), pair(30.4)]),
  desk('TS-453D', 'black', [170, 168, 226], [frontUsb(152), rearUsb(4, 2.5, { rows: 2 }), pair(30.4)]),
  desk('TS-653D', 'black', [235, 171, 226], [frontUsb(217.2), rearUsb(4, 2.5, { rows: 2 }), pair(30.4)]),
  desk('TS-253E', 'black', [102, 169.2, 220.6], [frontUsb(7.8), usbStack(64.3), pair(78.3)]),
  desk('TS-453E', 'black', SQUARE, [frontUsb(8.4), usbStack(121.5), pair(135.5)]),

  desk('TS-473A', 'black', [199.3, 180.2, 279.6], [frontUsb(160.1), lan(2, 7.7, BACKWARDS), rearUsb(2, 37, { rows: 2 }), mains(1, { x: 117.2 })]),
  desk('TS-673A', 'black', [264.3, 180.2, 279.6], [frontUsb(225.1), lan(2, 8.6, BACKWARDS), rearUsb(2, 38, { rows: 2 }), mains(1, { x: 181.2 })]),
  desk('TS-873A', 'black', [329.3, 180.2, 279.6], [frontUsb(289.9), lan(2, 8.8, BACKWARDS), rearUsb(2, 38, { rows: 2 }), mains(1, { x: 247.6 })]),

  rack('TS-464U', 1, 479, [lan(2, 127.8, { ...BACKWARDS, block: 1 }), rearUsb(4, 163, { rows: 2 }), mains(1, { x: 392 })]),
  rack('TS-464U-RP', 1, 479, [lan(2, 127.8, { ...BACKWARDS, block: 1 }), rearUsb(4, 163, { rows: 2 }), ...twoMains(376, 301)]),
  rack('TS-1264U-RP', 2, 370.7, [lan(2, 232.9, { ...BACKWARDS, block: 1 }), rearUsb(4, 268, { rows: 2 }), mains(2, { rows: 2, x: 413 })]),
];

/** Order codes end in the memory size, which changes nothing on the outside. */
export const QNAP_CODES: Codes = Object.fromEntries(QNAP.map((t) => [t.id, [`${t.model}-4G`, `${t.model}-8G`]]));
