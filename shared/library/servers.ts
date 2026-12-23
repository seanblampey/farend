// Dell PowerEdge and HPE ProLiant servers, seen from the back, where everything plugs in.
// Sockets are from the back view in each model's own Dell service manual or HPE QuickSpecs, and positions were measured on those pictures.
// Left out: network cards that are chosen when the server is bought, screen and serial sockets, and sockets on the front.
import { RACK_UNIT, makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { jack, jacks, mains, rearLan, rearUsb, twoMains } from './parts.ts';

const make = (maker: string, id: string, model: string, source: string, extra: Partial<Template>): Template => makeTemplate({ id, maker, model, kind: 'server', source, ...extra });
const inRack = (units: number, depth: number, groups: PortGroup[]): Partial<Template> => ({ units, height: units * RACK_UNIT - 0.8, depth, groups });

/** Gets in even when the server itself is switched off. Dell calls it iDRAC and HPE calls it iLO. */
const manage = (name: 'iDRAC' | 'iLO', x: number): PortGroup => jack('mgmt', name, { role: 'management', face: 'rear', x });
/** Pairs of jacks sit about 2 cm apart. */
const spaced = (count: number, x: number): PortGroup => rearLan(count, x, { block: 1 });
const stackedUsb = (x: number): PortGroup => rearUsb(2, x, { rows: 2 });

const dell = (model: string, units: number, depth: number, groups: PortGroup[], file = 'owners-manual'): Template =>
  make('Dell', `dell-${model.toLowerCase()}`, `PowerEdge ${model}`, `https://dl.dell.com/topicspdf/poweredge-${model.toLowerCase()}_${file}_en-us.pdf`, inRack(units, depth, groups));

/** USB is really under the network jacks. */
const ONE_PROCESSOR = [manage('iDRAC', 67), spaced(2, 89), stackedUsb(123)];
/** The management jack is really above the USB sockets. */
const JACKS_STACKED = [stackedUsb(74), manage('iDRAC', 89.5), rearLan(2, 111.4, { rows: 2 })];
/** The four network jacks are on a card that also came in faster versions. This is the plain 1 Gb/s one. */
const FOUR_JACKS = [manage('iDRAC', 54.5), stackedUsb(144.8), spaced(4, 173), ...twoMains(280, 372)];
const JACKS_LEFT = [spaced(2, 55.6), manage('iDRAC', 93.6), stackedUsb(137), ...twoMains(356, 418.8)];
const POWER_EACH_SIDE = [spaced(2, 142.3), manage('iDRAC', 292.8), stackedUsb(312), ...twoMains(86, 418.8)];

/** Depth is from the rack's front posts to the back wall. Some come in two depths, and this is the deeper one. */
const DELL_SERVERS: Template[] = [
  dell('R240', 1, 534.5, [...ONE_PROCESSOR, mains(1, { x: 355 })]),
  dell('R250', 1, 534.6, [...ONE_PROCESSOR, mains(1, { x: 355 })], 'owners-manual2'),
  dell('R340', 1, 534.5, [...ONE_PROCESSOR, ...twoMains(355, 409.2)]),
  dell('R350', 1, 534.6, [...ONE_PROCESSOR, ...twoMains(355, 417.9)], 'owners-manual5'),
  dell('R440', 1, 657.3, [...JACKS_STACKED, ...twoMains(356, 409.2)], 'owners-manual9'),
  dell('R450', 1, 677.8, JACKS_LEFT),
  dell('R540', 2, 647.1, [...JACKS_STACKED, mains(2, { rows: 2, x: 368.3 })]),
  dell('R550', 2, 650.2, JACKS_LEFT),
  dell('R630', 1, 731, FOUR_JACKS),
  dell('R640', 1, 733.8, FOUR_JACKS),
  dell('R650', 1, 751.5, POWER_EACH_SIDE),
  dell('R650xs', 1, 677.8, JACKS_LEFT),
  dell('R730', 2, 684, FOUR_JACKS),
  dell('R740', 2, 678.8, FOUR_JACKS),
  dell('R750', 2, 700.7, POWER_EACH_SIDE),
  dell('R750xs', 2, 650.2, JACKS_LEFT),
];

const hpe = (model: string, sheet: string, extra: Partial<Template>): Template =>
  make('HPE', `hpe-${model.toLowerCase().replaceAll(' ', '-')}`, `ProLiant ${model}`, `https://support.hpe.com/hpesc/public/api/document/${sheet}`, extra);
const micro = (height: number, width: number, depth: number, groups: PortGroup[]): Partial<Template> => ({ form: 'desktop', height, width, depth, groups });

const DL20 = [spaced(2, 135.6), rearUsb(2, 177, { block: 1 }), mains(1, { x: 406 })];
const MICRO = [rearLan(4, 85), rearUsb(4, 212, { rows: 4 })];

const HPE_SERVERS: Template[] = [
  // Its management jack was an extra. Without it, jack 1 does both jobs.
  hpe('DL20 Gen10', 'a00053820enw', inRack(1, 382.2, DL20)),
  hpe('DL20 Gen10 Plus', 'a50002583enw', inRack(1, 382.2, [manage('iLO', 38.6), ...DL20])),
  // Power supply 1 is the one nearer the right-hand end.
  hpe('DL360 Gen10', 'a00008159enw', inRack(1, 749.8, [stackedUsb(125.6), manage('iLO', 185), rearLan(4, 208), ...twoMains(429.5, 358.4)])),
  hpe('DL380 Gen10', 'a00008180enw', inRack(2, 730.2, [stackedUsb(121.5), manage('iLO', 182.2), rearLan(4, 206.1), ...twoMains(432, 358.5)])),
  hpe('MicroServer Gen10 Plus', 'a00073554enw', micro(118.9, 245, 245, MICRO)),
  hpe('MicroServer Gen10 Plus v2', 'a50004293enw', micro(118.9, 245, 245, MICRO)),
  // Jacks 1 and 2 are really above the USB sockets, and jack 3 is above jack 4.
  hpe('MicroServer Gen11', 'a50007028enw', micro(154, 261, 249, [
    rearLan(1, 19.6), rearUsb(4, 34.6, { rows: 4 }), jacks('lan2', 1, { face: 'rear', prefix: 'LAN ', start: 2, x: 49.4 }),
    jacks('lan3', 2, { face: 'rear', prefix: 'LAN ', start: 3, rows: 2, x: 72 })])),
];

export const SERVERS: Template[] = [...DELL_SERVERS, ...HPE_SERVERS];
