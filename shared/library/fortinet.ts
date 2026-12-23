// Fortinet FortiGates. Ports and sizes are from the datasheet for each series, and x positions were measured on the drawings in it.
// The desktop ones keep every socket on the back, numbered from right to left.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, onBack, slots, usb, type Codes } from './parts.ts';

const SHEETS = 'https://www.fortinet.com/content/dam/fortinet/assets/data-sheets';
const base = { maker: 'Fortinet', kind: 'firewall', finish: 'white' } as const;
const desk = (name: string, [width, height, depth]: [number, number, number], groups: PortGroup[], sheet: string): Template =>
  makeTemplate({ ...base, id: `fortinet-${name.toLowerCase()}`, model: `FortiGate ${name}`, form: 'desktop', width, height, depth, groups: onBack(...groups), source: `${SHEETS}/fortigate-fortiwifi-${sheet}-series.pdf` });

const start = [usb(1, { x: 21.5 }), consolePort({ x: 36.9 })];
const numbers = (from: number): string[] => Array.from({ length: from }, (_, i) => `${from - i}`);
/** The 80F keeps its shared internet ports twice: once as slots and once as jacks. Only one of each pair works at a time. */
const eighty = (poe: 'none' | 'at'): PortGroup[] => [
  consolePort({ x: 12 }), usb(1, { x: 27 }), slots('sfp', 2, { rows: 2, prefix: 'SFP', speed: 1000, role: 'wan', x: 47.3 }),
  jacks('wan', 2, { rows: 2, prefix: 'WAN', role: 'wan', x: 74.7 }), jacks('lan', 6, { rows: 2, poe, x: 111.5 }), jacks('link', 2, { rows: 2, labels: ['A', 'B'], poe, x: 153.7 })];

export const FORTINET: Template[] = [
  desk('40F', [216, 38.5, 160], [...start, jack('wan', 'WAN', { x: 134.6, role: 'wan' }), jack('link', 'A', { x: 148.8 }), jacks('lan', 3, { labels: numbers(3), x: 162.6 })], '40f'),
  desk('60F', [216, 38.5, 160], [
    ...start, jacks('wan', 2, { labels: ['WAN2', 'WAN1'], x: 59.3, role: 'wan' }), jack('dmz', 'DMZ', { x: 87.2 }), jacks('link', 2, { labels: ['B', 'A'], x: 101.1 }),
    jacks('lan', 5, { labels: numbers(5), x: 134.3 })], '60f'),
  desk('80F', [216, 40, 178], eighty('none'), '80f'),
  desk('80F-POE', [216, 60, 178], eighty('at'), '80f'),
  makeTemplate({
    ...base, id: 'fortinet-100f', model: 'FortiGate 100F', depth: 254, source: `${SHEETS}/zh_cn/fortigate-100f-series.pdf`,
    groups: [
      usb(1, { x: 121.6 }), consolePort({ x: 137.6 }), jacks('mgmt', 2, { rows: 2, labels: ['DMZ', 'MGMT'], role: 'management', x: 159.5 }),
      jacks('wan', 2, { rows: 2, prefix: 'WAN', role: 'wan', x: 181.1 }), jacks('ha', 2, { rows: 2, prefix: 'HA', x: 195.5 }), jacks('lan', 4, { rows: 2, x: 209.6 }),
      jacks('lan2', 8, { rows: 2, start: 5, x: 245.1 }), slots('up', 2, { rows: 2, prefix: 'X', x: 308 }), slots('sfp', 8, { rows: 2, start: 13, speed: 1000, role: 'lan', x: 327.6 }),
      jacks('lan3', 4, { rows: 2, start: 17, block: 1, x: 393.3 }), mains(2)],
  }),
];

/** Order codes and serial number prefixes. A model ending in 1 is the same box with a drive inside, and a FortiWiFi is the same box with aerials: each pair shares a datasheet. */
export const FORTINET_CODES: Codes = {
  'fortinet-40f': ['FG-40F', 'FGT-40F', 'FWF-40F', 'FortiWiFi 40F'],
  'fortinet-60f': ['FG-60F', 'FGT-60F', 'FWF-60F', 'FortiWiFi 60F', 'FG-61F', 'FGT-61F', 'FWF-61F', 'FortiGate 61F', 'FortiWiFi 61F'],
  'fortinet-80f': ['FG-80F', 'FGT-80F', 'FG-81F', 'FGT-81F', 'FortiGate 81F'],
  'fortinet-80f-poe': ['FG-80F-POE', 'FG-81F-POE', 'FortiGate 81F-POE'],
  'fortinet-100f': ['FG-100F', 'FGT-100F', 'FG-101F', 'FGT-101F', 'FortiGate 101F'],
};
