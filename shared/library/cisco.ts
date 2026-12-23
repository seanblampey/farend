// Cisco switches for small offices (Cisco Business 250 and 350, Catalyst 1200 and 1300) and the common Catalyst 9000s.
// Ports, uplinks, PoE and sizes are from the datasheet for each series. Where things sit was measured on the drawings
// in Cisco's quick start and hardware guides, and on the family photos in the datasheets for the 8 and 16 port ones.
import { makeTemplate } from '../make.ts';
import type { Poe, PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, slots, twoMains, usb, type Codes } from './parts.ts';

const SHEETS = 'https://www.cisco.com/c/en/us/products/collateral/switches';
const GUIDES = 'https://www.cisco.com/c/en/us/td/docs/switches/lan';
const base = { maker: 'Cisco', kind: 'switch' } as const;
const id = (name: string): string => `cisco-${name.toLowerCase()}`;

/* ------------------------------------------------------------------ small office ranges */

/** The console jack sits under the USB socket on all of these. They are drawn side by side, centred on the same spot. */
const service = (centre: number): PortGroup[] => [usb(1, { x: centre - 13.6 }), consolePort({ x: centre + 0.4 })];
type Looks = { blocks16: [number, number]; blocks24: [number, number]; slots24: Partial<PortGroup> };
const BUSINESS: Looks = { blocks16: [83.5, 169.5], blocks24: [174.8, 292.7], slots24: { x: 391.5 } };
const CATALYST: Looks = { blocks16: [52.6, 117], blocks24: [170.5, 277.3], slots24: { x: 375, block: 1 } };

/**
 * The name says it all: C1300-24P-4X has 24 jacks, P or FP for PoE (T for none) and four 10 Gb/s slots, where 4G would be four at 1 Gb/s.
 * An E in the middle means the power supply is a separate brick.
 */
function office(name: string, depth: number, looks: Looks, page: string): Template {
  const [, ports, letters, uplinks, speed] = /-(\d+)([TPF]+)(?:-E)?-(\d)([GX])$/.exec(name) as unknown as [string, string, string, string, string];
  const count = Number(ports);
  const poe: Poe = letters === 'T' ? 'none' : 'at';
  const plus = speed === 'X';
  // The 10 Gb/s slots are numbered from 1 again, so they need more than a number to tell them from the jacks.
  const up = (extra: Partial<PortGroup>): PortGroup => slots('up', Number(uplinks), { speed: plus ? 10_000 : 1000, ...(plus ? { prefix: 'SFP+ ' } : { start: count + 1 }), ...extra });
  const pair = (second: number, [a, b]: [number, number]): PortGroup[] => [
    jacks('lan', second, { rows: 2, poe, x: a }), jacks('lan2', second, { rows: 2, start: second + 1, poe, x: b })];
  const power = name.includes('-E-') ? [] : [mains()];
  const common = { ...base, id: id(name), model: name, finish: 'white', depth, source: `${SHEETS}/${page}` } as const;
  if (count === 48) return makeTemplate({ ...common, groups: [consolePort(), jacks('lan', 48, { rows: 2, block: 12, poe }), up({ rows: 2 }), ...power] });
  // The name goes where the console is on the real thing, so the console moves a little to the right.
  if (count === 24) return makeTemplate({ ...common, groups: [...service(111), ...pair(12, looks.blocks24), up(looks.slots24), ...power] });
  const face = count === 16
    ? [...service(looks === BUSINESS ? 41.7 : 36.1), ...pair(8, looks.blocks16), up({ x: 230.6 })]
    // Ports 9 and 10 are there twice, as a jack and as a slot. Only one of each pair works at a time.
    : [...service(40), jacks('lan', 8, { block: 4, poe, x: 62.4 }), jacks('lan2', 2, { start: 9, block: 1, x: 192.2 }), slots('up', 2, { prefix: 'SFP ', start: 9, speed: 1000, x: 230.9 })];
  return makeTemplate({ ...common, form: 'desktop', width: 268, height: 44, groups: [...face, ...power] });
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

type Back = { console: number; mgmt: number; power: [number, number] };
const back = (b: Back): PortGroup[] => [
  consolePort({ face: 'rear', x: b.console }), jack('mgmt', 'MGMT', { face: 'rear', role: 'management', x: b.mgmt }),
  ...twoMains(...b.power)];
const BACK_9200L = back({ console: 33, mgmt: 47.1, power: [249.4, 363.4] });
const BACK_9300L = back({ console: 31.5, mgmt: 45.6, power: [325, 415.8] });
const BACK_9300 = back({ console: 33.9, mgmt: 48.8, power: [325, 415.8] });

/** On 24 port models the jacks fill the right half and the left is blank. The small USB sockets above the jacks are left out. */
const catalyst = (name: string, model: string, ports: 24 | 48, poe: Poe, up: PortGroup, depth: number, rear: PortGroup[], page: string): Template =>
  makeTemplate({
    ...base, id: id(name), model, finish: 'silver', depth, source: `${GUIDES}/${page}`,
    groups: [jacks('lan', ports, { rows: 2, block: 6, poe, x: ports === 24 ? 207.6 : null }), { ...up, x: ports === 24 ? 394.1 : null }, ...rear],
  });
const fixed = (series: 'C9200L' | 'C9300L'): Template[] => ([24, 48] as const).flatMap((ports) => ['T', 'P'].flatMap((letter) => ['4G', '4X'].map((uplink) => {
  const name = `${series}-${ports}${letter}-${uplink}`;
  const up = slots('up', 4, uplink === '4X' ? { prefix: 'SFP+ ' } : { prefix: 'SFP ', speed: 1000 });
  return series === 'C9200L'
    ? catalyst(name, name, ports, letter === 'P' ? 'at' : 'none', up, 288, BACK_9200L, 'catalyst9200/hardware/install/b-c9200-hig/product_overview.html')
    : catalyst(name, name, ports, letter === 'P' ? 'at' : 'none', up, 409, BACK_9300L, 'catalyst9300/hardware/install/b_c9300_hig/Product-overview.html');
})));
/** These take a choice of uplink module. They are drawn with the 8 slot one, and the name says so. */
const modular: Template[] = ([24, 48] as const).flatMap((ports) => ['T', 'P'].map((letter) => catalyst(
  `C9300-${ports}${letter}`, `C9300-${ports}${letter} with 8 slot module`, ports, letter === 'P' ? 'at' : 'none',
  slots('up', 8, { rows: 2, prefix: 'SFP+ ' }), 409, BACK_9300, 'catalyst9300/hardware/install/b_c9300_hig/Product-overview.html')));
const NINES = [...fixed('C9200L'), ...fixed('C9300L')];

export const CISCO: Template[] = [...CBS250, ...CBS350, ...C1200, ...C1300, ...NINES, ...modular];

/** Order codes end in E or A for the software licence, which changes nothing on the outside. */
export const CISCO_CODES: Codes = {
  ...Object.fromEntries(NINES.map((t) => [t.id, [`${t.model}-E`, `${t.model}-A`]])),
  ...Object.fromEntries(modular.map((t) => { const code = t.model.split(' ')[0]; return [t.id, [code, `${code}-E`, `${code}-A`]]; })),
};
