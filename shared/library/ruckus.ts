// Ruckus ICX 7150 switches. Ports are from the hardware installation guide, sizes from the technical specifications that go
// with it, and positions were measured on the drawings in the guide.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, slots, usb, type Codes } from './parts.ts';

const GUIDE = 'https://docs.ruckuswireless.com/fastiron/hardware/icx7150-installguide/icx7150-installguide.pdf';
const icx = (size: string, depth: number, groups: PortGroup[], extra: Partial<Template> = {}): Template =>
  makeTemplate({ id: `ruckus-icx7150-${size.toLowerCase()}`, maker: 'Ruckus', model: `ICX 7150-${size}`, kind: 'switch', depth, source: GUIDE, groups, ...extra });

const management = (x: number | null = null): PortGroup => jack('mgmt', 'Mgmt', { role: 'management', x });
/** Two jacks and the module slots, printed C1, C2 and X1 on. The slots run at 1 or 10 Gb/s depending on the licence. */
const uplinks = (jackX: number | null, slotX: number | null, count: number): PortGroup[] => [
  jacks('up', 2, { rows: 2, prefix: 'C', role: 'uplink', x: jackX }), slots('up2', count, { rows: 2, prefix: 'X', x: slotX })];

const compact = icx('C12P', 213, [
  consolePort({ x: 70.6 }), usb(1, { x: 85 }), management(99.4), // the USB socket is really under the management jack
  jacks('lan', 12, { rows: 2, poe: 'at', x: 121.6 }), ...uplinks(213.4, 233.7, 2), mains(1, { x: 230.7 }),
], { form: 'desktop', width: 269, height: 43.7, finish: 'white' });

const rack24 = (size: string, poe: Poe): Template => icx(size, 280, [
  consolePort({ x: 183 }), usb(1, { x: 197.4 }), management(211.7),
  jacks('lan', 24, { rows: 2, block: 6, poe, x: 230 }), ...uplinks(407.9, 426, 4), mains(1, { x: 425.5 })]);

/** With 48 jacks the console is on the back. The USB socket under the management jack is left out because there is no room for it. */
const rack48 = (size: string, poe: Poe): Template => icx(size, 370, [
  management(), jacks('lan', 48, { rows: 2, block: 6, poe }), ...uplinks(null, null, 4), consolePort({ face: 'rear', x: 208.4 }), mains(1, { x: 425.5 })]);

export const RUCKUS: Template[] = [compact, rack24('24', 'none'), rack24('24P', 'at'), rack48('48', 'none'), rack48('48P', 'at')];

/** Order codes from Ruckus's datasheet: the ending says which speed the slots are licensed for. The 48PF is a 48P with a bigger power supply. */
const LICENCES = ['4X1G', '2X10G', '4X10GR'];
const sold = (...sizes: string[]): string[] => sizes.flatMap((size) => [`ICX7150-${size}`, ...LICENCES.map((l) => `ICX7150-${size}-${l}`)]);
export const RUCKUS_CODES: Codes = {
  'ruckus-icx7150-c12p': ['ICX7150-C12P-2X1G', 'ICX7150-C12P-2X10GR'],
  'ruckus-icx7150-24': sold('24'),
  'ruckus-icx7150-24p': sold('24P'),
  'ruckus-icx7150-48': sold('48'),
  'ruckus-icx7150-48p': sold('48P', '48PF'),
};
