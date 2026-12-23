// Ubiquiti UniFi switches.
// Ports, speeds and PoE are from each model's page on techspecs.ui.com. Where x is set, it was measured on the drawing there.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, slots, type Codes } from './parts.ts';

const page = (slug: string) => `https://techspecs.ui.com/unifi/switching/${slug}`;

/** A one-unit switch. They all take mains power at the same spot on the back. */
const rack = (slug: string, model: string, depth: number, groups: PortGroup[], extra: Partial<Template> = {}): Template =>
  makeTemplate({ id: `ubnt-${slug}`, maker: 'Ubiquiti', model, kind: 'switch', finish: 'silver', depth, source: page(slug), groups: [...groups, mains(1, { x: 401 })], ...extra });

const small = (slug: string, model: string, [width, height, depth]: [number, number, number], groups: PortGroup[], extra: Partial<Template> = {}): Template =>
  makeTemplate({ id: `ubnt-${slug}`, maker: 'Ubiquiti', model, kind: 'switch', form: 'desktop', finish: 'white', width, height, depth, source: page(slug), groups, ...extra });

const flex25 = (slug: string, model: string, depth: number, poe: 'none' | 'bt') => small(slug, model, [212.9, 33.5, depth], [
  jacks('lan', 8, { x: 19.3, speed: 2500, poe }), jack('up', '9 PoE in', { x: 140, speed: 10_000, role: 'uplink' }), slots('sfp', 1, { x: 160.6, start: 10 })]);
const ultra = (slug: string, model: string) => small(slug, model, [203, 33, 76], [
  jacks('lan', 7, { x: 36.6, block: 1, poe: 'at' }), jack('up', '8 PoE in', { x: 171, face: 'rear', role: 'uplink' })]);

/** Mostly 2.5 Gb/s jacks, the last two faster. */
const hd24 = (slug: string, model: string, depth: number, poe: 'none' | 'bt') => rack(slug, model, depth, [
  jacks('lan', 22, { block: 8, speed: 2500, poe }), jacks('lan2', 2, { start: 23, speed: 10_000, poe }), slots('sfp', 4, { rows: 2, start: 25 })]);
/** A third of the jacks at 2.5 Gb/s and the rest at 10, in one row or two. */
const xg = (slug: string, model: string, rows: 1 | 2, poe: 'none' | 'bt') => rack(slug, model, 480, [
  jacks('lan', 8 * rows, { rows, speed: 2500, poe }), jacks('lan2', 16 * rows, { rows, start: 8 * rows + 1, block: 8, speed: 10_000, poe }),
  slots('sfp28', 2 * rows, { rows, start: 24 * rows + 1, speed: 25_000 })]);

/** 24 jacks in two rows, then two slots, 25 above 26. */
const slots25 = (speed: number, x = 426) => slots('sfp', 2, { rows: 2, start: 25, speed, x });
/** 48 jacks fill the face, so these are left to lay themselves out. 49 sits above 50. */
const slots49 = (speed: number) => slots('sfp', 4, { rows: 2, start: 49, speed });
/** Two slots side by side, on the models with a single row of jacks. */
const pair25 = slots('sfp', 2, { start: 25 });

export const UBIQUITI_SWITCHES: Template[] = [
  /* small ones */
  small('usw-flex-mini', 'USW-Flex-Mini', [107, 21, 70], [jack('up', '1 PoE in', { x: 13.7, role: 'uplink' }), jacks('lan', 4, { start: 2, x: 33.9 })]),
  small('usw-flex', 'USW-Flex', [122.5, 28, 107.1], [jack('up', '1 PoE in', { x: 21, role: 'uplink' }), jacks('lan', 4, { start: 2, x: 39.9, poe: 'at' })]),
  small('usw-flex-2-5g-5', 'USW-Flex-2.5G-5', [117.1, 21.2, 90], [
    jacks('lan', 4, { x: 17.4, speed: 2500 }), jack('up', '5 PoE in', { x: 79, speed: 2500, role: 'uplink' })]),
  flex25('usw-flex-2-5g-8', 'USW-Flex-2.5G-8', 76, 'none'),
  flex25('usw-flex-2-5g-8-poe', 'USW-Flex-2.5G-8-PoE', 99.4, 'bt'),
  small('usw-flex-xg', 'USW-Flex-XG', [185, 32, 135], [jack('up', '1 PoE in', { x: 48, role: 'uplink' }), jacks('lan', 4, { start: 2, x: 86.2, speed: 10_000 })]),
  small('usw-lite-8-poe', 'USW-Lite-8-PoE', [163.7, 31.7, 99.6], [jacks('lan', 4, { x: 20.5, poe: 'at' }), jacks('lan2', 4, { start: 5, x: 86.6 })]),
  small('usw-lite-16-poe', 'USW-Lite-16-PoE', [192, 44, 185], [
    jacks('lan', 8, { rows: 2, x: 34.8, poe: 'at' }), jacks('lan2', 8, { rows: 2, start: 9, x: 100.5 }), mains(1, { x: 130 })]),
  ultra('usw-ultra', 'USW-Ultra'),
  ultra('usw-ultra-60w', 'USW-Ultra-60W'),
  ultra('usw-ultra-210w', 'USW-Ultra-210W'),
  small('usw-pro-8-poe', 'USW-Pro-8-PoE', [248, 44, 200], [
    jacks('lan', 6, { x: 64.9, poe: 'at' }), jacks('lan2', 2, { start: 7, x: 156.4, poe: 'bt' }), slots('sfp', 2, { start: 9, x: 190.5 }), mains(1, { x: 182 })]),
  small('usw-enterprise-8-poe', 'USW-Enterprise-8-PoE', [248, 44, 200], [
    jacks('lan', 8, { x: 66.6, speed: 2500, poe: 'at' }), slots('sfp', 2, { start: 9, x: 190.5 }), mains(1, { x: 182 })]),
  small('usw-pro-max-16', 'USW-Pro-Max-16', [325.1, 43.7, 160], [
    jacks('lan', 12, { block: 8, x: 36.9 }), jacks('lan2', 4, { start: 13, x: 212, speed: 2500 }), slots('sfp', 2, { start: 17, x: 273.6 })], { finish: 'silver' }),
  small('usw-pro-max-16-poe', 'USW-Pro-Max-16-PoE', [325.1, 43.7, 160], [
    jacks('lan', 12, { block: 8, x: 36.9, poe: 'at' }), jacks('lan2', 4, { start: 13, x: 212, speed: 2500, poe: 'bt' }), slots('sfp', 2, { start: 17, x: 273.6 })], { finish: 'silver' }),

  small('usw-pro-xg-8-poe', 'USW-Pro-XG-8-PoE', [210.4, 43.7, 173.8], [
    jacks('lan', 8, { x: 23.3, speed: 10_000, poe: 'bt' }), slots('sfp', 2, { start: 9, x: 158.2 })]),
  small('usw-industrial', 'USW-Industrial', [252.5, 60, 238], [
    jacks('lan', 8, { block: 4, x: 68.4, poe: 'bt' }), jacks('lan2', 2, { rows: 2, start: 9, x: 206.9 }), mains(1, { x: 192 })], { finish: 'black' }),

  /* one unit, everyday */
  rack('usw-16-poe', 'USW-16-PoE', 200, [
    jacks('lan', 8, { rows: 2, x: 283, poe: 'at' }), jacks('lan2', 8, { rows: 2, start: 9, x: 346 }), slots('sfp', 2, { rows: 2, start: 17, speed: 1000, x: 426 })]),
  rack('usw-24', 'USW-24', 200, [jacks('lan', 24, { rows: 2, block: 6, x: 232 }), slots25(1000)]),
  rack('usw-24-poe', 'USW-24-PoE', 200, [
    jacks('lan', 16, { rows: 2, block: 6, x: 232, poe: 'at' }), jacks('lan2', 8, { rows: 2, start: 17, x: 349.4 }), slots25(1000)]),
  rack('usw-48', 'USW-48', 285, [jacks('lan', 48, { rows: 2, block: 6 }), slots49(1000)]),
  rack('usw-48-poe', 'USW-48-PoE', 285, [jacks('lan', 32, { rows: 2, block: 6, poe: 'at' }), jacks('lan2', 16, { rows: 2, start: 33 }), slots49(1000)]),

  /* one unit, Pro */
  rack('usw-pro-24', 'USW-Pro-24', 285, [jacks('lan', 24, { rows: 2, block: 6, x: 232 }), slots25(10_000)]),
  rack('usw-pro-24-poe', 'USW-Pro-24-PoE', 285, [
    jacks('lan', 16, { rows: 2, block: 6, x: 232, poe: 'at' }), jacks('lan2', 8, { rows: 2, start: 17, x: 349.4, poe: 'bt' }), slots25(10_000)]),
  rack('usw-pro-48', 'USW-Pro-48', 285, [jacks('lan', 48, { rows: 2, block: 6 }), slots49(10_000)]),
  rack('usw-pro-48-poe', 'USW-Pro-48-PoE', 400, [
    jacks('lan', 40, { rows: 2, block: 6, poe: 'at' }), jacks('lan2', 8, { rows: 2, start: 41, poe: 'bt' }), slots49(10_000)]),
  rack('usw-pro-max-24', 'USW-Pro-Max-24', 325, [jacks('lan', 16, { block: 8 }), jacks('lan2', 8, { start: 17, speed: 2500 }), pair25]),
  rack('usw-pro-max-24-poe', 'USW-Pro-Max-24-PoE', 325, [
    jacks('lan', 8, { poe: 'at' }), jacks('lan2', 8, { start: 9, poe: 'bt' }), jacks('lan3', 8, { start: 17, speed: 2500, poe: 'bt' }), pair25]),
  rack('usw-pro-max-48', 'USW-Pro-Max-48', 325, [
    jacks('lan', 32, { rows: 2, block: 8 }), jacks('lan2', 16, { rows: 2, start: 33, speed: 2500 }), slots49(10_000)]),
  rack('usw-pro-max-48-poe', 'USW-Pro-Max-48-PoE', 400, [
    jacks('lan', 24, { rows: 2, block: 8, poe: 'at' }), jacks('lan2', 8, { rows: 2, start: 25, poe: 'bt' }),
    jacks('lan3', 8, { rows: 2, start: 33, speed: 2500, poe: 'at' }), jacks('lan4', 8, { rows: 2, start: 41, speed: 2500, poe: 'bt' }), slots49(10_000)]),

  hd24('usw-pro-hd-24', 'USW-Pro-HD-24', 285, 'none'),
  hd24('usw-pro-hd-24-poe', 'USW-Pro-HD-24-PoE', 400, 'bt'),
  rack('usw-pro-xg-10-poe', 'USW-Pro-XG-10-PoE', 285, [jacks('lan', 10, { block: 4, x: 251.5, speed: 10_000, poe: 'bt' }), slots('sfp', 2, { start: 11, x: 411 })]),
  xg('usw-pro-xg-24', 'USW-Pro-XG-24', 1, 'none'),
  xg('usw-pro-xg-24-poe', 'USW-Pro-XG-24-PoE', 1, 'bt'),
  xg('usw-pro-xg-48', 'USW-Pro-XG-48', 2, 'none'),
  xg('usw-pro-xg-48-poe', 'USW-Pro-XG-48-PoE', 2, 'bt'),

  /* one unit, Enterprise and fibre */
  rack('usw-enterprise-24-poe', 'USW-Enterprise-24-PoE', 325, [
    jacks('lan', 12, { poe: 'at' }), jacks('lan2', 12, { start: 13, speed: 2500, poe: 'at' }), pair25]),
  rack('usw-enterprise-48-poe', 'USW-Enterprise-48-PoE', 400, [jacks('lan', 48, { rows: 2, block: 8, speed: 2500, poe: 'at' }), slots49(10_000)]),
  rack('usw-aggregation', 'USW-Aggregation', 120, [slots('sfp', 8, { rows: 2, block: 1, x: 367, role: 'lan' })]),
  rack('usw-pro-aggregation', 'USW-Pro-Aggregation', 325, [
    slots('sfp', 28, { rows: 2, x: 196, role: 'lan' }), slots('sfp28', 4, { rows: 2, start: 29, x: 411.5, speed: 25_000 })]),
  rack('usw-pro-xg-aggregation', 'USW-Pro-XG-Aggregation', 480, [slots('sfp28', 32, { rows: 2, block: 8, x: 204.9, role: 'lan', speed: 25_000 })]),

  /* the first generation, still in plenty of cupboards */
  small('us-8', 'US-8', [148, 30.7, 99.5], [
    jack('up', '1 PoE in', { x: 14.2, role: 'uplink' }), jacks('lan', 6, { start: 2, x: 34.3 }), jacks('lan2', 1, { start: 8, x: 124.8, poe: 'af' })], { finish: 'silver' }),
  small('us-8-60w', 'US-8-60W', [148, 31, 100], [jacks('lan', 4, { x: 16.8 }), jacks('lan2', 4, { start: 5, x: 80.2, poe: 'af' })], { finish: 'silver' }),
  small('us-8-150w', 'US-8-150W', [235, 43, 204], [
    jacks('lan', 8, { block: 4, x: 59.3, poe: 'at' }), slots('sfp', 2, { rows: 2, start: 9, speed: 1000, x: 197 }), mains(1, { x: 186 })], { finish: 'silver' }),
  rack('us-16-150w', 'US-16-150W', 221, [
    jacks('lan', 16, { rows: 2, block: 4, x: 305, poe: 'at' }), slots('sfp', 2, { rows: 2, prefix: 'SFP ', speed: 1000, x: 432.5 }), consolePort({ face: 'rear', x: 76 })],
    { source: 'https://dl.ui.com/guides/UniFi_Switch/US-16-150W_QSG.pdf' }),
  rack('us-24', 'US-24', 221, [
    jacks('lan', 24, { rows: 2, block: 6, x: 236 }), slots('sfp', 2, { rows: 2, prefix: 'SFP ', speed: 1000, x: 432.5 }), consolePort({ face: 'rear', x: 76 })]),
  rack('us-24-250w', 'US-24-250W', 285, [jacks('lan', 24, { rows: 2, block: 6, x: 236, poe: 'at' }), slots25(1000, 431.5), consolePort({ face: 'rear', x: 76 })]),
  rack('us-24-500w', 'US-24-500W', 285, [
    jacks('lan', 24, { rows: 2, block: 6, x: 236, poe: 'at' }), slots('sfp', 2, { rows: 2, prefix: 'SFP ', speed: 1000, x: 431.5 }), consolePort({ face: 'rear', x: 76 })]),
  rack('us-48', 'US-48', 286, [
    jacks('lan', 48, { rows: 2, block: 6 }), slots('sfp', 2, { rows: 2, prefix: 'SFP+ ' }), slots('sfp2', 2, { rows: 2, prefix: 'SFP ', speed: 1000 }), consolePort({ face: 'rear', x: 76 })]),
  rack('us-48-500w', 'US-48-500W', 375, [
    jacks('lan', 48, { rows: 2, block: 6, poe: 'at' }), slots('sfp', 2, { rows: 2, start: 49 }), slots('sfp2', 2, { rows: 2, start: 51, speed: 1000 }), consolePort({ face: 'rear', x: 76 })]),
  rack('us-48-750w', 'US-48-750W', 375, [
    jacks('lan', 48, { rows: 2, block: 6, poe: 'at' }), slots('sfp', 2, { rows: 2, prefix: 'SFP+ ' }), slots('sfp2', 2, { rows: 2, prefix: 'SFP ', speed: 1000 }), consolePort({ face: 'rear', x: 76 })]),
];

/**
 * Codes are from Ubiquiti's own public device list: https://static.ui.com/fingerprint/ui/public.json (read December 2026). The longer
 * names are the ones it sells these under. 'UniFi Switch 24' and 'UniFi Switch 48' have each been two different models, so they are
 * listed for both and match neither.
 */
export const UBIQUITI_SWITCH_CODES: Codes = {
  'ubnt-usw-flex-mini': ['USMINI', 'USMINI2', 'USW-Mini', 'UniFi Switch Flex Mini'],
  'ubnt-usw-flex': ['USF5P', 'UniFi Switch Flex'],
  'ubnt-usw-flex-2-5g-5': ['USWED35', 'USM25G5', 'UniFi Switch Flex 2.5G 5'],
  'ubnt-usw-flex-2-5g-8': ['USWED36', 'USM25G8', 'UniFi Switch Flex 2.5G 8'],
  'ubnt-usw-flex-2-5g-8-poe': ['USWED37', 'USM25G8P', 'UniFi Switch Flex 2.5G 8 PoE'],
  'ubnt-usw-flex-xg': ['USFXG', 'UniFi Switch Flex XG'],
  'ubnt-usw-lite-8-poe': ['USL8LP', 'USL8LPB', 'UniFi Switch Lite 8 PoE'],
  'ubnt-usw-lite-16-poe': ['USL16LP', 'USL16LPB', 'USWED06', 'USW-Lite-16-PoE-gen2', 'UniFi Switch Lite 16 PoE'],
  'ubnt-usw-ultra': ['USM8P', 'UniFi Switch Ultra'],
  'ubnt-usw-ultra-60w': ['USM8P60', 'UniFi Switch Ultra 60W'],
  'ubnt-usw-ultra-210w': ['USM8P210', 'UniFi Switch Ultra 210W'],
  'ubnt-usw-pro-8-poe': ['USLP8P', 'UniFi Switch Pro 8 PoE'],
  'ubnt-usw-enterprise-8-poe': ['US68P', 'UniFi Switch Enterprise 8 PoE'],
  'ubnt-usw-pro-max-16': ['USPM16', 'UniFi Switch Pro Max 16'],
  'ubnt-usw-pro-max-16-poe': ['USPM16P', 'UniFi Switch Pro Max 16 PoE'],
  'ubnt-usw-pro-xg-8-poe': ['USWED76', 'USPXG8P', 'UniFi Switch Pro XG 8 PoE'],
  'ubnt-usw-industrial': ['USC8P450', 'USWED05', 'USI8P', 'UniFi Switch Industrial'],
  'ubnt-usw-16-poe': ['USL16P', 'USL16PB', 'UniFi Switch 16 PoE'],
  'ubnt-usw-24': ['USL24', 'USL24B', 'UniFi Switch 24'],
  'ubnt-usw-24-poe': ['USL24P', 'USL24PB', 'USWED08', 'USW-24-PoE-gen2', 'UniFi Switch 24 PoE'],
  'ubnt-usw-48': ['USL48', 'USL48B', 'UniFi Switch 48'],
  'ubnt-usw-48-poe': ['USL48P', 'USL48PB', 'UniFi Switch 48 PoE'],
  'ubnt-usw-pro-24': ['US24PRO2', 'UniFi Switch Pro 24'],
  'ubnt-usw-pro-24-poe': ['US24PRO', 'USLP24P', 'UniFi Switch Pro 24 PoE'],
  'ubnt-usw-pro-48': ['US48PRO2', 'UniFi Switch Pro 48'],
  'ubnt-usw-pro-48-poe': ['US48PRO', 'USLP48P', 'UniFi Switch Pro 48 PoE'],
  'ubnt-usw-pro-max-24': ['USPM24', 'UniFi Switch Pro Max 24'],
  'ubnt-usw-pro-max-24-poe': ['USPM24P', 'UniFi Switch Pro Max 24 PoE'],
  'ubnt-usw-pro-max-48': ['USPM48', 'UniFi Switch Pro Max 48'],
  'ubnt-usw-pro-max-48-poe': ['USPM48P', 'UniFi Switch Pro Max 48 PoE'],
  'ubnt-usw-pro-hd-24': ['USWED73', 'USPH24', 'UniFi Switch Pro HD 24'],
  'ubnt-usw-pro-hd-24-poe': ['USWED72', 'USPH24P', 'UniFi Switch Pro HD 24 PoE'],
  'ubnt-usw-pro-xg-10-poe': ['USWED77', 'USPXG10P', 'UniFi Switch Pro XG 10 PoE'],
  'ubnt-usw-pro-xg-24': ['USWED45', 'USWPXG24', 'UniFi Switch Pro XG 24'],
  'ubnt-usw-pro-xg-24-poe': ['USWED44', 'USWPXG24P', 'UniFi Switch Pro XG 24 PoE'],
  'ubnt-usw-pro-xg-48': ['USWED43', 'USWPXG48', 'UniFi Switch Pro XG 48'],
  'ubnt-usw-pro-xg-48-poe': ['USWED42', 'USWPXG48P', 'UniFi Switch Pro XG 48 PoE'],
  'ubnt-usw-enterprise-24-poe': ['US624P', 'UniFi Switch Enterprise 24 PoE'],
  'ubnt-usw-enterprise-48-poe': ['US648P', 'UniFi Switch Enterprise 48 PoE'],
  'ubnt-usw-aggregation': ['USL8A', 'UniFi Switch Aggregation'],
  'ubnt-usw-pro-aggregation': ['USAGGPRO', 'USW-Aggregation-Pro', 'UniFi Switch Pro Aggregation'],
  'ubnt-usw-pro-xg-aggregation': ['USWF003', 'USWPXGAGG', 'UniFi Switch Pro XG Aggregation'],
  'ubnt-us-8': ['US8', 'USC8', 'UniFi Switch 8'],
  'ubnt-us-8-60w': ['US8P60', 'USC8P60', 'UniFi Switch 8 60W'],
  'ubnt-us-8-150w': ['US8P150', 'USC8P150', 'S28150', 'UniFi Switch 8 PoE 150W'],
  'ubnt-us-16-150w': ['US16P150', 'S216150', 'UniFi Switch 16 PoE 150W'],
  'ubnt-us-24': ['US24', 'US-24-G1', 'UniFi Switch 24'],
  'ubnt-us-24-250w': ['US24P250', 'S224250', 'UniFi Switch 24 PoE 250W'],
  'ubnt-us-24-500w': ['US24P500', 'S224500', 'UniFi Switch 24 PoE 500W'],
  'ubnt-us-48': ['US48', 'US-48-G1', 'UniFi Switch 48'],
  'ubnt-us-48-500w': ['US48P500', 'S248500', 'UniFi Switch 48 PoE 500W'],
  'ubnt-us-48-750w': ['US48P750', 'S248750', 'UniFi Switch 48 PoE 750W'],
};
