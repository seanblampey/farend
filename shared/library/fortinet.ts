// Fortinet FortiGates. Ports and sizes are from the datasheet for each series, and places were measured on the drawings in it.
// The desktop ones keep every socket on the back, numbered from right to left.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, onBack, onTop, plugPack, slots, twoMains, usb, type Codes } from './parts.ts';

const SHEETS = 'https://www.fortinet.com/content/dam/fortinet/assets/data-sheets';
const base = { maker: 'Fortinet', kind: 'firewall', finish: 'white' } as const;
const desk = (name: string, [width, height, depth]: [number, number, number], groups: PortGroup[], sheet: string): Template =>
  makeTemplate({ ...base, id: `fortinet-${name.toLowerCase()}`, model: `FortiGate ${name}`, form: 'desktop', width, height, depth, groups: onBack(...groups), source: `${SHEETS}/fortigate-fortiwifi-${sheet}-series.pdf` });

/** The left end of the 40F and 60F. The USB socket stands upright there. It is drawn lying down on the same spot. */
const start = [plugPack({ x: 12.4, y: 18.2 }), usb(1, { x: 21.7, y: 17.5 }), consolePort({ x: 37, y: 14.8 })];
const numbers = (from: number): string[] => Array.from({ length: from }, (_, i) => `${from - i}`);
/**
 * The 80F keeps its shared internet ports twice: once as slots and once as jacks. Only one of each pair works at a time.
 * The PoE one has the same back with `extra` mm more case above it. The plain one's jacks are really 1 to 3 mm higher, but then their names have no room.
 */
const eighty = (poe: 'none' | 'at', extra: number): PortGroup[] => [
  consolePort({ x: 26.4, y: 7.4 + extra }), usb(1, { x: 26.5, y: 23.4 + extra }), slots('sfp', 2, { rows: 2, prefix: 'SFP', speed: 1000, role: 'wan', x: 47.3, y: 8.4 + extra }),
  jacks('wan', 2, { rows: 2, prefix: 'WAN', role: 'wan', x: 75.1, y: Math.max(6.7, 5.6 + extra) }),
  jacks('lan', 6, { rows: 2, poe, x: 111.8, y: Math.max(6.7, 4.1 + extra) }), jacks('link', 2, { rows: 2, labels: ['A', 'B'], poe, x: 154.1, y: Math.max(6.7, 4.1 + extra) }),
  plugPack({ labels: ['Power 1'], x: 176.2, y: 20.7 + extra }), plugPack({ id: 'dc2', labels: ['Power 2'], x: 189.2, y: 20.7 + extra })];

export const FORTINET: Template[] = [
  desk('40F', [216, 38.5, 160], [
    ...start, jack('wan', 'WAN', { x: 134.3, y: 15.5, role: 'wan' }), jack('link', 'A', { x: 148.4, y: 15.5 }), jacks('lan', 3, { labels: numbers(3), x: 162.5, y: 15.5 })], '40f'),
  desk('60F', [216, 38.5, 160], [
    ...start, jacks('wan', 2, { labels: ['WAN2', 'WAN1'], x: 59, y: 15.5, role: 'wan' }), jack('dmz', 'DMZ', { x: 87.2, y: 15.5 }), jacks('link', 2, { labels: ['B', 'A'], x: 101.3, y: 15.5 }),
    jacks('lan', 5, { labels: numbers(5), x: 134.4, y: 15.5 })], '60f'),
  desk('80F', [216, 40, 178], eighty('none', 0), '80f'),
  desk('80F-POE', [216, 60, 178], eighty('at', 21), '80f'),
  makeTemplate({
    ...base, id: 'fortinet-100f', model: 'FortiGate 100F', depth: 254, source: `${SHEETS}/zh_cn/fortigate-100f-series.pdf`,
    // Measured on the drawings in its quick start guide, which has power supply 1 on the right as you look at the back.
    // Slots 17 to 20 and jacks 17 to 20 are the same four ports.
    groups: [
      usb(1, { x: 121.9, y: 24.7 }), consolePort({ x: 137.5, y: 22 }), jack('dmz', 'DMZ', { ...onTop, x: 159.2, y: 9 }), jack('mgmt', 'MGMT', { role: 'management', x: 159.2, y: 23 }),
      jacks('wan', 2, { rows: 2, prefix: 'WAN', role: 'wan', x: 180.8 }), jacks('ha', 2, { rows: 2, prefix: 'HA', x: 195.2 }), jacks('lan', 4, { rows: 2, x: 209.6 }),
      jacks('lan2', 8, { rows: 2, start: 5, x: 245 }), slots('up', 2, { rows: 2, prefix: 'X', x: 307.5 }), slots('sfp', 8, { rows: 2, start: 13, speed: 1000, role: 'lan', x: 325.9 }),
      jacks('lan3', 4, { rows: 2, start: 17, block: 1, x: 392.4 }), ...twoMains(387.5, 69, 15.9)],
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
