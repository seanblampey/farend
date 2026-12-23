// SonicWall TZ firewalls, seventh generation. Printed names and x positions are from the drawings in SonicWall's guides,
// sizes and speeds from the datasheet for the whole range. The USB sockets are on the front and the rest on the back.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jacks, onBack, slots, usb, type Codes } from './parts.ts';

const SMALL = { width: 190, height: 35, depth: 135, source: 'https://assets-cms.sonicwall.com/technical-documentation/pdf/tz270-370-470-series-quick-start-guide/tz270-370-470-series-quick-start-guide.pdf' };
const LARGE = { width: 225, height: 35, depth: 150, source: 'https://www.sonicwall.com/support/technical-documentation/docs/sonicos-7-0-0-0-getting_started_tz/Content/tz-back-panel.htm' };
const tz = (n: number, size: typeof SMALL, back: PortGroup[]): Template =>
  makeTemplate({
    ...size, id: `sonicwall-tz${n}`, maker: 'SonicWall', model: `TZ${n}`, kind: 'firewall', form: 'desktop', finish: 'black',
    groups: [usb(2, { rows: 2, labels: ['U0', 'USB'], x: 52.6 }), ...onBack(...back)],
  });

/** Numbered from the right, in pairs: X0 above X1 at the far end. */
const eight = (x: number): PortGroup => jacks('lan', 8, { rows: 2, labels: ['X6', 'X7', 'X4', 'X5', 'X2/WAN', 'X3', 'X0/LAN', 'X1/WAN'], x });
const pair = (speed: number, x: number): PortGroup => slots('sfp', 2, { rows: 2, prefix: 'X', start: 8, speed, x });

export const SONICWALL: Template[] = [
  tz(270, SMALL, [consolePort({ x: 32.5 }), eight(70.6)]),
  tz(370, SMALL, [consolePort({ x: 32.5 }), eight(70.6)]),
  tz(470, SMALL, [consolePort({ x: 32.5 }), pair(2500, 50.6), eight(70.6)]),
  tz(570, LARGE, [consolePort({ x: 65.6 }), pair(5000, 83.7), eight(104.9)]),
  tz(670, LARGE, [consolePort({ x: 65.6 }), pair(10_000, 83.7), eight(104.9)]),
];

/** A W at the end means Wi-Fi: the guides say the ports are the same. */
export const SONICWALL_CODES: Codes = Object.fromEntries([270, 370, 470, 570].map((n) => [`sonicwall-tz${n}`, [`TZ${n}W`]]));
