// Juniper EX2300 and EX3400 switches. Ports, PoE and sizes are from Juniper's hardware guides, and positions were measured
// on the drawings in them. Juniper counts from 0, so the first jack is port 0 and it sits above port 1.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, slots, usb, usbConsole, type Codes } from './parts.ts';

const EX2300 = 'https://www.juniper.net/documentation/us/en/hardware/ex2300/ex2300.pdf';
const EX3400 = 'https://www.juniper.net/documentation/us/en/hardware/ex3400/ex3400.pdf';

const make = (model: string, source: string, depth: number, groups: PortGroup[], extra: Partial<Template> = {}): Template =>
  makeTemplate({ id: `juniper-${model.toLowerCase()}`, maker: 'Juniper', model, kind: 'switch', finish: 'graphite', depth, source, groups, ...extra });

const management = (x: number, y: number, extra: Partial<PortGroup> = {}): PortGroup => jack('mgmt', 'Mgmt', { role: 'management', x, y, ...extra });

/** The compact one has everything but the power on the front. Its two slots are further apart than they are drawn: 34 mm from middle to middle. */
const compact = (model: string, poe: Poe): Template => make(model, EX2300, 238, [
  jacks('lan', 12, { rows: 2, start: 0, poe, x: 38.1, y: 8.7 }), slots('up', 2, { start: 0, prefix: 'SFP+ ', block: 1, x: 148, y: 25 }),
  usb(1, { x: 194.1, y: 23.8 }), management(213.4, 8.4), consolePort({ x: 213.4, y: 21.9 }), usbConsole(230.7, 29.4), mains(1, { x: 231.5, y: 11.8 }),
], { form: 'desktop', width: 279, height: 43.6 });

/** The rack ones have the same front. The small console, a mini USB socket, is on the front of every one of them. */
const front = (count: 24 | 48, poe: Poe): PortGroup[] => [
  jacks('lan', count, { rows: 2, block: 6, start: 0, poe, x: count === 24 ? 207.4 : 29.2, y: 11.3 }),
  slots('up', 4, { start: 0, prefix: 'SFP+ ', x: 384.2, y: 27.5 }), usbConsole(443, 37.4),
];

/** On the back the management jack stands above the USB socket. */
const back = (mgmtX: number, mgmtY: number, conX: number, conY: number): PortGroup[] => [
  usb(1, { face: 'rear', x: mgmtX + 0.1, y: mgmtY + 14.5 }), management(mgmtX, mgmtY, { face: 'rear' }), consolePort({ face: 'rear', x: conX, y: conY })];

const ex2300 = (count: 24 | 48, poe: Poe): Template => make(`EX2300-${count}${poe === 'none' ? 'T' : 'P'}`, EX2300, poe === 'none' ? 259 : 309.8, [
  ...front(count, poe), ...back(39.5, 9.7, 60, 17.4), mains(1, { x: 410, y: 10.8 })]);

/** Two slots for power supplies, printed 0 and 1. It comes with one, and the other slot has a cover on it until a second is bought. */
const ex3400 = (count: 24 | 48, poe: Poe): Template => make(`EX3400-${count}${poe === 'none' ? 'T' : 'P'}`, EX3400, 350, [
  ...front(count, poe), ...back(38.9, 14.7, 58, 22.7), slots('stack', 2, { kind: 'qsfp', speed: 40_000, start: 0, prefix: 'QSFP+ ', face: 'rear', x: 76.7, y: 27.1 }),
  mains(1, { labels: ['PSU 0'], x: 332.1, y: 15 }), mains(1, { id: 'in2', labels: ['PSU 1'], x: 415.5, y: 15 })]);

export const JUNIPER: Template[] = [
  compact('EX2300-C-12T', 'none'), compact('EX2300-C-12P', 'at'),
  ex2300(24, 'none'), ex2300(24, 'at'), ex2300(48, 'none'), ex2300(48, 'at'),
  ex3400(24, 'none'), ex3400(24, 'at'), ex3400(48, 'none'), ex3400(48, 'at'),
];

/** Order codes from the same guides: VC adds a licence, TAA says where it was put together, AFI blows its air the other way. The sockets are the same. */
export const JUNIPER_CODES: Codes = {
  'juniper-ex2300-c-12t': ['EX2300-C-12T-VC', 'EX2300-C-12T-TAA'],
  'juniper-ex2300-c-12p': ['EX2300-C-12P-VC', 'EX2300-C-12P-TAA'],
  'juniper-ex2300-24t': ['EX2300-24T-VC', 'EX2300-24T-TAA'],
  'juniper-ex2300-24p': ['EX2300-24P-VC', 'EX2300-24P-TAA'],
  'juniper-ex2300-48t': ['EX2300-48T-VC', 'EX2300-48T-TAA'],
  'juniper-ex2300-48p': ['EX2300-48P-VC', 'EX2300-48P-TAA'],
  'juniper-ex3400-48t': ['EX3400-48T-AFI'],
};
