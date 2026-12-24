// Cisco switches for small offices (Cisco Business 250 and 350, Catalyst 1200 and 1300) and the common Catalyst 9000s.
// Ports, uplinks, PoE and sizes are from the datasheet for each series. Where things sit was measured on Cisco's own pictures: the front
// in the 350's quick start guide, the front on the 1300's installation page, the family photos laid flat for the other sizes (good to
// about 1 mm), and the 1:10 drawings that come with the Visio stencils for the 9000s.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, plugPack, slots, twoMains, usb, usbConsole, type Codes } from './parts.ts';

const SHEETS = 'https://www.cisco.com/c/en/us/products/collateral/switches';
const GUIDES = 'https://www.cisco.com/c/en/us/td/docs/switches/lan';
const base = { maker: 'Cisco', kind: 'switch' } as const;
const id = (name: string): string => `cisco-${name.toLowerCase()}`;

/* ------------------------------------------------------------------ small office ranges */

/** At the left end: the USB console (mini USB, or USB-C on the 1200 and 1300), then the USB socket with the console jack right under it. Given the middle of each of the two. */
const service = (small: number, big: number): PortGroup[] => [
  usbConsole(small - 6.5, 31.2), usb(1, { x: big - 6.5, y: 15.9 }), consolePort({ x: big - 6.6, y: 24.2 })];
/** Where the blocks of jacks, the slots and the left end are on each size. The slots stand further apart on the Catalyst ones. */
type Looks = { lan16: [number, number]; up16: number; lan24: [number, number]; up24: number; left48: [number, number]; lan48: number; up48: number; apart: 0 | 1 };
const BUSINESS: Looks = { lan16: [79.4, 166.4], up16: 229.6, lan24: [174.8, 292.6], up24: 391.4, left48: [41.7, 57.8], lan48: 70.2, up48: 426, apart: 0 };
const CATALYST: Looks = { lan16: [57.6, 123.8], up16: 226.4, lan24: [188.8, 292.8], up24: 383, left48: [39.3, 54.6], lan48: 66.2, up48: 421.8, apart: 1 };

/**
 * The name says it all: C1300-24P-4X has 24 jacks, P or FP for PoE (T for none) and four 10 Gb/s slots, where 4G would be four at 1 Gb/s.
 * An E in the middle means the power supply is a separate brick. No picture of a back was found, so the power socket is just drawn at its left end.
 */
function office(name: string, depth: number, looks: Looks, page: string): Template {
  const [, ports, letters, uplinks, speed] = /-(\d+)([TPF]+)(?:-E)?-(\d)([GX])$/.exec(name) as unknown as [string, string, string, string, string];
  const count = Number(ports);
  const poe: Poe = letters === 'T' ? 'none' : 'at';
  const plus = speed === 'X';
  // The 10 Gb/s slots are numbered from 1 again, so they need more than a number to tell them from the jacks.
  const up = (x: number, extra: Partial<PortGroup> = {}): PortGroup => slots('up', Number(uplinks), {
    speed: plus ? 10_000 : 1000, ...(plus ? { prefix: 'SFP+ ' } : { start: count + 1 }), block: looks.apart, x, y: 26.4, ...extra });
  const pair = (second: number, [a, b]: [number, number]): PortGroup[] => [
    jacks('lan', second, { rows: 2, poe, x: a, y: 10.3 }), jacks('lan2', second, { rows: 2, start: second + 1, poe, x: b, y: 10.3 })];
  const power = name.includes('-E-') ? plugPack() : mains();
  const common = { ...base, id: id(name), model: name, finish: 'white', depth, source: `${SHEETS}/${page}` } as const;
  if (count === 48) {
    return makeTemplate({ ...common, groups: [
      ...service(...looks.left48), jacks('lan', 48, { rows: 2, block: 6, poe, x: looks.lan48, y: 10.3 }), up(looks.up48, { rows: 2, y: 12.5 }), power] });
  }
  if (count === 24) return makeTemplate({ ...common, groups: [...service(41.7, 57.8), ...pair(12, looks.lan24), up(looks.up24), power] });
  const face = count === 16
    ? [...pair(8, looks.lan16), up(looks.up16)]
    // Ports 9 and 10 are there twice, as a jack and as a slot. Only one of each pair works at a time.
    // The jacks are 15.8 mm apart, a little more than they can be drawn, so the ones at the ends of a block are up to 6 mm out.
    : [jacks('lan', 8, { block: 4, poe, x: 58.9, y: 23.6 }), jacks('lan2', 2, { start: 9, block: 1, x: 188.9, y: 23.6 }),
      slots('up', 2, { prefix: 'SFP ', start: 9, speed: 1000, x: 229.5, y: 26.4 })];
  return makeTemplate({ ...common, form: 'desktop', width: 268, height: 44, groups: [...service(22.9, 39), ...face, power] });
}

/** Depths are nearly the same across all four ranges, so one table does for all: code after the range name, then millimetres. */
const range = (prefix: string, looks: Looks, page: string, models: Record<string, number>): Template[] =>
  Object.entries(models).map(([code, depth]) => office(`${prefix}-${code}`, depth, looks, page));

const CBS250 = range('CBS250', BUSINESS, 'business-250-series-smart-switches/nb-06-bus250-smart-switch-ds-cte-en.html', {
  '8T-E-2G': 185, '8PP-E-2G': 185, '8P-E-2G': 185, '8FP-E-2G': 185, '16T-2G': 272, '16P-2G': 297,
  '24T-4G': 240, '24PP-4G': 299, '24P-4G': 299, '24FP-4G': 345, '48T-4G': 288, '48PP-4G': 350, '48P-4G': 350,
  '24T-4X': 240, '24P-4X': 299, '24FP-4X': 345, '48T-4X': 288, '48P-4X': 350,
});
const CBS350 = range('CBS350', BUSINESS, 'business-350-series-managed-switches/datasheet-c78-744156.html', {
  '8T-E-2G': 185, '8P-2G': 272, '8P-E-2G': 185, '8FP-2G': 272, '8FP-E-2G': 185, '16T-2G': 272, '16T-E-2G': 210, '16P-2G': 297, '16P-E-2G': 210, '16FP-2G': 308,
  '24T-4G': 240, '24P-4G': 299, '24FP-4G': 345, '48T-4G': 288, '48P-4G': 350, '48FP-4G': 350,
  '24T-4X': 240, '24P-4X': 299, '24FP-4X': 345, '48T-4X': 288, '48P-4X': 350, '48FP-4X': 350,
});
const C1200 = range('C1200', CATALYST, 'catalyst-1200-series-switches/nb-06-cat1200-ser-data-sheet-cte-en.html', {
  '8T-E-2G': 185, '8P-E-2G': 185, '8FP-2G': 185, '16T-2G': 272, '16P-2G': 297, '24T-4G': 240, '24P-4G': 299, '24FP-4G': 345, '48T-4G': 288, '48P-4G': 350,
  '24T-4X': 240, '24P-4X': 299, '24FP-4X': 345, '48T-4X': 288, '48P-4X': 350,
});
const C1300 = range('C1300', CATALYST, 'catalyst-1300-series-switches/nb-06-cat1300-ser-data-sheet-cte-en.html', {
  '8T-E-2G': 185, '8P-E-2G': 185, '8FP-2G': 297, '16T-2G': 272, '16P-2G': 297, '16FP-2G': 323.3,
  '24T-4G': 240, '24P-4G': 299, '24FP-4G': 350, '48T-4G': 288, '48P-4G': 350, '48FP-4G': 350,
  '24T-4X': 240, '24P-4X': 299, '24FP-4X': 350, '48T-4X': 288, '48P-4X': 350, '48FP-4X': 350,
});

/* ------------------------------------------------------------------ Catalyst 9000 */

/** What is the same on every model of a series. The jacks fill the right half of a 24 port one, and the left is blank. */
type Series = { depth: number; page: string; lan: { 24: number; 48: number; y: number }; above: PortGroup[]; back: PortGroup[] };
const memoryStick = (count: number, x: number): PortGroup => usb(count, { block: 1, x, y: 2.5 });
const management = (x: number, y: number): PortGroup => jack('mgmt', 'MGMT', { face: 'rear', role: 'management', x, y });
/** For a solid-state drive that stays plugged in at the back. On the 9300L the socket really stands on end. */
const drive = (x: number, y: number): PortGroup => usb(1, { id: 'ssd', labels: ['USB 3.0 SSD'], face: 'rear', x, y });

const C9200L: Series = {
  depth: 288, page: 'catalyst9200/hardware/install/b-c9200-hig/product_overview.html', lan: { 24: 206, 48: 27.3, y: 10.8 },
  above: [usbConsole(77.8, 1.6), memoryStick(2, 93.4)],
  back: [consolePort({ face: 'rear', x: 41.4, y: 10.2 }), management(41.4, 24.2), ...twoMains(250.6, 362.7, 10.3)],
};
const C9300L: Series = {
  depth: 409, page: 'catalyst9300/hardware/install/b_c9300_hig/Product-overview.html', lan: { 24: 206, 48: 27.3, y: 10.8 },
  above: [usbConsole(77.8, 1.6), memoryStick(1, 92.5)],
  back: [consolePort({ face: 'rear', x: 40.7, y: 10.5 }), management(40.7, 24.5), drive(253.7, 29.9), ...twoMains(320.3, 411.3, 10.3)],
};
const C9300: Series = {
  depth: 409, page: 'catalyst9300/hardware/install/b_c9300_hig/Product-overview.html', lan: { 24: 207.2, 48: 27.9, y: 9.8 },
  above: [usbConsole(82.2, 1.6), memoryStick(1, 97)],
  // Half a millimetre further apart than they are, up and down, so the names printed between them don't touch.
  back: [consolePort({ face: 'rear', x: 37.3, y: 24.2 }), management(50.9, 24.2), drive(43.9, 5.4), ...twoMains(320.5, 411.4, 10.3)],
};

const catalyst = (s: Series, name: string, model: string, ports: 24 | 48, letter: string, up: PortGroup): Template => makeTemplate({
  ...base, id: id(name), model, finish: 'silver', depth: s.depth, source: `${GUIDES}/${s.page}`,
  groups: [jacks('lan', ports, { rows: 2, block: 6, poe: letter === 'P' ? 'at' : 'none', x: s.lan[ports], y: s.lan.y }), up, ...s.above, ...s.back] });
/** Their slots are printed G 1 to G 4, or 10G 1 to 10G 4. */
const fixed = (series: 'C9200L' | 'C9300L'): Template[] => ([24, 48] as const).flatMap((ports) => ['T', 'P'].flatMap((letter) => ['4G', '4X'].map((uplink) => {
  const name = `${series}-${ports}${letter}-${uplink}`;
  return catalyst(series === 'C9200L' ? C9200L : C9300L, name, name, ports, letter, slots('up', 4, { x: 391.1, y: 26.7, ...(uplink === '4X' ? { prefix: '10G ' } : { prefix: 'G ', speed: 1000 }) }));
})));
/** These take a choice of uplink module. They are drawn with the 8 slot one, and the name says so. */
const modular: Template[] = ([24, 48] as const).flatMap((ports) => ['T', 'P'].map((letter) => catalyst(
  C9300, `C9300-${ports}${letter}`, `C9300-${ports}${letter} with 8 slot module`, ports, letter, slots('up', 8, { rows: 2, prefix: 'SFP+ ', x: 387.8, y: 12.8 }))));
const NINES = [...fixed('C9200L'), ...fixed('C9300L')];

export const CISCO: Template[] = [...CBS250, ...CBS350, ...C1200, ...C1300, ...NINES, ...modular];

/** Order codes end in E or A for the software licence, which changes nothing on the outside. */
export const CISCO_CODES: Codes = {
  ...Object.fromEntries(NINES.map((t) => [t.id, [`${t.model}-E`, `${t.model}-A`]])),
  ...Object.fromEntries(modular.map((t) => { const code = t.model.split(' ')[0]; return [t.id, [code, `${code}-E`, `${code}-A`]]; })),
};
