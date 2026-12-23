// Battery backups and power strips that bolt into a rack, from APC and CyberPower, in the versions for 220 to 240 volts.
// APC layouts and sizes are from the rear view in each range's manual, CyberPower's from the photos and figures on each product page.
// Left out: jacks that only pass a network cable through surge protection, sockets for extra batteries or an emergency switch,
// and the empty bay for a network card.
import { RACK_UNIT, makeGroup, makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, rearUsb, usb, type Codes } from './parts.ts';

const outlets = (count: number, extra: Partial<PortGroup> = {}): PortGroup => makeGroup({ id: 'out', kind: 'outlet', count, order: 'across', ...extra });
/** The larger sockets for a 16 amp lead. Numbered after the ordinary ones, because makers rarely print a number. */
const large = (count: number, start: number, extra: Partial<PortGroup> = {}): PortGroup => outlets(count, { id: 'big', start, ...extra });
const behind = (x: number, extra: Partial<PortGroup> = {}): Partial<PortGroup> => ({ face: 'rear', x, ...extra });
const twoRows = (x: number, extra: Partial<PortGroup> = {}): Partial<PortGroup> => behind(x, { rows: 2, ...extra });
/** Shaped like a network jack, but a network cable does nothing in it. */
const serial = (extra: Partial<PortGroup> = {}): PortGroup => consolePort({ id: 'serial', labels: ['Serial'], ...extra });
const network = (label: string, speed: number | null, extra: Partial<PortGroup> = {}): PortGroup => jack('net', label, { role: 'management', speed, ...extra });

/* ---------------------------------------------------------------- APC battery backups */

const smartUps = (manual: string, code: string, depth: number, groups: PortGroup[], units = 2): Template => makeTemplate({
  id: `apc-${code.toLowerCase()}`, maker: 'APC', model: `Smart-UPS ${code}`, kind: 'ups', units, height: units * RACK_UNIT - 0.8, depth,
  source: `https://download.se.com/files?p_Doc_Ref=${manual}`, groups });

/** Reports to APC's own website. The small jacks are really just below the power inlet, not beside it. */
const smartConnect = (x: number): PortGroup => network('SmartConnect', 100, behind(x));
const CONNECTED = [rearUsb(1, 125.7), serial(behind(142.5)), smartConnect(159.5), mains(1, { x: 176.1 }), outlets(4, behind(230.1))];
/** The large outlet is really above the inlet. */
const CONNECTED_LARGE = [rearUsb(1, 39.7), serial(behind(58.4)), smartConnect(77.8), mains(1, { x: 254.6 }), large(1, 9, behind(291.6)), outlets(8, twoRows(328.6))];
/** The same boxes before they had a network jack of their own. */
const PLAIN = [serial(behind(142.5)), rearUsb(1, 159.5), mains(1, { x: 177.5 })];

/** On the -NC versions a network card comes fitted. */
const networkCard = (x: number): PortGroup => network('Network', 1000, behind(x));
/** USB is really above the serial jack. */
const ONLINE = [rearUsb(1, 37.8), serial(behind(54.8))];
const ONLINE_POWER = [mains(1, { x: 193.3 }), outlets(6, twoRows(347.5))];
const ONLINE_LARGE_POWER = [mains(1, { x: 189.3 }), large(2, 9, twoRows(287.8)), outlets(8, twoRows(320.2))];

const SMT_C = 'SPD_SU-UM-JPS29634_EN', SMC_C = 'SPD_AHUG-9ZSBHT_EN', SMT = 'SPD_UM_SU-990-6412_EN', SMC = 'SPD_UM_SU-990-6414_EN';
const SRT_SMALL = 'SPD_JGNY-ASG8LT_EN', SRT_LARGE = 'SPD_JGNY-9LPDQJ_EN';

const APC_UPS: Template[] = [
  smartUps(SMT_C, 'SMT750RMI2UC', 409, CONNECTED),
  smartUps(SMT_C, 'SMT1000RMI2UC', 477, CONNECTED),
  smartUps(SMT_C, 'SMT1500RMI2UC', 477, CONNECTED),
  smartUps(SMT_C, 'SMT2200RMI2UC', 683, CONNECTED_LARGE),
  smartUps(SMT_C, 'SMT3000RMI2UC', 683, CONNECTED_LARGE),
  smartUps(SMC_C, 'SMC1000I-2UC', 409, CONNECTED),
  smartUps(SMC_C, 'SMC1500I-2UC', 477, CONNECTED),
  // The manual for these older ones gives no sizes, so depths are from APC's data sheet for each.
  smartUps(SMT, 'SMT750RMI2U', 406, [...PLAIN, outlets(4, behind(248))]),
  smartUps(SMT, 'SMT1000RMI2U', 475, [...PLAIN, outlets(4, behind(248))]),
  smartUps(SMT, 'SMT1500RMI2U', 457, [...PLAIN, outlets(4, behind(248))]),
  smartUps(SMT, 'SMT3000RMI2U', 683, [serial(behind(38.3)), rearUsb(1, 56.8), mains(1, { x: 273.8 }), large(1, 9, behind(307.8)), outlets(8, twoRows(341.8))]),
  smartUps(SMC, 'SMC1000I-2U', 406, [...PLAIN, outlets(4, behind(235))]),
  smartUps(SMC, 'SMC1500I-2U', 457, [...PLAIN, outlets(4, behind(235))]),
  smartUps(SMC, 'SMC2000I-2U', 470, [...PLAIN, outlets(6, twoRows(246.7))]),
  smartUps(SMC, 'SMC3000RMI2U', 670, [serial(behind(68.3)), rearUsb(1, 89.3), mains(1, { x: 253.4 }), large(1, 9, behind(287.4)), outlets(8, twoRows(324.4))]),
  smartUps('SPD_EALN-889NTZ_EN', 'SMT1500RMI1U', 665, [mains(1, { x: 55.2 }), outlets(4, behind(91.3)), serial(behind(270.1)), rearUsb(1, 287.5)], 1),
  ...['SRT1000RMXLI', 'SRT1500RMXLI'].flatMap((code) => [
    smartUps(SRT_SMALL, code, 505, [...ONLINE, ...ONLINE_POWER]), smartUps(SRT_SMALL, `${code}-NC`, 505, [...ONLINE, networkCard(139.6), ...ONLINE_POWER])]),
  ...([['SRT2200RMXLI', 560], ['SRT3000RMXLI', 611]] as const).flatMap(([code, depth]) => [
    smartUps(SRT_LARGE, code, depth, [...ONLINE, ...ONLINE_LARGE_POWER]), smartUps(SRT_LARGE, `${code}-NC`, depth, [...ONLINE, networkCard(132.9), ...ONLINE_LARGE_POWER])]),
];

/* ---------------------------------------------------------------- CyberPower battery backups */

const cyber = (code: string, units: number, depth: number, groups: PortGroup[], kind: 'ups' | 'pdu' = 'ups'): Template => makeTemplate({
  id: `cyberpower-${code.toLowerCase()}`, maker: 'CyberPower', model: code, kind, units, height: units * RACK_UNIT - 0.8, depth,
  source: `https://www.cyberpower.com/au/en/product/sku/${code.toLowerCase()}`, groups });

const TEN = [outlets(10, twoRows(39.2, { block: 3 }))];
/** Outlets 4 and 8 are the large ones. */
const EIGHT = [outlets(6, twoRows(35.3, { labels: ['1', '2', '3', '5', '6', '7'] })), outlets(2, twoRows(139.7, { id: 'big', labels: ['4', '8'] }))];
const NO_CLOUD = [rearUsb(1, 362), mains(1, { x: 421 })];
/** Codes ending in C have a jack for CyberPower's own website. USB is really below it. */
const CLOUD = [network('Cloud', 100, behind(360)), rearUsb(1, 377), mains(1, { x: 421 })];
const COUNTS_FROM_BELOW = { labels: ['5', '6', '7', '8', '1', '2', '3', '4'] };
/** The last two filter surges but have no battery behind them. */
const OFFICE = [outlets(4, behind(36.1)), outlets(2, behind(177, { id: 'surge', prefix: 'Surge ' })), rearUsb(1, 353.6), mains(1, { x: 424.8 })];
/** The large outlet is really below the inlet. */
const ONLINE_NINE = [rearUsb(1, 31.5), mains(1, { x: 256 }), large(1, 9, behind(286)), outlets(8, twoRows(342.6, COUNTS_FROM_BELOW))];

const CYBERPOWER_UPS: Template[] = [
  cyber('OR600ERM1U-AU', 1, 235, OFFICE),
  cyber('OR1000ERM1U-AU', 1, 389, OFFICE),
  cyber('OR1500ERM1U-AU', 1, 389, OFFICE),
  cyber('PR1000ELCDRT1U', 1, 490, [outlets(4, behind(41)), outlets(2, behind(166.2, { id: 'out2', start: 5 })), rearUsb(1, 310.3), mains(1, { x: 423.3 })]),
  cyber('PR1000ERT2UC', 2, 412, [...TEN, ...CLOUD]),
  cyber('PR1500ERT2U', 2, 412, [...TEN, ...NO_CLOUD]),
  cyber('PR1500ERT2UC', 2, 412, [...TEN, ...CLOUD]),
  cyber('PR2200ERT2U', 2, 412, [...EIGHT, ...NO_CLOUD]),
  // XL ones take extra batteries.
  ...([['PR1000ERTXL2U', 412, TEN], ['PR1500ERTXL2U', 500, TEN], ['PR2000ERTXL2U', 500, TEN], ['PR3000ERTXL2U', 500, EIGHT]] as const).flatMap(([code, depth, out]) => [
    cyber(code, 2, depth, [...out, ...NO_CLOUD]), cyber(`${code}C`, 2, depth, [...out, ...CLOUD])]),
  cyber('OLS1000ERT2UA', 2, 430, [mains(1, { x: 28.9 }), outlets(8, twoRows(57.9)), rearUsb(1, 434.9)]),
  cyber('OLS2000ERT2UA', 2, 430, [mains(1, { x: 28.9 }), outlets(8, twoRows(57.9)), rearUsb(1, 434.9)]),
  cyber('OLS3000ERT2UA', 2, 610, [mains(1, { x: 28.9 }), outlets(8, twoRows(57.9)), large(2, 9, twoRows(196.1)), rearUsb(1, 434.9)]),
  cyber('OL1500ERTXL2U', 2, 430, [rearUsb(1, 61.3), mains(1, { x: 291.6 }), outlets(8, twoRows(322.7, COUNTS_FROM_BELOW))]),
  cyber('OL2000ERTXL2U', 2, 600, ONLINE_NINE),
  cyber('OL3000ERTXL2U', 2, 600, ONLINE_NINE),
];

/* ---------------------------------------------------------------- power strips */

const strip = (code: string, sheet: string, depth: number, groups: PortGroup[]): Template => makeTemplate({
  id: `apc-${code.toLowerCase()}`, maker: 'APC', model: code, kind: 'pdu', depth, source: `https://download.se.com/files?p_Doc_Ref=${sheet}`, groups });

const inlet = mains(1, { face: 'front' });
/** The network jack is really above the serial one. */
const SWITCHED = [inlet, outlets(8, { block: 1 }), network('Network', 100), serial()];
/** The In and Out jacks join several strips together, so only the first needs a network cable. */
const METERED = [inlet, outlets(8, { block: 2 }), network('Network', null), jacks('link', 2, { rows: 2, labels: ['In / ENV', 'Out'], role: 'management', speed: null }), usb(1), serial()];

const STRIPS: Template[] = [
  strip('AP7920B', '990-5829_EN', 108, SWITCHED),
  strip('AP7921B', '990-5826_EN', 108, SWITCHED),
  strip('AP9559', '990-7213_EN', 57.2, [outlets(10, { block: 5 }), large(2, 11), inlet]),
  strip('AP9565', '990-7213_EN', 57.2, [inlet, outlets(12, { block: 3 })]),
  ...['PDU31004', 'PDU31005', 'PDU41004', 'PDU41005', 'PDU81004', 'PDU81005'].map((code) => cyber(code, 1, 112, METERED, 'pdu')),
  // Made to face the back of the rack.
  cyber('PDU20BHVIEC12RA', 1, 38.1, [outlets(10, { block: 5, face: 'rear' }), large(2, 11, { face: 'rear' }), mains()], 'pdu'),
];

export const POWER: Template[] = [...APC_UPS, ...CYBERPOWER_UPS, ...STRIPS];

/** The order code alone is enough to know a Smart-UPS, and is what the label on the back says. CyberPower's -AU is only the plug it comes with. */
export const POWER_CODES: Codes = Object.fromEntries(POWER.flatMap((t) => {
  const code = t.model.replace(/^Smart-UPS |-AU$/g, '');
  return code === t.model ? [] : [[t.id, [code]]];
}));
