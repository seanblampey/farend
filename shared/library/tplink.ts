// TP-Link switches and routers, both the plain ones and the Omada range. Ports, PoE and sizes are from TP-Link's product pages.
// Positions were measured on the photos there. Those of the plain rack switches' jacks and of the routers are from the drawings in
// TP-Link's installation guides (7106511204 REV13.6.4 for the switches, 7100002154 for the ER605, 7100002146 for the ER7206).
import { makeTemplate } from '../make.ts';
import type { Template } from '../schema.ts';
import { consolePort, jacks, mains, onBack, plugPack, slots, usb, usbConsole, type Codes } from './parts.ts';

const plain = (model: string): string => `https://www.tp-link.com/us/business-networking/soho-switch-unmanaged/${model.toLowerCase()}/`;
const omada = (model: string): string => `https://www.omadanetworks.com/us/business-networking/omada-switch-access/${model.toLowerCase()}/`;
const gateway = (model: string): string => `https://www.omadanetworks.com/au/business-networking/omada-router-wired-router/${model.toLowerCase()}/`;

const make = (model: string, source: string, extra: Partial<Template>): Template =>
  makeTemplate({ id: `tplink-${model.toLowerCase()}`, maker: 'TP-Link', model, kind: 'switch', source, ...extra });
const box = (width: number, depth: number, height: number) => ({ form: 'desktop', width, depth, height }) as const;
const GIG = { speed: 1000 };

/** On these two the front only has lights. The jacks are on the back, numbered from right to left. */
const backwards = (from: number, to: number): string[] => Array.from({ length: from - to + 1 }, (_, i) => `${from - i}`);

export const TPLINK: Template[] = [
  make('TL-SG105', plain('TL-SG105'), { ...box(100, 98, 25), finish: 'blue', groups: [jacks('lan', 5, { block: 4, x: 7.6, y: 4.7 }), plugPack({ x: 82.5, y: 7.8 })] }),
  make('TL-SG108', plain('TL-SG108'), { ...box(158, 101, 25), finish: 'blue', groups: [jacks('lan', 8, { x: 23, y: 5 }), plugPack({ x: 136.6, y: 8 })] }),
  // TP-Link has moved the jacks on these four from one hardware version to the next. This is the front they have now, with switches for 'Isolation' and 'Loop Prevention'.
  // TP-Link only shows the backs of older ones (versions 7 to 12), so the mains socket is where those have it.
  make('TL-SG1016D', plain('TL-SG1016D'), { ...box(294, 180, 44), groups: [jacks('lan', 16, { rows: 2, block: 4, x: 129.8 }), mains(1, { x: 242.5, y: 9 })] }),
  make('TL-SG1024D', plain('TL-SG1024D'), { ...box(294, 140, 44), groups: [jacks('lan', 24, { rows: 2, block: 4, x: 81.8, y: 10.6 }), mains(1, { x: 251.4, y: 9.2 })] }),
  make('TL-SG1016', plain('TL-SG1016'), { depth: 140, groups: [jacks('lan', 16, { rows: 2, block: 4, x: 195.1 }), mains(1, { x: 315.4, y: 9.7 })] }),
  make('TL-SG1024', plain('TL-SG1024'), { depth: 180, groups: [jacks('lan', 24, { rows: 2, block: 4, x: 178, y: 10.6 }), mains(1, { x: 375.4, y: 9.3 })] }),

  make('SG2008P', omada('SG2008P'), { ...box(209, 126, 26), groups: onBack(
    plugPack({ x: 12.2, y: 9.9 }), jacks('lan2', 4, { labels: backwards(8, 5), x: 36.3, y: 6.7 }), jacks('lan', 4, { labels: backwards(4, 1), poe: 'at', x: 94.5, y: 6.7 })) }),
  make('SG2210P', omada('SG2210P'), { ...box(209, 126, 26), groups: onBack(
    plugPack({ x: 12.2, y: 9.9 }), jacks('lan', 8, { labels: backwards(8, 1), poe: 'at', x: 37.2, y: 6.7 }),
    slots('up', 2, { ...GIG, labels: ['SFP2', 'SFP1'], block: 1, x: 157.7, y: 10.8 })) }),
  make('SG2428P', omada('SG2428P'), { depth: 220, groups: [
    jacks('lan', 24, { rows: 2, block: 4, poe: 'at', x: 199.3 }), slots('up', 4, { ...GIG, start: 25, x: 394.5, y: 26.8 }), mains(1, { x: 293.1, y: 8.9 })] }),
  make('SG3428', omada('SG3428'), { depth: 180, groups: [
    consolePort({ x: 151.8, y: 24.6 }), usbConsole(168.1, 32.5),
    jacks('lan', 24, { rows: 2, block: 4, x: 187.6, y: 10.6 }), slots('up', 4, { ...GIG, start: 25, x: 375.5, y: 28.5 }), mains(1, { x: 383.7, y: 9.5 })] }),

  // Sockets marked WAN/LAN can be either. They are drawn as they come from the factory: the jacks are LAN and the fibre slot is WAN, says TP-Link's installation guide.
  make('ER605', gateway('ER605'), { ...box(158, 101, 25), kind: 'firewall', groups: [
    usb(1, { x: 35.6 }), jacks('wan', 1, { role: 'wan', x: 54.1, y: 6 }), jacks('lan', 4, { start: 2, x: 71.3, y: 6 }), plugPack({ x: 132.7, y: 9.5 })] }),
  make('ER7206', gateway('ER7206'), { ...box(226, 131, 35), kind: 'firewall', finish: 'graphite', groups: [
    usb(1, { x: 52.3, y: 17 }), slots('sfp', 1, { ...GIG, labels: ['1 (SFP)'], role: 'wan', x: 89, y: 17.8 }),
    jacks('wan', 1, { start: 2, role: 'wan', x: 116.6, y: 14.8 }), jacks('lan', 4, { start: 3, x: 136, y: 14.8 }), plugPack({ x: 167.1, y: 17.1 })] }),
];

/** These were sold with TL- in front before they became part of Omada, with the same sockets. The older names are from TP-Link's datasheet and old product page. */
export const TPLINK_CODES: Codes = {
  'tplink-sg2008p': ['TL-SG2008P'],
  'tplink-sg2210p': ['TL-SG2210P'],
  'tplink-sg2428p': ['TL-SG2428P'],
  'tplink-sg3428': ['TL-SG3428'],
};
