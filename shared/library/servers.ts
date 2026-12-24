// Dell PowerEdge and HPE ProLiant servers, seen from the back, where everything plugs in.
// Sockets are from the back view in each model's own Dell service manual or HPE QuickSpecs, and places were measured on those pictures.
// Sockets that really sit further apart than a group can be drawn have the middle of the group in the right place.
// Left out: anything that was an extra (network cards, HPE's nine-pin serial socket), screen sockets, and sockets on the front.
import { RACK_UNIT, makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { jack, jacks, mains, plugPack, rearLan, rearSerial, rearUsb, twoMains } from './parts.ts';

const make = (maker: string, id: string, model: string, source: string, extra: Partial<Template>): Template => makeTemplate({ id, maker, model, kind: 'server', source, ...extra });
const inRack = (units: number, depth: number, groups: PortGroup[]): Partial<Template> => ({ units, height: units * RACK_UNIT - 0.8, depth, groups });

/** Gets in even when the server itself is switched off. Dell calls it iDRAC and HPE calls it iLO. */
const manage = (name: 'iDRAC' | 'iLO', x: number, y: number): PortGroup => jack('mgmt', name, { role: 'management', face: 'rear', x, y });
const serial = (x: number, y: number): PortGroup => rearSerial('Serial', x, y);
/** These jacks sit about 2 cm apart. */
const spaced = (count: number, x: number, y: number): PortGroup => rearLan(count, x, { y, block: 1 });
const stackedUsb = (x: number, y: number): PortGroup => rearUsb(2, x, { y, rows: 2 });
/** The same sockets at the bottom of a taller server. */
const lower = (by: number, groups: PortGroup[]): PortGroup[] => groups.map((g) => ({ ...g, y: (g.y ?? 0) + by }));

const dell = (model: string, units: number, depth: number, groups: PortGroup[], file = 'owners-manual'): Template =>
  make('Dell', `dell-${model.toLowerCase()}`, `PowerEdge ${model}`, `https://dl.dell.com/topicspdf/poweredge-${model.toLowerCase()}_${file}_en-us.pdf`, inRack(units, depth, groups));

/** One USB socket is under each network jack. */
const ONE_PROCESSOR = [serial(39.5, 5.8), manage('iDRAC', 67.6, 25.2), spaced(2, 89.5, 15.1), rearUsb(2, 89.9, { y: 29.6, block: 1 })];
/** The network jacks are on a card that also came in faster versions. This is the plain 1 Gb/s one. */
const FOUR_JACKS = [manage('iDRAC', 54.4, 24.6), serial(80.7, 27.2), stackedUsb(144.5, 27.1), spaced(4, 172.7, 28.5), ...twoMains(282.2, 372, 13.3)];
/** The same card, in the older pair. Dell only has a plain drawing of these. */
const FOUR_JACKS_OLDER = [manage('iDRAC', 55.9, 26.2), serial(84.4, 26.7), stackedUsb(145.5, 26.5), spaced(4, 173.5, 23.2), ...twoMains(277, 371.2, 12.7)];
const JACKS_LEFT = [spaced(2, 55.7, 26.4), manage('iDRAC', 94.2, 27.5), stackedUsb(137.5, 26), ...twoMains(356.6, 420, 13.6)];
const POWER_EACH_SIDE = [spaced(2, 140.4, 28.5), manage('iDRAC', 291.8, 28.6), stackedUsb(310.8, 27.6), ...twoMains(84.3, 418.6, 13)];

/** Depth is from the rack's front posts to the back wall. Some come in two depths, and this is the deeper one. */
const DELL_SERVERS: Template[] = [
  dell('R240', 1, 534.5, [...ONE_PROCESSOR, mains(1, { x: 355.2, y: 12 })]),
  dell('R250', 1, 534.6, [...ONE_PROCESSOR, mains(1, { x: 355.2, y: 12.9 })], 'owners-manual2'),
  dell('R340', 1, 534.5, [...ONE_PROCESSOR, ...twoMains(356.5, 410, 11.5)]),
  dell('R350', 1, 534.6, [...ONE_PROCESSOR, ...twoMains(356.2, 419.3, 12.8)], 'owners-manual5'),
  // Its manual does not number the supplies. The other Dell servers with a side-by-side pair all have 1 on the left.
  dell('R440', 1, 657.3, [serial(62.9, 5), manage('iDRAC', 91.2, 6.6), stackedUsb(91.3, 21.2), rearLan(2, 113, { y: 9.4, rows: 2 }), ...twoMains(354.5, 407, 11.5)], 'owners-manual9'),
  dell('R450', 1, 677.8, JACKS_LEFT),
  dell('R540', 2, 647.1, [serial(59.4, 47), manage('iDRAC', 89.4, 47.7), stackedUsb(89.3, 63.1), rearLan(2, 110.9, { y: 51.9, rows: 2 }), mains(2, { rows: 2, x: 368, y: 23.8 })]),
  dell('R550', 2, 650.2, lower(42, JACKS_LEFT)),
  dell('R630', 1, 731, FOUR_JACKS_OLDER),
  dell('R640', 1, 733.8, FOUR_JACKS),
  dell('R650', 1, 751.5, POWER_EACH_SIDE),
  dell('R650xs', 1, 677.8, JACKS_LEFT),
  dell('R730', 2, 684, lower(43.5, FOUR_JACKS_OLDER)),
  dell('R740', 2, 678.8, [manage('iDRAC', 54.4, 68.8), serial(81.9, 70.7), stackedUsb(144.5, 71), spaced(4, 173, 69.6), ...twoMains(282, 372, 57.4)]),
  dell('R750', 2, 700.7, lower(43.5, POWER_EACH_SIDE)),
  dell('R750xs', 2, 650.2, lower(42, JACKS_LEFT)),
];

const hpe = (model: string, sheet: string, extra: Partial<Template>): Template =>
  make('HPE', `hpe-${model.toLowerCase().replaceAll(' ', '-')}`, `ProLiant ${model}`, `https://support.hpe.com/hpesc/public/api/document/${sheet}`, extra);
/** The drives are behind a door. */
const micro = (height: number, width: number, depth: number, groups: PortGroup[]): Partial<Template> => ({ form: 'desktop', height, width, depth, drives: 0, groups });

const DL20 = [spaced(2, 135.4, 27.5), rearUsb(2, 176.9, { y: 31, block: 1 }), mains(1, { x: 406, y: 12.7 })];
/** Its management jack was an extra. */
const MICRO = [plugPack({ x: 32.5, y: 91 }), rearLan(4, 85.4, { y: 88.4 }), rearUsb(4, 213, { y: 62.1, rows: 4 })];

const HPE_SERVERS: Template[] = [
  // Its management jack was an extra. Without it, jack 1 does both jobs.
  hpe('DL20 Gen10', 'a00053820enw', inRack(1, 382.2, DL20)),
  hpe('DL20 Gen10 Plus', 'a50002583enw', inRack(1, 382.2, [manage('iLO', 37.7, 28.4), ...DL20])),
  // Power supply 1 is the one nearer the right-hand end on both of these. The "Networking Choice" ones were sold without the four jacks.
  hpe('DL360 Gen10', 'a00008159enw', inRack(1, 749.8, [stackedUsb(125.5, 28.2), manage('iLO', 184.6, 28.7), rearLan(4, 207.7, { y: 28 }), ...twoMains(428, 357.3, 15.5)])),
  hpe('DL380 Gen10', 'a00008180enw', inRack(2, 730.2, [stackedUsb(126.7, 68.8), manage('iLO', 185.2, 69), rearLan(4, 207.5, { y: 69.2 }), ...twoMains(426, 354.8, 57.5)])),
  hpe('MicroServer Gen10 Plus', 'a00073554enw', micro(118.9, 245, 245, MICRO)),
  hpe('MicroServer Gen10 Plus v2', 'a50004293enw', micro(118.9, 245, 245, MICRO)),
  // Two USB sockets are under jack 1 and two under jack 2. Its management jack was an extra.
  hpe('MicroServer Gen11', 'a50007028enw', micro(154, 261, 249, [
    rearLan(1, 19.4, { y: 107.3 }), rearUsb(4, 24.5, { y: 122, rows: 2, block: 1 }), jacks('lan2', 1, { face: 'rear', prefix: 'LAN ', start: 2, x: 48.4, y: 107.3 }),
    jacks('lan3', 2, { face: 'rear', prefix: 'LAN ', start: 3, rows: 2, x: 71.4, y: 111 }), plugPack({ x: 224, y: 126.5 })])),
];

export const SERVERS: Template[] = [...DELL_SERVERS, ...HPE_SERVERS];
