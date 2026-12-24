// WatchGuard Fireboxes. Sizes, ports and printed names are from the hardware guide for each one.
// Places were measured on the photos in that guide. The desktop ones keep every socket on the back.
// Where two USB sockets are side by side they stand upright. They are drawn lying down on the same spot.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, onBack, plugPack, slots, usb, type Codes } from './parts.ts';

const GUIDES = 'https://www.watchguard.com/help/docs/help-center/en-US/Content/en-US/Hardware-Guides';
const PDFS = 'https://www.watchguard.com/help/docs/hardware%20guides';

const base = { maker: 'WatchGuard', kind: 'firewall', finish: 'red' } as const;
const desk = (name: string, [width, height, depth]: [number, number, number], groups: PortGroup[], page = `firebox-${name.toLowerCase()}-hardware-guide.html`): Template =>
  makeTemplate({ ...base, id: `watchguard-${name.toLowerCase()}`, model: `Firebox ${name}`, form: 'desktop', width, height, depth, groups: onBack(...groups), source: `${GUIDES}/${page}` });
const rack = (name: string, depth: number, groups: PortGroup[], source: string): Template =>
  makeTemplate({ ...base, id: `watchguard-${name.toLowerCase()}`, model: `Firebox ${name}`, depth, groups, source });

/** T20, T25, T40 and T45 share a back panel. Only the last jack differs. */
const fiveJacks = (last: PortGroup[] = []): PortGroup[] => [
  consolePort({ x: 24.2, y: 17.8 }), usb(2, { x: 41.3, y: 19.1 }), jack('wan', '0/WAN', { x: 71.1, y: 17.8, role: 'wan' }),
  jacks('lan', last.length ? 3 : 4, { labels: last.length ? ['1/LAN', '2', '3'] : ['1/LAN', '2', '3', '4'], x: 85.4, y: 17.8 }), ...last, plugPack({ x: 180, y: 18.3 })];
/** T80 and T85 stack their jacks, 0 above 1. */
const eightJacks = [
  consolePort({ x: 102.1, y: 21.5 }), usb(2, { x: 125, y: 23.9 }), jacks('lan', 6, { rows: 2, labels: ['0/WAN', '1/LAN', '2', '3', '4', '5'], x: 161.8 }),
  jacks('lan2', 2, { rows: 2, labels: ['6-PoE', '7-PoE'], x: 204.1, poe: 'at' }), plugPack({ x: 267, y: 22.3 })];
/** On these the console is above the two USB sockets. It is drawn up to 2 mm low, to leave room above it for its name. */
const column = (x: number, usbY: number): PortGroup[] => [consolePort({ x, y: 6.7 }), usb(2, { rows: 2, x: x + 0.1, y: usbY })];

const m270 = [consolePort({ x: 159.8, y: 23.4 }), usb(2, { rows: 2, x: 180.5, y: 20.8 }), jacks('lan', 8, { start: 0, block: 1, x: 206.3, y: 23.4 })];
const m290 = [consolePort({ x: 154.3, y: 22.4 }), usb(2, { rows: 2, x: 174.3, y: 19.6 }), jacks('lan', 8, { start: 0, x: 201.2, y: 22.6 })];
const m590 = [...m290, slots('sfp', 2, { rows: 2, start: 8, x: 325.2 })];
/** Two mains supplies. The 54 V socket only feeds the PoE module, which is an extra. */
const twoSupplies = [mains(2, { block: 1, x: 293.1 }), plugPack({ labels: ['54V'], x: 34.5, y: 23.2 })];
const M290_GUIDE = `${GUIDES}/firebox-m290-390-590-690-hardware-guide.html`;
const M295_GUIDE = `${GUIDES}/firebox-m295-395-495-595-695-hardware-guide.html`;
const M370_GUIDE = `${PDFS}/Firebox_M370_470_570_670_Hardware_Guide.pdf`;

export const WATCHGUARD: Template[] = [
  desk('T20', [217, 43, 205.5], fiveJacks()),
  desk('T25', [215.9, 43.2, 203.2], fiveJacks()),
  desk('T40', [217, 43, 205.5], fiveJacks([jack('lan2', '4-PoE', { x: 127.7, y: 17.8, poe: 'at' })])),
  desk('T45', [215.9, 43.2, 203.2], fiveJacks()),
  desk('T45-PoE', [215.9, 43.2, 203.2], fiveJacks([jack('lan2', '4/PoE+', { x: 127.7, y: 17.8, poe: 'at' })]), 'firebox-t45-PoE-hardware-guide.html'),
  desk('T80', [290, 43, 205.5], eightJacks),
  desk('T85-PoE', [290, 43, 205.5], eightJacks, 'firebox-t85-PoE-hardware-guide.html'),
  // The tables for the T115-W, T185, M295 and M395 have width and depth the wrong way round. The sockets in the photos, whose size is known, show which is which.
  desk('T115-W', [205, 42, 174], [
    consolePort({ x: 59, y: 20.6 }), usb(1, { x: 74.2, y: 23 }), jack('wan', '0/WAN', { x: 89.2, y: 20.6, role: 'wan' }),
    jacks('lan', 2, { labels: ['1/LAN', '2'], block: 1, x: 107.7, y: 20.6 }), plugPack({ x: 159.8, y: 22.5 })], 'firebox-t115w-hardware-guide.html'),
  desk('T125', [210, 44, 230], [
    consolePort({ x: 20.9, y: 22.2 }), usb(2, { x: 35.9, y: 24.8 }), jack('wan', '0/WAN', { x: 65, y: 22.6, speed: 2500, role: 'wan' }),
    jacks('lan', 4, { labels: ['1/LAN', '2', '3', '4'], x: 79.1, y: 22.6 }), plugPack({ x: 172.2, y: 25.7 })]),
  desk('T145', [210, 44, 230], [
    ...column(26.4, 20.5), jack('wan', '0/WAN', { x: 52.5, y: 23, speed: 2500, role: 'wan' }), jacks('lan', 4, { labels: ['1/LAN', '2', '3', '4'], x: 66.7, y: 23 }),
    slots('sfp', 1, { start: 5, x: 129.4, y: 26.3 }), plugPack({ x: 168.6, y: 25.8 })]),
  desk('T185', [330, 44, 212], [
    ...column(36.3, 19.6), jacks('lan', 4, { labels: ['0/WAN', '1/LAN', '2', '3'], x: 58.7, y: 22.5 }), jacks('lan2', 2, { start: 4, speed: 2500, x: 124.1, y: 22.5 }),
    jacks('lan3', 2, { labels: ['6-PoE', '7-PoE'], speed: 2500, poe: 'at', x: 159.4, y: 22.5 }), slots('sfp', 1, { start: 8, x: 194.2, y: 26.1 }), mains(1, { x: 290 })], 'firebox-t185-hardware-guide..html'),

  rack('M270', 320, [...m270, mains(1, { x: 407.4, y: 14.1 })], `${PDFS}/Firebox_M270_Hardware_Guide.pdf`),
  // The guide only shows the back of the M690, so where the inlet of the M290 and M390 sits is not known.
  rack('M290', 307, [...m290, mains()], M290_GUIDE),
  rack('M295', 320, [
    consolePort({ x: 161.9, y: 7.1 }), usb(2, { rows: 2, x: 162, y: 21.9 }), jacks('lan', 4, { labels: ['0/WAN', '1/LAN', '2', '3'], x: 185.4, y: 24.4 }),
    jacks('lan2', 4, { start: 4, block: 2, speed: 2500, x: 253.2, y: 24.4 }), slots('sfp', 2, { start: 8, block: 1, x: 322.6, y: 28.1 }), mains(1, { x: 401.6 })], M295_GUIDE),
  rack('M370', 320, [...m270, mains(1, { x: 371.1, y: 15.5 })], M370_GUIDE),
  rack('M390', 307, [...m290, mains()], M290_GUIDE),
  rack('M395', 310, [
    consolePort({ x: 95.3, y: 21.6 }), usb(2, { rows: 2, x: 119.7, y: 19.1 }), jacks('lan', 8, { rows: 2, start: 0, speed: 2500, x: 152.4 }), jacks('lan2', 4, { rows: 2, start: 8, speed: 2500, x: 230.3 }),
    slots('sfp', 2, { rows: 2, start: 12, speed: 1000, x: 278.3 }), slots('sfp2', 2, { rows: 2, start: 14, x: 331.7 }), mains(1, { labels: ['Power Supply 1'], x: 281.2 })], M295_GUIDE),
  rack('M470', 320, [...m270, mains(1, { x: 371.1, y: 15.5 })], M370_GUIDE),
  rack('M590', 307, [...m590, ...twoSupplies], M290_GUIDE),
  rack('M690', 307, [...m590, jacks('lan2', 2, { rows: 2, start: 10, speed: 10_000, x: 346 }), ...twoSupplies], M290_GUIDE),
];

/** The hardware guides cover the Wi-Fi version of each desktop model on the same page: same box and jacks, plus aerials. */
export const WATCHGUARD_CODES: Codes = {
  'watchguard-t20': ['Firebox T20-W'],
  'watchguard-t25': ['Firebox T25-W'],
  'watchguard-t40': ['Firebox T40-W'],
  'watchguard-t45-poe': ['Firebox T45-W-PoE'],
  'watchguard-t85-poe': ['Firebox T85'],
  'watchguard-t115-w': ['Firebox T115W'],
  'watchguard-t125': ['Firebox T125-W'],
  'watchguard-t145': ['Firebox T145-W'],
};
