// Netgear switches: the small blue and black desktop ones, the GS700 smart range, and the M4250 range for audio and video.
// Ports and sizes are from Netgear's datasheets and hardware guides, and positions were measured on the pictures in them.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, onBack, slots, usb, type Codes } from './parts.ts';

const SMALL = 'https://www.downloads.netgear.com/files/GDC/GS116v3/GS105v5_GS108v4_GS116v3_DS.pdf';
const ESSENTIALS = 'https://www.downloads.netgear.com/files/GDC/GS316v3/Gigabit_Unmanaged_Essentials_Switch_DS.pdf';
const SMART = 'https://www.downloads.netgear.com/files/GDC/GS716TV3/GS716Tv3_GS724Tv4_GS748Tv5_HIG_EN.pdf';
const M4250 = 'https://www.downloads.netgear.com/files/GDC/M4250/M4250_HIG_EN.pdf';

const make = (model: string, source: string, extra: Partial<Template>): Template => makeTemplate({
  id: `netgear-${model.toLowerCase().replaceAll('++', '-plus-plus').replaceAll('+', '-plus')}`, maker: 'Netgear', model, kind: 'switch', source, ...extra });

/** All the jacks in one row, in blocks of four. Power comes from a plug pack, so there is no mains socket to draw. */
const desktop = (model: string, source: string, finish: Template['finish'], size: [number, number, number], count: number, x: number): Template =>
  make(model, source, { form: 'desktop', finish, width: size[0], depth: size[1], height: size[2], groups: [jacks('lan', count, { block: 4, x })] });

const GIG = { speed: 1000 };
const smart = (model: string, depth: number, groups: PortGroup[]): Template => make(model, SMART, { finish: 'blue', depth, groups });

/* ------------------------------------------------------------------ M4250: everything but a USB socket is on the back */

const outOfBand = (extra: Partial<PortGroup>): PortGroup => jack('mgmt', 'OOB', { role: 'management', ...extra });
const av = (name: string, depth: number, groups: PortGroup[]): Template => make(`M4250-${name}`, M4250, { depth, groups: [usb(1), ...onBack(...groups)] });
const left: PortGroup[] = [outOfBand({ x: 46.4 }), consolePort({ x: 66.7 })];

const av8 = (name: string, depth: number, poe: Poe, speed: number): Template => av(name, depth, [
  ...left, jacks('lan', 8, { block: 4, poe, x: 102.9 }), jacks('lan2', 2, { start: 9, block: 1, x: 229.5 }),
  slots('up', 2, { start: 11, block: 1, speed, x: 267.5 }), mains(1, { x: 410.3 })]);
const av24 = (name: string, depth: number, poe: Poe, speed: number, power: PortGroup): Template => av(name, depth, [
  ...left, jacks('lan', 24, { rows: 2, block: 6, poe, x: 99.7 }), jacks('lan2', 2, { rows: 2, start: 25, x: 279.4 }),
  slots('up', 4, { rows: 2, start: 27, block: 1, speed, x: 298.3 }), power]);
/** The console is really above the OOB jack. */
const av40 = (name: string, speed: number): Template => av(name, 400, [
  consolePort({ x: 28.6 }), outOfBand({ x: 42.7 }), jacks('lan', 40, { rows: 2, block: 4, poe: 'at', x: 59.3 }),
  slots('up', 8, { rows: 2, start: 41, speed, x: 361.9 }), mains(1, { x: 427.5 })]);

/** The desktop ones have their ports on the front, and only USB and OOB on the back. */
const avDesktop = (name: string, groups: PortGroup[]): Template => make(`M4250-${name}`, M4250, {
  form: 'desktop', width: 210, height: 40, depth: 140,
  groups: [jacks('lan', 8, { block: 4, poe: 'at', x: 39.2 }), ...groups, usb(1, { face: 'rear', x: 54.3 }), outOfBand({ face: 'rear', x: 89.4 })] });

export const NETGEAR: Template[] = [
  desktop('GS105', SMALL, 'blue', [94, 100, 27], 5, 13.2),
  desktop('GS108', SMALL, 'blue', [158, 102, 27], 8, 20.7),
  desktop('GS116', SMALL, 'blue', [286, 102, 27], 16, 33),
  desktop('GS305', ESSENTIALS, 'black', [101, 94, 29], 5, 16.9),
  desktop('GS308', ESSENTIALS, 'black', [158, 101, 29], 8, 25.6),

  smart('GS716T', 204, [jacks('lan', 8, { rows: 2, x: 192.7 }), jacks('lan2', 8, { rows: 2, start: 9, x: 289.7 }),
    slots('up', 2, { ...GIG, start: 17, block: 1, x: 367.7 }), mains(1, { x: 389 })]),
  smart('GS724T', 204, [jacks('lan', 24, { rows: 2, block: 6, x: 169.2 }), slots('up', 2, { ...GIG, start: 25, block: 1, x: 369.1 }), mains(1, { x: 389 })]),
  // 47F and 48F are the same ports as jacks 47 and 48: only one of each pair works at a time.
  smart('GS748T', 257, [jacks('lan', 48, { rows: 2, block: 4 }), slots('up', 4, { ...GIG, rows: 2, labels: ['47F', '48F', '49F', '50F'] }), mains(1, { x: 379 })]),

  avDesktop('9G1F-PoE+', [jack('lan2', '9', { x: 166.1 }), slots('up', 1, { ...GIG, start: 10, x: 185.5 })]),
  avDesktop('8G2XF-PoE+', [slots('up', 2, { start: 9, block: 1, x: 166 })]),
  av8('10G2F-PoE+', 200, 'at', 1000),
  av8('10G2XF-PoE+', 200, 'at', 10_000),
  av8('10G2XF-PoE++', 257, 'bt', 10_000),
  av('12M2XF', 100, [...left, jacks('lan', 12, { block: 4, speed: 2500, x: 104.7 }), slots('up', 2, { start: 13, block: 1, x: 295 }), mains(1, { x: 412 })]),
  av('16XF', 200, [...left, slots('lan', 16, { block: 4, role: 'lan', x: 94.2 }), mains(1, { x: 412 })]),
  av24('26G4F-PoE+', 257, 'at', 1000, mains(1, { x: 410.3 })),
  av24('26G4XF-PoE+', 400, 'at', 10_000, mains(1, { x: 410.3 })),
  av24('26G4F-PoE++', 400, 'bt', 1000, mains(2, { block: 1, x: 371.7 })),
  av40('40G8F-PoE+', 1000),
  av40('40G8XF-PoE+', 10_000),
];

/** Order codes from the M4250 hardware guide and datasheet. */
export const NETGEAR_CODES: Codes = {
  'netgear-m4250-9g1f-poe-plus': ['GSM4210PD'],
  'netgear-m4250-8g2xf-poe-plus': ['GSM4210PX'],
  'netgear-m4250-10g2f-poe-plus': ['GSM4212P'],
  'netgear-m4250-10g2xf-poe-plus': ['GSM4212PX'],
  'netgear-m4250-10g2xf-poe-plus-plus': ['GSM4212UX'],
  'netgear-m4250-12m2xf': ['MSM4214X'],
  'netgear-m4250-16xf': ['XSM4216F'],
  'netgear-m4250-26g4f-poe-plus': ['GSM4230P'],
  'netgear-m4250-26g4xf-poe-plus': ['GSM4230PX'],
  'netgear-m4250-26g4f-poe-plus-plus': ['GSM4230UP'],
  'netgear-m4250-40g8f-poe-plus': ['GSM4248P'],
  'netgear-m4250-40g8xf-poe-plus': ['GSM4248PX'],
};
