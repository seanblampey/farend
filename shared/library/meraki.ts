// Cisco Meraki security appliances and switches. Sizes and speeds are from the datasheets on documentation.meraki.com,
// printed names and places from the drawings in the installation guide for each series.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { jack, jacks, mains, onBack, plugPack, slots, usb, type Codes } from './parts.ts';

const DOCS = 'https://documentation.meraki.com';
const MX_GUIDE = `${DOCS}/SASE_and_SD-WAN/MX/Install_and_Get_Started/Installation_Guides/MX67%2F%2FMX68_Installation_Guide`;
const guide = (series: string): string => `${DOCS}/Switching/MS_-_Switches/Install_and_Get_Started/Installation_Guides/${series}_Series_Installation_Guide`;

const mx = (n: number, width: number, depth: number, groups: PortGroup[]): Template =>
  makeTemplate({ id: `meraki-mx${n}`, maker: 'Cisco Meraki', model: `MX${n}`, kind: 'firewall', form: 'desktop', finish: 'silver', width, height: 27, depth, groups: onBack(...groups), source: MX_GUIDE });
const ms = (name: string, series: string, extra: Partial<Template>): Template =>
  makeTemplate({ id: `meraki-${name.toLowerCase()}`, maker: 'Cisco Meraki', model: name, kind: 'switch', finish: 'silver', source: guide(series), ...extra });

type Size = [width: number, height: number, depth: number];
const SLIM: Size = [222, 28, 150], TALL: Size = [228.6, 44.5, 217.9]; // the drawings show 9 inches as the width
const desk = (name: string, series: string, [width, height, depth]: Size, groups: PortGroup[]): Template => ms(name, series, { form: 'desktop', width, height, depth, groups });
/** The ones without a fan. Their power socket is on the back. */
const eight = (poe: Poe, x: number, slotsX: number, power: number): PortGroup[] => [
  jacks('lan', 8, { poe, x, y: 7.3 }), slots('up', 2, { prefix: 'SFP ', start: 9, speed: 1000, x: slotsX, y: 11.6 }), plugPack({ x: power })];

type Spot = [x: number, y: number];
/** Where the management jack and the mains inlet are. The MS120 and MS125 share a back panel, and the MS130 has a slightly different one for each size. */
const back = ([x, y]: Spot, [mainsX, mainsY]: Spot): PortGroup[] => [jack('mgmt', 'Management', { face: 'rear', role: 'management', x, y }), mains(1, { x: mainsX, y: mainsY })];
const OLD_BACK = back([63.6, 21.1], [407.1, 9.8]);
const BACK_24 = back([56.8, 21.2], [405.3, 7.9]);
const BACK_24P = back([59.5, 20.2], [406.2, 9.3]);
const BACK_48 = back([64.8, 21], [406.4, 8.5]);
const up = (start: number, plus: boolean): PortGroup =>
  slots('up', 4, { rows: 2, prefix: plus ? 'SFP+ ' : 'SFP ', start, speed: plus ? 10_000 : 1000, x: 405.3, y: 10.9 });

const rack24 = (name: string, series: string, poe: Poe, plus: boolean, rear: PortGroup[]): Template =>
  ms(name, series, { depth: 250, groups: [jacks('lan', 24, { rows: 2, block: 6, poe, x: 227.8, y: 8 }), up(25, plus), ...rear] });
/** These nearly fill the front, which leaves about 30 mm at the left for a name. */
const rack48 = (name: string, series: string, poe: Poe, plus: boolean, rear: PortGroup[], depth = poe === 'none' ? 250 : 340): Template =>
  ms(name, series, { depth, groups: [jacks('lan', 48, { rows: 2, block: 6, poe, x: 49.4, y: 8 }), up(49, plus), ...rear] });

export const MERAKI: Template[] = [
  mx(67, 239, 130, [usb(1, { x: 54.3, y: 7.1 }), jack('wan', '1 WAN', { x: 88.4, y: 3.7, role: 'wan' }), jacks('lan', 4, { start: 2, x: 111.2, y: 3.7 }), plugPack({ x: 176.8, y: 5.9 })]),
  // Its USB socket, for a 4G stick, is on the side of the case nearest the power socket, so it is drawn just round the corner, on the back.
  mx(68, 284, 148, [
    jacks('wan', 2, { labels: ['1 WAN', '2 WAN'], x: 44.9, y: 3.7, role: 'wan' }), jacks('lan', 8, { start: 3, x: 78.4, y: 3.7 }), jacks('lan2', 2, { start: 11, poe: 'at', x: 197.1, y: 3.7 }),
    plugPack({ x: 231.3, y: 5.1 }), usb(1, { labels: ['USB (side)'], x: 268, y: 6.8 })]),

  desk('MS120-8', 'MS120-8', SLIM, eight('none', 38.7, 156, 181.5)),
  desk('MS120-8LP', 'MS120-8', SLIM, eight('at', 38.7, 156, 181.5)),
  desk('MS120-8FP', 'MS120-8', TALL, [
    jacks('lan', 8, { poe: 'at', x: 42, y: 21 }), slots('up', 2, { prefix: 'SFP ', start: 9, speed: 1000, x: 159.4, y: 24.7 }), mains(1, { x: 143.4, y: 10.6 })]),
  rack24('MS120-24', 'MS120', 'none', false, OLD_BACK),
  rack24('MS120-24P', 'MS120', 'at', false, OLD_BACK),
  rack48('MS120-48', 'MS120', 'none', false, OLD_BACK),
  rack48('MS120-48LP', 'MS120', 'at', false, OLD_BACK),
  rack48('MS120-48FP', 'MS120', 'at', false, OLD_BACK),

  rack24('MS125-24', 'MS125', 'none', true, OLD_BACK),
  rack24('MS125-24P', 'MS125', 'at', true, OLD_BACK),
  rack48('MS125-48', 'MS125', 'none', true, OLD_BACK),
  rack48('MS125-48LP', 'MS125', 'at', true, OLD_BACK),
  rack48('MS125-48FP', 'MS125', 'at', true, OLD_BACK),

  desk('MS130-8', 'MS130', SLIM, eight('none', 40.1, 156.2, 180.5)),
  desk('MS130-8P', 'MS130', SLIM, eight('at', 38.6, 155.6, 180.5)),
  desk('MS130-8X', 'MS130', TALL, [
    jacks('lan', 6, { poe: 'at', x: 42.1, y: 21.3 }), jacks('lan2', 2, { start: 7, speed: 2500, poe: 'at', x: 127.1, y: 21.3 }), slots('up', 2, { prefix: 'SFP+ ', start: 9, x: 158.8, y: 24.7 }),
    plugPack({ x: 172.9, y: 23.1 })]),
  desk('MS130-12X', 'MS130', TALL, [
    jacks('lan', 8, { rows: 2, poe: 'at', x: 54.4 }), jacks('lan2', 4, { rows: 2, start: 9, speed: 2500, poe: 'at', x: 110.4 }), slots('up', 2, { rows: 2, prefix: 'SFP+ ', start: 13, x: 154 }),
    plugPack({ x: 175.1, y: 24.7 })]),
  rack24('MS130-24', 'MS130', 'none', false, BACK_24),
  rack24('MS130-24P', 'MS130', 'at', false, BACK_24P),
  ms('MS130-24X', 'MS130', {
    depth: 250,
    groups: [jacks('lan', 18, { rows: 2, block: 6, poe: 'at', x: 227.8, y: 8 }), jacks('lan2', 6, { rows: 2, start: 19, speed: 2500, poe: 'at', x: 359.3, y: 8 }), up(25, true), ...BACK_24P],
  }),
  rack48('MS130-48', 'MS130', 'none', false, BACK_48),
  rack48('MS130-48P', 'MS130', 'at', false, BACK_48),
  ms('MS130-48X', 'MS130', {
    depth: 340,
    groups: [jacks('lan', 40, { rows: 2, block: 6, poe: 'at', x: 49.4, y: 8 }), jacks('lan2', 8, { rows: 2, start: 41, speed: 2500, poe: 'at', x: 345.2, y: 8 }), up(49, true), ...BACK_48],
  }),
];

/** Wi-Fi and mobile versions have the same sockets as the plain one: they share a page in the guide. */
export const MERAKI_CODES: Codes = {
  'meraki-mx67': ['MX67W', 'MX67C'],
  'meraki-mx68': ['MX68W', 'MX68CW'],
};
