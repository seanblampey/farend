// Cisco Meraki security appliances and switches. Sizes and speeds are from the datasheets on documentation.meraki.com,
// printed names and x positions from the drawings in the installation guide for each series.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { jack, jacks, mains, onBack, slots, usb, type Codes } from './parts.ts';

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
const eight = (poe: Poe, x: number, slotsX: number): PortGroup[] => [jacks('lan', 8, { poe, x }), slots('up', 2, { prefix: 'SFP ', start: 9, speed: 1000, x: slotsX })];

const manage = (x: number): PortGroup => jack('mgmt', 'Management', { face: 'rear', role: 'management', x });
/** The MS120 and MS125 share a back panel. The MS130 moves things by a few millimetres. */
const OLD_BACK = [manage(63.8), mains(1, { x: 407.6 })];
const NEW_BACK = [manage(56.5), mains(1, { x: 405.5 })];
const up = (start: number, plus: boolean, x: number | null): PortGroup =>
  slots('up', 4, { rows: 2, prefix: plus ? 'SFP+ ' : 'SFP ', start, speed: plus ? 10_000 : 1000, x });

const rack24 = (name: string, series: string, poe: Poe, plus: boolean, back: PortGroup[]): Template =>
  ms(name, series, { depth: 250, groups: [jacks('lan', 24, { rows: 2, block: 6, poe, x: 227.8 }), up(25, plus, 405.3), ...back] });
/** These fill the front from end to end, so they are laid out around the name rather than placed by the millimetre. */
const rack48 = (name: string, series: string, poe: Poe, plus: boolean, back: PortGroup[], depth = poe === 'none' ? 250 : 340): Template =>
  ms(name, series, { depth, groups: [jacks('lan', 48, { rows: 2, block: 6, poe }), up(49, plus, null), ...back] });

export const MERAKI: Template[] = [
  mx(67, 239, 130, [usb(1, { x: 54.1 }), jack('wan', '1 WAN', { x: 88.1, role: 'wan' }), jacks('lan', 4, { start: 2, x: 111.1 })]),
  mx(68, 284, 148, [jacks('wan', 2, { labels: ['1 WAN', '2 WAN'], x: 44.4, role: 'wan' }), jacks('lan', 8, { start: 3, x: 78.7 }), jacks('lan2', 2, { start: 11, poe: 'at', x: 197.1 })]),

  desk('MS120-8', 'MS120-8', SLIM, eight('none', 38.7, 156)),
  desk('MS120-8LP', 'MS120-8', SLIM, eight('at', 38.7, 156)),
  desk('MS120-8FP', 'MS120-8', TALL, [...eight('at', 41.9, 159.3), mains(1, { x: 143.3 })]),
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

  desk('MS130-8', 'MS130', SLIM, eight('none', 40.2, 156.4)),
  desk('MS130-8P', 'MS130', SLIM, eight('at', 38.4, 155.8)),
  desk('MS130-8X', 'MS130', TALL, [
    jacks('lan', 6, { poe: 'at', x: 42.2 }), jacks('lan2', 2, { start: 7, speed: 2500, poe: 'at', x: 126.8 }), slots('up', 2, { prefix: 'SFP+ ', start: 9, x: 158.9 })]),
  desk('MS130-12X', 'MS130', TALL, [
    jacks('lan', 8, { rows: 2, poe: 'at', x: 54.2 }), jacks('lan2', 4, { rows: 2, start: 9, speed: 2500, poe: 'at', x: 110.6 }), slots('up', 2, { rows: 2, prefix: 'SFP+ ', start: 13, x: 154 })]),
  rack24('MS130-24', 'MS130', 'none', false, NEW_BACK),
  rack24('MS130-24P', 'MS130', 'at', false, NEW_BACK),
  ms('MS130-24X', 'MS130', {
    depth: 250,
    groups: [jacks('lan', 18, { rows: 2, block: 6, poe: 'at', x: 227.8 }), jacks('lan2', 6, { rows: 2, start: 19, speed: 2500, poe: 'at', x: 359.3 }), up(25, true, 405.3), ...NEW_BACK],
  }),
  rack48('MS130-48', 'MS130', 'none', false, NEW_BACK),
  rack48('MS130-48P', 'MS130', 'at', false, NEW_BACK),
  ms('MS130-48X', 'MS130', {
    depth: 340,
    groups: [jacks('lan', 40, { rows: 2, block: 6, poe: 'at' }), jacks('lan2', 8, { rows: 2, start: 41, speed: 2500, poe: 'at' }), up(49, true, null), ...NEW_BACK],
  }),
];

/** Wi-Fi and mobile versions have the same sockets as the plain one: they share a page in the guide. */
export const MERAKI_CODES: Codes = {
  'meraki-mx67': ['MX67W', 'MX67C'],
  'meraki-mx68': ['MX68W', 'MX68CW'],
};
