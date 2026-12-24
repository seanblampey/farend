// SonicWall TZ firewalls, seventh generation. Printed names and places are from the drawings in SonicWall's guides,
// sizes and speeds from the datasheet for the whole range. The USB sockets are on the front and the rest on the back.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, onBack, plugPack, slots, usb, usbConsole, type Codes } from './parts.ts';

const SMALL = { width: 190, height: 35, depth: 135, source: 'https://assets-cms.sonicwall.com/technical-documentation/pdf/tz270-370-470-series-quick-start-guide/tz270-370-470-series-quick-start-guide.pdf' };
const LARGE = { width: 225, height: 35, depth: 150, source: 'https://www.sonicwall.com/support/technical-documentation/docs/sonicos-7-0-0-0-getting_started_tz/Content/tz-back-panel.htm' };
const tz = (name: string, size: typeof SMALL, back: PortGroup[]): Template =>
  makeTemplate({
    ...size, id: `sonicwall-tz${name.toLowerCase()}`, maker: 'SonicWall', model: `TZ${name}`, kind: 'firewall', form: 'desktop', finish: 'black',
    groups: [usb(2, { rows: 2, labels: ['U0', 'USB'], x: 52.6 }), ...onBack(...back)],
  });

/** Numbered from the right, in pairs: X0 above X1 at the far end. The jacks nearly fill the height, so the top row's names have no room. */
const eight = (x: number, y: number): PortGroup => jacks('lan', 8, { rows: 2, labels: ['X6', 'X7', 'X4', 'X5', 'X2/WAN', 'X3', 'X0/LAN', 'X1/WAN'], x, y });
/** Drawn up to 2 mm low, to leave room above them for their names. */
const pair = (speed: number, x: number): PortGroup => slots('sfp', 2, { rows: 2, prefix: 'X', start: 8, speed, x, y: 6.7 });
const small = [consolePort({ x: 32.8, y: 16.6 }), eight(71.35, 2.4), plugPack({ x: 149.9, y: 18.5 })];
/** A second console below the first, on micro-USB, and a second socket for a spare supply. The right-hand socket is printed 1. */
const large = [
  consolePort({ x: 65.8, y: 16 }), usbConsole(65.8, 28),
  plugPack({ labels: ['Power 1'], x: 184.3, y: 18 }), plugPack({ id: 'dc2', labels: ['Power 2'], x: 171.5, y: 18 })];

export const SONICWALL: Template[] = [
  tz('270', SMALL, small),
  tz('370', SMALL, small),
  tz('470', SMALL, [...small, pair(2500, 50.7)]),
  tz('570', LARGE, [...large, pair(5000, 83.7), eight(104.85, 2.3)]),
  // The same back as the TZ570, where X3 to X7 give power. X2 and X3 are one above the other, and so are X0 and X1.
  tz('570P', LARGE, [
    ...large, pair(5000, 83.7), jacks('lan', 4, { rows: 2, labels: ['X6', 'X7', 'X4', 'X5'], poe: 'at', x: 104.85, y: 2.3 }),
    jack('lan2', 'X3', { poe: 'at', x: 133.05, y: 16.3 }), jack('lan3', 'X0/LAN', { x: 147.15, y: 2.3 }),
    jack('wan', 'X1/WAN', { role: 'wan', x: 147.15, y: 16.3 }), jack('wan2', 'X2/WAN', { role: 'wan', x: 133.05, y: 2.3 })]),
  tz('670', LARGE, [...large, pair(10_000, 83.7), eight(104.85, 2.3)]),
];

/** A W at the end means Wi-Fi: the guides say the ports are the same. */
export const SONICWALL_CODES: Codes = Object.fromEntries([270, 370, 470, 570].map((n) => [`sonicwall-tz${n}`, [`TZ${n}W`]]));
