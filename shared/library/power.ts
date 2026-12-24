// Battery backups and power strips that bolt into a rack, from APC and CyberPower, in the versions for 220 to 240 volts.
// APC layouts and sizes are from the rear view in each range's manual, CyberPower's from the photos and figures on each product page.
// Left out: jacks that only pass a network cable through surge protection, sockets for extra batteries, sensors, relays or an emergency switch,
// and the empty bay for a network card.
// Places are measured on the drawing or photo of that side, from the edge of the rack. A block of outlets is centred on the real one:
// ours are drawn a little wider than life, and their two rows closer together.
import { RACK_UNIT, makeGroup, makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jack, jacks, mains, usb, type Codes } from './parts.ts';

const outlets = (count: number, extra: Partial<PortGroup> = {}): PortGroup => makeGroup({ id: 'out', kind: 'outlet', count, order: 'across', ...extra });
/** The larger sockets for a 16 amp lead. Numbered after the ordinary ones, because makers rarely print a number. */
const large = (count: number, start: number, extra: Partial<PortGroup> = {}): PortGroup => outlets(count, { id: 'big', start, ...extra });
/** On the back, in millimetres from the left edge and from the top. Halfway up if nothing is said. */
const behind = (x: number, y: number | null = null, extra: Partial<PortGroup> = {}): Partial<PortGroup> => ({ face: 'rear', x, y, ...extra });
const twoRows = (x: number, extra: Partial<PortGroup> = {}): Partial<PortGroup> => behind(x, null, { rows: 2, ...extra });
/** For setting it up or for a computer to watch it. APC's is shaped like a network jack, but a network cable does nothing in it. CyberPower's has nine pins. */
const serial = (extra: Partial<PortGroup> = {}): PortGroup => consolePort({ id: 'serial', labels: ['Serial'], ...extra });
const network = (label: string, speed: number | null, extra: Partial<PortGroup> = {}): PortGroup => jack('net', label, { role: 'management', speed, ...extra });

/* ---------------------------------------------------------------- APC battery backups */

const smartUps = (manual: string, code: string, depth: number, groups: PortGroup[], units = 2): Template => makeTemplate({
  id: `apc-${code.toLowerCase()}`, maker: 'APC', model: `Smart-UPS ${code}`, kind: 'ups', units, height: units * RACK_UNIT - 0.8, depth,
  source: `https://download.se.com/files?p_Doc_Ref=${manual}`, groups });

/** The jack reports to APC's own website. Its name is as printed: some only say Network, with a cloud beside it. */
const connected = (label: string, x: number): PortGroup[] => [
  usb(1, behind(x, 70.5)), serial(behind(x + 18.9, 66)), network(label, 100, behind(x + 38.9, 66)), mains(1, behind(175.5, 34.5)), outlets(4, behind(229.7, 31))];
const CONNECTED = connected('SmartConnect', 130.7);
const CONNECTED_LARGE = [
  usb(1, behind(39.5, 61.7)), serial(behind(58.4, 61)), network('SmartConnect', 100, behind(78.4, 61)),
  mains(1, behind(282, 53.6)), large(1, 9, behind(284.5, 16)), outlets(8, twoRows(328.9))];
/** The same boxes before they had a network jack of their own. */
const PLAIN = [serial(behind(154.4, 63.5)), usb(1, behind(172.5, 67.1)), mains(1, behind(179.4, 36.5)), outlets(4, behind(248.1, 30.5))];

/** On the -NC versions a network card comes fitted. Its console is a small USB socket. */
const networkCard = (x: number, y: number): PortGroup[] => [
  network('Network', 1000, behind(x + 62.1, y + 4.2)), usb(2, behind(x, y, { id: 'card', rows: 2 })),
  usb(1, behind(x + 48.3, y + 11.1, { id: 'card-con', labels: ['Console'], role: 'management' }))];
const ONLINE = [usb(1, behind(38, 14.3)), serial(behind(37, 34.9))];
const ONLINE_POWER = [mains(1, behind(194, 16)), outlets(6, twoRows(348.1))];
const ONLINE_LARGE = [usb(1, behind(36.5, 13.1)), serial(behind(35.4, 34.2))];
const ONLINE_LARGE_POWER = [mains(1, behind(189.5, 13)), large(2, 9, twoRows(288)), outlets(8, twoRows(320.4))];

const SMT_C = 'SPD_SU-UM-JPS29634_EN', SMC_C = 'SPD_AHUG-9ZSBHT_EN', SMT = 'SPD_UM_SU-990-6412_EN', SMC = 'SPD_UM_SU-990-6414_EN';
const SRT_SMALL = 'SPD_JGNY-ASG8LT_EN', SRT_LARGE = 'SPD_JGNY-9LPDQJ_EN';

const APC_UPS: Template[] = [
  smartUps(SMT_C, 'SMT750RMI2UC', 409, CONNECTED),
  smartUps(SMT_C, 'SMT1000RMI2UC', 477, CONNECTED),
  smartUps(SMT_C, 'SMT1500RMI2UC', 477, CONNECTED),
  smartUps(SMT_C, 'SMT2200RMI2UC', 683, CONNECTED_LARGE),
  smartUps(SMT_C, 'SMT3000RMI2UC', 683, CONNECTED_LARGE),
  smartUps(SMC_C, 'SMC1000I-2UC', 409, connected('Network', 130.7)),
  smartUps(SMC_C, 'SMC1500I-2UC', 477, connected('Network', 147.3)),
  // The manual for these older ones gives no sizes, so depths are from APC's data sheet for each.
  smartUps(SMT, 'SMT750RMI2U', 406, PLAIN),
  smartUps(SMT, 'SMT1000RMI2U', 475, PLAIN),
  smartUps(SMT, 'SMT1500RMI2U', 457, PLAIN),
  smartUps(SMT, 'SMT3000RMI2U', 683, [
    serial(behind(39.4, 61.6)), usb(1, behind(57.9, 65.4)), mains(1, behind(292.6, 54.7)), large(1, 9, behind(295.7, 18.8)), outlets(8, twoRows(341.7))]),
  smartUps(SMC, 'SMC1000I-2U', 406, [serial(behind(152.1, 64)), usb(1, behind(172.8, 67)), mains(1, behind(175.5, 34.5)), outlets(4, behind(233.1, 31))]),
  smartUps(SMC, 'SMC1500I-2U', 457, [serial(behind(174.4, 66)), usb(1, behind(195.3, 69)), mains(1, behind(179.6, 36.5)), outlets(4, behind(237.7, 33))]),
  smartUps(SMC, 'SMC2000I-2U', 470, [serial(behind(174.4, 66)), usb(1, behind(195.3, 69)), mains(1, behind(179.6, 32.5)), outlets(6, twoRows(245.7))]),
  smartUps(SMC, 'SMC3000RMI2U', 670, [
    serial(behind(69.7, 64.8)), usb(1, behind(89.9, 68.8)), mains(1, behind(263, 55.3)), large(1, 9, behind(263, 16)), outlets(8, twoRows(324.2))]),
  smartUps('SPD_EALN-889NTZ_EN', 'SMT1500RMI1U', 665, [mains(1, behind(55.2, 9.3)), outlets(4, behind(91.3, 14.5)), serial(behind(270.1, 23.1)), usb(1, behind(287.5, 26.6))], 1),
  ...['SRT1000RMXLI', 'SRT1500RMXLI'].flatMap((code) => [
    smartUps(SRT_SMALL, code, 505, [...ONLINE, ...ONLINE_POWER]), smartUps(SRT_SMALL, `${code}-NC`, 505, [...ONLINE, ...networkCard(77, 16.5), ...ONLINE_POWER])]),
  ...([['SRT2200RMXLI', 560], ['SRT3000RMXLI', 611]] as const).flatMap(([code, depth]) => [
    smartUps(SRT_LARGE, code, depth, [...ONLINE_LARGE, ...ONLINE_LARGE_POWER]), smartUps(SRT_LARGE, `${code}-NC`, depth, [...ONLINE_LARGE, ...networkCard(71.5, 16.5), ...ONLINE_LARGE_POWER])]),
];

/* ---------------------------------------------------------------- CyberPower battery backups */

const cyber = (code: string, units: number, depth: number, groups: PortGroup[], kind: 'ups' | 'pdu' = 'ups'): Template => makeTemplate({
  id: `cyberpower-${code.toLowerCase()}`, maker: 'CyberPower', model: code, kind, units, height: units * RACK_UNIT - 0.8, depth,
  source: `https://www.cyberpower.com/au/en/product/sku/${code.toLowerCase()}`, groups });

const TEN = [outlets(10, twoRows(39.2, { block: 3 }))];
/** Outlets 4 and 8 are the large ones. */
const EIGHT = [outlets(6, twoRows(35.3, { labels: ['1', '2', '3', '5', '6', '7'] })), outlets(2, twoRows(139.7, { id: 'big', labels: ['4', '8'] }))];
const NO_CLOUD = [usb(1, behind(362.7, 67.4)), serial(behind(388.7, 63.7)), mains(1, behind(421.2, 15.5))];
/** Codes ending in C have a jack for CyberPower's own website. */
const CLOUD = [network('Cloud', 100, behind(360.3, 43.2)), ...NO_CLOUD];
const COUNTS_FROM_BELOW = { labels: ['5', '6', '7', '8', '1', '2', '3', '4'] };
/** The last two filter surges but have no battery behind them. */
const OFFICE = [
  outlets(4, behind(36.1, 12)), outlets(2, behind(177, 12, { id: 'surge', prefix: 'Surge ' })),
  usb(1, behind(353.7, 29.1)), serial(behind(382.6, 25.7)), mains(1, behind(424.2, 10.2))];
const rs232 = (x: number, y: number): PortGroup => serial(behind(x, y, { labels: ['RS232'] }));
const ONLINE_EIGHT = [mains(1, behind(27, 46.5)), outlets(8, twoRows(57.9)), usb(1, behind(437.8, 27.4)), rs232(437.1, 51.2)];
const ONLINE_NINE = [
  usb(1, behind(32, 11.4)), rs232(32.4, 42.2), mains(1, behind(273.5, 16.5)), large(1, 9, behind(273.5, 55)), outlets(8, twoRows(343.4, COUNTS_FROM_BELOW))];

const CYBERPOWER_UPS: Template[] = [
  cyber('OR600ERM1U-AU', 1, 235, OFFICE),
  cyber('OR1000ERM1U-AU', 1, 389, OFFICE),
  cyber('OR1500ERM1U-AU', 1, 389, OFFICE),
  cyber('PR1000ELCDRT1U', 1, 490, [
    outlets(4, behind(41, 13)), outlets(2, behind(166.2, 13, { id: 'out2', start: 5 })), usb(1, behind(310, 29.6)), serial(behind(337.9, 26.2)), mains(1, behind(423.2, 10.7))]),
  cyber('PR1000ERT2UC', 2, 412, [...TEN, ...CLOUD]),
  cyber('PR1500ERT2U', 2, 412, [...TEN, ...NO_CLOUD]),
  cyber('PR1500ERT2UC', 2, 412, [...TEN, ...CLOUD]),
  cyber('PR2200ERT2U', 2, 412, [...EIGHT, ...NO_CLOUD]),
  // XL ones take extra batteries.
  ...([['PR1000ERTXL2U', 412, TEN], ['PR1500ERTXL2U', 500, TEN], ['PR2000ERTXL2U', 500, TEN], ['PR3000ERTXL2U', 500, EIGHT]] as const).flatMap(([code, depth, out]) => [
    cyber(code, 2, depth, [...out, ...NO_CLOUD]), cyber(`${code}C`, 2, depth, [...out, ...CLOUD])]),
  cyber('OLS1000ERT2UA', 2, 430, ONLINE_EIGHT),
  cyber('OLS2000ERT2UA', 2, 430, ONLINE_EIGHT),
  cyber('OLS3000ERT2UA', 2, 610, [...ONLINE_EIGHT, large(2, 9, twoRows(195.8))]),
  cyber('OL1500ERTXL2U', 2, 430, [usb(1, behind(62, 51.9)), rs232(61.4, 15.2), mains(1, behind(293.5, 53.5)), outlets(8, twoRows(324.3, COUNTS_FROM_BELOW))]),
  cyber('OL2000ERTXL2U', 2, 600, ONLINE_NINE),
  cyber('OL3000ERTXL2U', 2, 600, ONLINE_NINE),
];

/* ---------------------------------------------------------------- power strips */

const strip = (code: string, sheet: string, depth: number, groups: PortGroup[]): Template => makeTemplate({
  id: `apc-${code.toLowerCase()}`, maker: 'APC', model: code, kind: 'pdu', depth, source: `https://download.se.com/files?p_Doc_Ref=${sheet}`, groups });

const inlet = (x: number, y: number | null = null): PortGroup => mains(1, { face: 'front', x, y });
/** The outlets sit high, with their numbers below them. */
const HIGH = 7.2;
const SWITCHED = [inlet(42, 12.9), outlets(8, { block: 1, x: 81.3, y: HIGH }), network('Network', 100, { x: 398.6, y: 7.7 }), serial({ x: 398.6, y: 26.2 })];
/** The In and Out jacks join several strips together, so only the first needs a network cable. */
const METERED = [
  inlet(34.7, 7.7), outlets(8, { block: 2, x: 69.7, y: HIGH }), network('Network', null, { x: 390.2, y: 8.6 }),
  jacks('link', 2, { rows: 2, labels: ['In / ENV', 'Out'], role: 'management', speed: null, x: 406.7, y: 8.6 }), usb(1, { x: 421, y: 11.5 }), serial({ x: 423.3, y: 22.6 })];

const STRIPS: Template[] = [
  strip('AP7920B', '990-5829_EN', 108, SWITCHED),
  strip('AP7921B', '990-5826_EN', 108, SWITCHED),
  // The second five outlets on this one are 23 mm further left on the real thing: ours need more room.
  strip('AP9559', '990-7213_EN', 57.2, [outlets(10, { block: 5, x: 20 }), large(2, 11, { x: 296.4 }), inlet(410.5)]),
  strip('AP9565', '990-7213_EN', 57.2, [inlet(49.7), outlets(12, { block: 3, x: 98.7 })]),
  ...['PDU31004', 'PDU31005', 'PDU41004', 'PDU41005', 'PDU81004', 'PDU81005'].map((code) => cyber(code, 1, 112, METERED, 'pdu')),
  // Made to face the back of the rack.
  cyber('PDU20BHVIEC12RA', 1, 38.1, [outlets(10, behind(24.9, null, { block: 5 })), large(2, 11, behind(301.4)), mains(1, behind(407.3))], 'pdu'),
];

export const POWER: Template[] = [...APC_UPS, ...CYBERPOWER_UPS, ...STRIPS];

/** The order code alone is enough to know a Smart-UPS, and is what the label on the back says. CyberPower's -AU is only the plug it comes with. */
export const POWER_CODES: Codes = Object.fromEntries(POWER.flatMap((t) => {
  const code = t.model.replace(/^Smart-UPS |-AU$/g, '');
  return code === t.model ? [] : [[t.id, [code]]];
}));
