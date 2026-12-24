// Sophos XGS firewalls. Ports, sizes and printed names are from the operating instructions for each group of models,
// and places were measured on the drawings in them. The desktop ones keep their network sockets on the back.
// Every one has two console sockets, both printed COM: an RJ45, and a micro-USB one on the front that is drawn as a USB socket.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, onBack, plugPack, slots, usb, usbConsole, type Codes } from './parts.ts';

const guide = (models: string): string => `https://docs.sophos.com/nsg/hardware/operatinginstructions/xgs/sophos-operating-instructions-xgs-${models}.pdf`;
const base = { maker: 'Sophos', kind: 'firewall', finish: 'white' } as const;
/** Where a socket is: millimetres from the left edge, then from the top edge. */
type Spot = [x: number, y: number];
const com = (extra: Partial<PortGroup>): PortGroup => consolePort({ labels: ['COM'], ...extra });
const microCom = ([x, y]: Spot): PortGroup => usbConsole(x, y, 'COM (USB)');
/** The front has the micro-USB console and a USB socket. */
const desk = (n: number, [width, depth]: [number, number], [micro, stick]: [Spot, Spot], groups: PortGroup[], models: string): Template =>
  makeTemplate({
    ...base, id: `sophos-xgs-${n}`, model: `XGS ${n}`, form: 'desktop', width, height: 44, depth, source: guide(models),
    groups: [usb(1, { id: 'front', labels: ['USB front'], x: stick[0], y: stick[1] }), microCom(micro), ...onBack(...groups)],
  });
/** The optional second supply hangs on the back and plugs in at 'Power 2', which is under a small cover. COM is drawn 1 mm low, to leave room above it for its name. */
const rack = (n: number, slotGroups: PortGroup[]): Template =>
  makeTemplate({
    ...base, id: `sophos-xgs-${n}`, model: `XGS ${n}`, depth: 405, source: guide('2100-2300-3100-3300'),
    groups: [
      com({ x: 133.2, y: 6.7 }), usb(2, { rows: 2, x: 133.4, y: 20.8 }), microCom([116.5, 31.8]), jack('mgmt', 'MGMT', { x: 156.3, y: 22.6, role: 'management' }), ...slotGroups,
      jacks('lan', 8, { rows: 2, block: 2, labels: ['2/WAN', '1/LAN', '4', '3/DMZ', '6', '5', '8', '7'], x: 273.9, y: 10 }),
      plugPack({ labels: ['Power 2'], x: 296.5, y: 25.3 }), usb(1, { id: 'back', labels: ['USB back'], face: 'rear', x: 345, y: 29.5 }), mains(1, { x: 374.2, y: 15.3 })],
  });

const FIRST = ['1/LAN', '2/WAN', '3/DMZ', '4'];
/** The RJ45 console is right above the USB socket on the back. */
const column = (x: number, y: number): PortGroup[] => [com({ x, y }), usb(1, { x: x + 0.1, y: y + 14.8 })];
/** One socket for a plug pack, or two of them side by side: the second is for a spare. */
const plugs = (y: number, first: number, second?: number): PortGroup[] => [
  plugPack({ labels: ['DC IN 1'], x: first, y }), ...(second == null ? [] : [plugPack({ id: 'dc2', labels: ['DC IN 2'], x: second, y })])];
const small = '87-87w-107-107w', smaller = '88-88w-108-108w', middle = '116-116w-126-126w-136-136w', newer = '118-118w-128-128w-138';
const sfp = (count: number, x: number, y: number | null, extra: Partial<PortGroup> = {}): PortGroup => slots('sfp', count, { prefix: 'F', speed: 1000, x, y, ...extra });

const smallFront: [Spot, Spot] = [[16.5, 28.7], [35.9, 22.7]];
const middleFront: [Spot, Spot] = [[27.5, 30.2], [45.4, 24.1]];
const newerFront: [Spot, Spot] = [[28.8, 31.4], [54.9, 25.2]];
const nine = [
  ...plugs(25, 43.5, 59.6), ...column(76.8, 13.3), jacks('lan', 8, { rows: 2, block: 1, speed: 2500, labels: [...FIRST, '5', '6', '7', '8'], x: 101.5, y: 8.9 }),
  jack('lan2', '9', { speed: 2500, x: 180.4, y: 22.9 }), sfp(1, 199, 25.1)];
const twelve = (speed: number): PortGroup[] => [
  ...plugs(24.7, 18.5, 36.5), ...column(56.5, 13.2), sfp(2, 91, 11.6, { rows: 2 }), jacks('lan', 8, { rows: 2, x: 110.8, y: 8.9 }), jacks('lan2', 2, { rows: 2, start: 9, x: 189.5, y: 8.9 }),
  jacks('lan3', 2, { rows: 2, labels: ['11/PoE1', '12/PoE2'], speed, poe: 'at', x: 211.7, y: 8.9 })];

export const SOPHOS: Template[] = [
  desk(87, [230, 205.5], smallFront, [...plugs(23, 22.1), ...column(65.4, 11.4), sfp(1, 100.6, 23.5), jacks('lan', 4, { rows: 2, labels: FIRST, x: 127.3, y: 7.4 })], small),
  desk(107, [230, 205.5], smallFront, [
    ...plugs(23.1, 22.1, 37.2), ...column(65.4, 11.4), sfp(1, 100.6, 23.5), jacks('lan', 8, { rows: 2, labels: [...FIRST, '5/DMZ', '6', '7', '8'], x: 128.9, y: 7.4 })], small),
  desk(88, [200, 180], smallFront, [...plugs(23, 58.3), ...column(77.5, 11.6), jacks('lan', 4, { rows: 2, speed: 2500, labels: FIRST, x: 115.1, y: 7.2 })], smaller),
  desk(108, [260, 180], [[31.6, 29.1], [51, 23.2]], [
    ...plugs(23.3, 57.9, 73), ...column(93.4, 11.6), sfp(1, 129, 23.7), jacks('lan', 4, { rows: 2, speed: 2500, labels: FIRST, x: 152.1, y: 7.2 }),
    jacks('lan2', 2, { rows: 2, start: 5, speed: 2500, x: 189.3, y: 7.2 })], smaller),
  // 7 is right above 8. They are two groups because only 8 gives power.
  desk(116, [320, 213], middleFront, [
    ...plugs(24.7, 18.5, 36.5), ...column(56.5, 13.2), sfp(1, 91.1, 25.9), jacks('lan', 6, { rows: 2, block: 1, x: 113.4, y: 8.9 }),
    jack('lan2', '7', { x: 211.8, y: 8.9 }), jack('lan3', '8/PoE', { x: 211.8, y: 22.9, poe: 'at' })], middle),
  desk(118, [320, 212], newerFront, nine, newer),
  desk(126, [320, 213], middleFront, twelve(1000), middle),
  desk(128, [320, 212], newerFront, nine, newer),
  desk(136, [320, 213], middleFront, twelve(2500), middle),
  // F1 and F2 are really 7 mm further apart than one group can show.
  desk(138, [320, 212], [[27.3, 31.3], [45.3, 25]], [
    ...plugs(25, 35.1, 51.2), ...column(70.3, 13.3), sfp(2, 97.8, 25.5, { block: 1, speed: 10_000 }), jacks('lan', 4, { rows: 2, block: 1, labels: FIRST, x: 148.6, y: 8.9 }),
    jacks('lan2', 2, { rows: 2, labels: ['5/PoE1', '6/PoE2'], speed: 2500, poe: 'at', x: 211.4, y: 8.9 })], newer),
  rack(2100, [sfp(2, 231.2, 26.4, { block: 1 })]),
  rack(2300, [sfp(2, 231.2, 26.4, { block: 1 })]),
  rack(3100, [sfp(2, 185.5, 26.4, { block: 1, speed: 10_000 }), sfp(2, 231.2, 26.4, { id: 'sfp2', block: 1, start: 3 })]),
  rack(3300, [sfp(2, 185.5, 26.4, { block: 1, speed: 10_000 }), sfp(2, 231.2, 26.4, { id: 'sfp2', block: 1, start: 3 })]),
];

/** A w at the end means aerials and Wi-Fi. The instructions draw both versions as one box. */
export const SOPHOS_CODES: Codes = Object.fromEntries([87, 107, 88, 108, 116, 118, 126, 128, 136].map((n) => [`sophos-xgs-${n}`, [`XGS ${n}w`]]));
