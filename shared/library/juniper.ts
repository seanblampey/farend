// Juniper EX2300 and EX3400 switches. Ports, PoE and sizes are from Juniper's hardware guides, and positions were measured
// on the drawings in them. Juniper counts from 0, so the first jack is port 0 and it sits above port 1.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, slots, usb, type Codes } from './parts.ts';

const EX2300 = 'https://www.juniper.net/documentation/us/en/hardware/ex2300/ex2300.pdf';
const EX3400 = 'https://www.juniper.net/documentation/us/en/hardware/ex3400/ex3400.pdf';

const make = (model: string, source: string, depth: number, groups: PortGroup[], extra: Partial<Template> = {}): Template =>
  makeTemplate({ id: `juniper-${model.toLowerCase()}`, maker: 'Juniper', model, kind: 'switch', finish: 'graphite', depth, source, groups, ...extra });

const management = (x: number): PortGroup => jack('mgmt', 'Mgmt', { role: 'management', x });

/** The compact one, with everything but the power on the front. The management jack is really above the console. */
const compact = (model: string, poe: Poe): Template => make(model, EX2300, 238, [
  jacks('lan', 12, { rows: 2, start: 0, poe, x: 38.2 }), slots('up', 2, { start: 0, prefix: 'SFP+ ', block: 1, x: 148 }),
  usb(1, { x: 193.5 }), management(207.4), consolePort({ x: 221.5 }), mains(1, { x: 231.5 }),
], { form: 'desktop', width: 279, height: 43.6 });

/** The rack ones have the same front. With 48 jacks there is no room left to choose, so those are laid out by themselves. */
const front = (count: 24 | 48, poe: Poe): PortGroup[] => [
  jacks('lan', count, { rows: 2, block: 6, start: 0, poe, x: count === 24 ? 207.5 : null }),
  slots('up', 4, { start: 0, prefix: 'SFP+ ', x: count === 24 ? 384.7 : null }),
];

/** The USB socket is really under the management jack. */
const ex2300 = (count: 24 | 48, poe: Poe): Template => make(`EX2300-${count}${poe === 'none' ? 'T' : 'P'}`, EX2300, poe === 'none' ? 259 : 309.8, [
  ...front(count, poe), usb(1, { face: 'rear', x: 26 }), { ...management(39.7), face: 'rear' }, consolePort({ face: 'rear', x: 59.4 }), mains(1, { x: 410.3 })]);

/** Comes with one power supply. The second bay has a cover on it. */
const ex3400 = (count: 24 | 48, poe: Poe): Template => make(`EX3400-${count}${poe === 'none' ? 'T' : 'P'}`, EX3400, 350, [
  ...front(count, poe), usb(1, { face: 'rear', x: 25.5 }), { ...management(39.4), face: 'rear' }, consolePort({ face: 'rear', x: 58.4 }),
  slots('stack', 2, { kind: 'qsfp', speed: 40_000, start: 0, prefix: 'QSFP+ ', face: 'rear', x: 76.7 }), mains(1, { x: 332 })]);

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
