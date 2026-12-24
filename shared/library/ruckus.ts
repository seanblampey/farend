// Ruckus ICX 7150 switches. Ports are from the hardware installation guide, sizes from the technical specifications that go
// with it, and positions were measured on the drawings in the guide.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, slots, usb, usbConsole, type Codes } from './parts.ts';

const GUIDE = 'https://docs.ruckuswireless.com/fastiron/hardware/icx7150-installguide/icx7150-installguide.pdf';
const icx = (size: string, depth: number, groups: PortGroup[], extra: Partial<Template> = {}): Template =>
  makeTemplate({ id: `ruckus-icx7150-${size.toLowerCase()}`, maker: 'Ruckus', model: `ICX 7150-${size}`, kind: 'switch', depth, source: GUIDE, groups, ...extra });

/** The management jack stands above the USB socket. Of the two consoles, the RJ45 one keeps the plain name and the other is USB-C. */
const service = (x: number, y: number, usbConX: number, usbConY: number): PortGroup[] => [
  usbConsole(usbConX, usbConY), jack('mgmt', 'Mgmt', { role: 'management', x, y }), usb(1, { x, y: y + 14.2 })];
/** Two jacks and the module slots, printed C1, C2 and X1 on. The slots run at 1 or 10 Gb/s depending on the licence. */
const uplinks = (jackX: number, slotX: number, y: number, count: number): PortGroup[] => [
  jacks('up', 2, { rows: 2, prefix: 'C', role: 'uplink', x: jackX, y }), slots('up2', count, { rows: 2, prefix: 'X', x: slotX, y: y + 2.6 })];

const compact = icx('C12P', 213, [
  ...service(99.5, 14, 29.9, 8.1), consolePort({ x: 77.8, y: 22.5 }),
  jacks('lan', 12, { rows: 2, poe: 'at', x: 121.5, y: 9.8 }), ...uplinks(213.5, 233.8, 9.6, 2), mains(1, { x: 231, y: 11.8 }),
], { form: 'desktop', width: 269, height: 43.7, finish: 'white' });

const RACK_UPLINKS = uplinks(407.9, 425.8, 10.5, 4);
const RACK_MAINS = mains(1, { x: 425.1, y: 8.8 });
const rack24 = (size: string, poe: Poe): Template => icx(size, 280, [
  ...service(211.2, 15.2, 203.8, 6.7), consolePort({ x: 190.4, y: 23.7 }),
  jacks('lan', 24, { rows: 2, block: 6, poe, x: 229.7, y: 10.8 }), ...RACK_UPLINKS, RACK_MAINS]);

/** With 48 jacks the RJ45 console is on the back. */
const rack48 = (size: string, poe: Poe): Template => icx(size, 370, [
  ...service(36.8, 15.2, 31.5, 6.7), jacks('lan', 48, { rows: 2, block: 6, poe, x: 53.2, y: 10.8 }), ...RACK_UPLINKS,
  consolePort({ face: 'rear', x: 207.8, y: 23.6 }), RACK_MAINS]);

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
