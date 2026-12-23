// Sophos XGS firewalls. Ports, sizes and printed names are from the operating instructions for each group of models,
// and x positions were measured on the drawings in them. The desktop ones keep their network sockets on the back.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, onBack, slots, usb, type Codes } from './parts.ts';

const guide = (models: string): string => `https://docs.sophos.com/nsg/hardware/operatinginstructions/xgs/sophos-operating-instructions-xgs-${models}.pdf`;
const base = { maker: 'Sophos', kind: 'firewall', finish: 'white' } as const;
/** The front has one USB socket, `front` mm from the left. */
const desk = (n: number, [width, depth, front]: [number, number, number], groups: PortGroup[], models: string): Template =>
  makeTemplate({
    ...base, id: `sophos-xgs-${n}`, model: `XGS ${n}`, form: 'desktop', width, height: 44, depth, source: guide(models),
    groups: [usb(1, { id: 'front', labels: ['USB front'], x: front }), ...onBack(...groups)],
  });
const rack = (n: number, slotGroups: PortGroup[]): Template =>
  makeTemplate({
    ...base, id: `sophos-xgs-${n}`, model: `XGS ${n}`, depth: 405, source: guide('2100-2300-3100-3300'),
    groups: [
      consolePort({ x: 119 }), usb(2, { rows: 2, x: 134.2 }), jack('mgmt', 'MGMT', { x: 156.2, role: 'management' }), ...slotGroups,
      jacks('lan', 8, { rows: 2, block: 2, labels: ['2/WAN', '1/LAN', '4', '3/DMZ', '6', '5', '8', '7'], x: 274.2 }),
      usb(1, { id: 'back', labels: ['USB back'], face: 'rear', x: 345.8 }), mains(1, { x: 374.8 })],
  });

const FIRST = ['1/LAN', '2/WAN', '3/DMZ', '4'];
/** The console sits above the USB socket on the real thing. Side by side is as close as a flat list of sockets gets. */
const side = (x: number): PortGroup[] => [consolePort({ x }), usb(1, { x: x + 14.6 })];
const small = '87-87w-107-107w', smaller = '88-88w-108-108w', middle = '116-116w-126-126w-136-136w', newer = '118-118w-128-128w-138';
const sfp = (count: number, x: number, extra: Partial<PortGroup> = {}): PortGroup => slots('sfp', count, { prefix: 'F', speed: 1000, x, ...extra });

const nine = [...side(65.5), jacks('lan', 8, { rows: 2, block: 1, speed: 2500, labels: [...FIRST, '5', '6', '7', '8'], x: 100.1 }), jack('lan2', '9', { speed: 2500, x: 179.9 }), sfp(1, 199)];
const twelve = (speed: number): PortGroup[] => [
  ...side(54.9), sfp(2, 90, { rows: 2 }), jacks('lan', 8, { rows: 2, x: 110.4 }), jacks('lan2', 2, { rows: 2, start: 9, x: 190.4 }),
  jacks('lan3', 2, { rows: 2, labels: ['11/PoE1', '12/PoE2'], speed, poe: 'at', x: 212.9 })];

export const SOPHOS: Template[] = [
  desk(87, [230, 205.5, 34.2], [...side(56.8), sfp(1, 100), jacks('lan', 4, { rows: 2, labels: FIRST, x: 127.6 })], small),
  desk(107, [230, 205.5, 34.2], [...side(56.8), sfp(1, 100), jacks('lan', 8, { rows: 2, labels: [...FIRST, '5/DMZ', '6', '7', '8'], x: 129.8 })], small),
  desk(88, [200, 180, 34.8], [...side(70), jacks('lan', 4, { rows: 2, speed: 2500, labels: FIRST, x: 115.9 })], smaller),
  desk(108, [260, 180, 50.8], [...side(86), sfp(1, 129), jacks('lan', 4, { rows: 2, speed: 2500, labels: FIRST, x: 152.4 }), jacks('lan2', 2, { rows: 2, start: 5, speed: 2500, x: 189.4 })], smaller),
  desk(116, [320, 213, 44.8], [
    ...side(54.9), sfp(1, 90), jacks('lan', 6, { rows: 2, block: 1, x: 113 }), jack('lan2', '7', { x: 205.8 }), jack('lan3', '8/PoE', { x: 219.9, poe: 'at' })], middle),
  desk(118, [320, 212, 54.5], nine, newer),
  desk(126, [320, 213, 44.8], twelve(1000), middle),
  desk(128, [320, 212, 54.5], nine, newer),
  desk(136, [320, 213, 44.8], twelve(2500), middle),
  desk(138, [320, 212, 45.1], [
    ...side(60.4), sfp(2, 97, { block: 1, speed: 10_000 }), jacks('lan', 4, { rows: 2, block: 1, labels: FIRST, x: 148.9 }),
    jacks('lan2', 2, { rows: 2, labels: ['5/PoE1', '6/PoE2'], speed: 2500, poe: 'at', x: 212.8 })], newer),
  rack(2100, [sfp(2, 231.3, { block: 1 })]),
  rack(2300, [sfp(2, 231.3, { block: 1 })]),
  rack(3100, [sfp(2, 185.7, { block: 1, speed: 10_000 }), sfp(2, 231.3, { id: 'sfp2', block: 1, start: 3 })]),
  rack(3300, [sfp(2, 185.7, { block: 1, speed: 10_000 }), sfp(2, 231.3, { id: 'sfp2', block: 1, start: 3 })]),
];

/** A w at the end means aerials and Wi-Fi. The instructions draw both versions as one box. */
export const SOPHOS_CODES: Codes = Object.fromEntries([87, 107, 88, 108, 116, 118, 126, 128, 136].map((n) => [`sophos-xgs-${n}`, [`XGS ${n}w`]]));
