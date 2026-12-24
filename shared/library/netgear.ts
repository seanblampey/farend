// Netgear switches: the small blue and black desktop ones, the GS700 smart range, and the M4250 range for audio and video.
// Ports and sizes are from Netgear's data sheets and hardware guides. Places were measured on the drawings in the guides, and for the small ones on
// Netgear's own photos of the front and the back, which each product page links to.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, onBack, plugPack, slots, usb, usbConsole, type Codes } from './parts.ts';

const SMALL = 'https://www.downloads.netgear.com/files/GDC/GS116v3/GS105v5_GS108v4_GS116v3_DS.pdf';
const ESSENTIALS = 'https://www.downloads.netgear.com/files/GDC/GS316v3/Gigabit_Unmanaged_Essentials_Switch_DS.pdf';
const SMART = 'https://www.downloads.netgear.com/files/GDC/GS716TV3/GS716Tv3_GS724Tv4_GS748Tv5_HIG_EN.pdf';
const M4250 = 'https://www.downloads.netgear.com/files/GDC/M4250/M4250_HIG_EN.pdf';

const make = (model: string, source: string, extra: Partial<Template>): Template => makeTemplate({
  id: `netgear-${model.toLowerCase().replaceAll('++', '-plus-plus').replaceAll('+', '-plus')}`, maker: 'Netgear', model, kind: 'switch', source, ...extra });

/** A small one with all its jacks in a row and its plug pack at the back. The jacks are 1 or 2 mm too high, so that their numbers go below them as on the case. */
const desktop = (model: string, source: string, finish: Template['finish'], size: [number, number, number], row: PortGroup, power: PortGroup): Template =>
  make(model, source, { form: 'desktop', finish, width: size[0], depth: size[1], height: size[2], groups: [{ ...row, y: 7.3 }, power] });

const GIG = { speed: 1000 };
const smart = (model: string, depth: number, groups: PortGroup[]): Template => make(model, SMART, { finish: 'blue', depth, groups });

/* ------------------------------------------------------------------ M4250: everything is on the back but two USB sockets */

const outOfBand = (extra: Partial<PortGroup>): PortGroup => jack('mgmt', 'OOB', { role: 'management', ...extra });
/** The other console socket, for a plain USB-C lead. */
const usbC = (x: number, y: number): PortGroup => usbConsole(x, y, 'USB C');
/** 'LED EXT' looks like any USB-C socket, but the guide says that it isn't used yet. */
const av = (name: string, depth: number, [x, y]: [number, number], back: PortGroup[], extra: Partial<Template> = {}): Template => make(`M4250-${name}`, M4250, {
  depth, groups: [usb(1, { x, y }), usb(1, { id: 'led', labels: ['LED EXT'], x: x + 26.6, y: y + 2.3 }), ...onBack(...back)], ...extra });
const FRONT: [number, number] = [51.3, 28.2];
const left = (y: number, usbX = 82.3): PortGroup[] => [outOfBand({ x: 46, y }), consolePort({ x: 66.3, y }), usbC(usbX, y + 8)];

const INLET = mains(1, { x: 410.1, y: 11.1 });

const av8 = (name: string, depth: number, poe: Poe, speed: number): Template => av(name, depth, FRONT, [
  ...left(21.5), jacks('lan', 8, { block: 4, poe, x: 102.5, y: 21.5 }), jacks('lan2', 2, { start: 9, block: 1, x: 229.3, y: 21.5 }),
  slots('up', 2, { start: 11, block: 1, speed, x: 267.4, y: 24.8 }), INLET]);
const av24 = (name: string, depth: number, poe: Poe, speed: number, power: PortGroup): Template => av(name, depth, FRONT, [
  ...left(21.5), jacks('lan', 24, { rows: 2, block: 6, poe, x: 99.1 }), jacks('lan2', 2, { rows: 2, start: 25, x: 279.6 }),
  slots('up', 4, { rows: 2, start: 27, block: 1, speed, x: 298.2 }), power]);
/** These have the console above the OOB jack, and the USB-C one beside them. */
const av40 = (name: string, speed: number): Template => av(name, 400, FRONT, [
  consolePort({ x: 40.4, y: 8.4 }), outOfBand({ x: 40.4, y: 22 }), usbC(22.7, 28.2), jacks('lan', 40, { rows: 2, block: 4, poe: 'at', x: 59.3 }),
  slots('up', 8, { rows: 2, start: 41, speed, x: 362 }), mains(1, { x: 428.1, y: 4.3 })]);

/** The desktop ones have their ports on the front, with USB, OOB and power on the back. */
const avDesktop = (name: string, groups: PortGroup[]): Template => make(`M4250-${name}`, M4250, {
  form: 'desktop', width: 210, height: 40, depth: 140,
  groups: [usbConsole(18.9, 26.3, 'Console'), jacks('lan', 8, { block: 4, poe: 'at', x: 39.2, y: 17.9 }), ...groups,
    ...onBack(usb(1, { labels: ['USB storage'], x: 54.2, y: 21.3 }), outOfBand({ x: 89.4, y: 18.3 }), plugPack({ x: 133.7, y: 20 }))] });

export const NETGEAR: Template[] = [
  desktop('GS105', SMALL, 'blue', [94, 100, 27], jacks('lan', 5, { block: 4, x: 14.2 }), plugPack({ x: 64.3, y: 9.9 })),
  desktop('GS108', SMALL, 'blue', [158, 102, 27], jacks('lan', 8, { block: 4, x: 20.4 }), plugPack({ x: 128.5, y: 9.9 })),
  // Grey all round, with a blue panel around the jacks.
  desktop('GS116', SMALL, 'silver', [286, 102, 27], jacks('lan', 16, { block: 4, x: 33 }), plugPack({ x: 248.4, y: 9.3 })),
  desktop('GS305', ESSENTIALS, 'black', [101, 94, 29], jacks('lan', 5, { block: 1, x: 9.3 }), plugPack({ x: 69.5, y: 11.2 })),
  desktop('GS308', ESSENTIALS, 'black', [158, 101, 29], jacks('lan', 8, { block: 4, x: 24.6 }), plugPack({ x: 128.4, y: 11.3 })),

  smart('GS716T', 204, [jacks('lan', 8, { rows: 2, x: 192.7 }), jacks('lan2', 8, { rows: 2, start: 9, x: 289.7 }),
    slots('up', 2, { ...GIG, start: 17, block: 1, x: 368, y: 25.2 }), mains(1, { x: 388.7, y: 10.8 })]),
  // The two blocks of jacks are really 8 mm further apart.
  smart('GS724T', 204, [jacks('lan', 24, { rows: 2, block: 6, x: 169.2 }), slots('up', 2, { ...GIG, start: 25, block: 1, x: 369.3, y: 23 }), mains(1, { x: 388.7, y: 10.8 })]),
  // 47F and 48F are the same ports as jacks 47T and 48T: only one of each pair works at a time.
  smart('GS748T', 257, [jacks('lan', 48, { rows: 2, block: 4, labels: [...Array<string>(46).fill(''), '47T', '48T'], x: 52.5, y: 11.2 }),
    slots('up', 4, { ...GIG, rows: 2, labels: ['47F', '48F', '49F', '50F'], x: 421.4, y: 14.9 }), mains(1, { x: 379, y: 11.3 })]),

  avDesktop('9G1F-PoE+', [jack('lan2', '9', { x: 166, y: 17.9 }), slots('up', 1, { ...GIG, start: 10, x: 185.4, y: 20.7 })]),
  avDesktop('8G2XF-PoE+', [slots('up', 2, { start: 9, block: 1, x: 165.7, y: 20 })]),
  av8('10G2F-PoE+', 200, 'at', 1000),
  av8('10G2XF-PoE+', 200, 'at', 10_000),
  av8('10G2XF-PoE++', 257, 'bt', 10_000),
  av('12M2XF', 100, [160.4, 19.5], [...left(14.3), jacks('lan', 12, { block: 4, speed: 2500, x: 104.4, y: 14.3 }), slots('up', 2, { start: 13, block: 1, x: 295.1, y: 17.4 }), INLET]),
  av('16XF', 200, [160.5, 27.4], [...left(22.9, 80.2), slots('lan', 16, { block: 4, role: 'lan', x: 94, y: 26.1 }), INLET]),
  av24('26G4F-PoE+', 257, 'at', 1000, INLET),
  av24('26G4XF-PoE+', 400, 'at', 10_000, INLET),
  av24('26G4F-PoE++', 400, 'bt', 1000, mains(2, { block: 1, x: 372.5 })),
  av40('40G8F-PoE+', 1000),
  av40('40G8XF-PoE+', 10_000),
  av('40G8XF-PoE++', 350, [51.3, 46.5], [
    consolePort({ x: 49, y: 12.8 }), outOfBand({ x: 49, y: 27 }), usbC(31, 33.3), jacks('lan', 40, { rows: 2, block: 4, poe: 'bt', x: 68, y: 12.9 }),
    slots('up', 8, { rows: 2, start: 41, x: 370.7, y: 15.5 }), mains(1, { labels: ['Power 1'], x: 316.2, y: 54.8 }),
    mains(1, { id: 'in2', labels: ['Power 2'], x: 357.3, y: 54.8 }), mains(1, { id: 'in3', labels: ['Power 3'], x: 398.4, y: 54.8 })], { units: 2 }),
];

/** Order codes from the M4250 hardware guide and data sheet. */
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
  'netgear-m4250-40g8xf-poe-plus-plus': ['GSM4248UX'],
};
