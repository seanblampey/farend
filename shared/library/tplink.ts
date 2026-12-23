// TP-Link switches and routers, both the plain ones and the Omada range. Ports, PoE and sizes are from TP-Link's product pages.
// Positions were measured on the photos there, and for the plain rack switches on the drawings in their installation guide.
import { makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { consolePort, jacks, mains, onBack, slots, usb, type Codes } from './parts.ts';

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
  make('TL-SG105', plain('TL-SG105'), { ...box(100, 98, 25), finish: 'blue', groups: [jacks('lan', 5, { block: 4, x: 7.7 })] }),
  make('TL-SG108', plain('TL-SG108'), { ...box(158, 101, 25), finish: 'blue', groups: [jacks('lan', 8, { x: 23 })] }),
  make('TL-SG1016D', plain('TL-SG1016D'), { ...box(294, 180, 44), groups: [jacks('lan', 16, { rows: 2, block: 4, x: 147.2 }), mains()] }),
  make('TL-SG1024D', plain('TL-SG1024D'), { ...box(294, 140, 44), groups: [jacks('lan', 24, { rows: 2, block: 4, x: 105.6 }), mains()] }),
  make('TL-SG1016', plain('TL-SG1016'), { depth: 140, groups: [jacks('lan', 16, { rows: 2, block: 4, x: 256.8 }), mains()] }),
  make('TL-SG1024', plain('TL-SG1024'), { depth: 180, groups: [jacks('lan', 24, { rows: 2, block: 4, x: 233.8 }), mains()] }),

  make('SG2008P', omada('SG2008P'), { ...box(209, 126, 26), groups: onBack(
    jacks('lan2', 4, { labels: backwards(8, 5), x: 37 }), jacks('lan', 4, { labels: backwards(4, 1), poe: 'at', x: 93.4 })) }),
  make('SG2210P', omada('SG2210P'), { ...box(209, 126, 26), groups: onBack(
    jacks('lan', 8, { labels: backwards(8, 1), poe: 'at', x: 37 }), slots('up', 2, { ...GIG, labels: ['SFP2', 'SFP1'], block: 1, x: 157.5 })) }),
  make('SG2428P', omada('SG2428P'), { depth: 220, groups: [
    jacks('lan', 24, { rows: 2, block: 4, poe: 'at', x: 199 }), slots('up', 4, { ...GIG, start: 25, x: 393.6 }), mains(1, { x: 292.5 })] }),
  make('SG3428', omada('SG3428'), { depth: 180, groups: [
    consolePort({ x: 151.4 }), jacks('lan', 24, { rows: 2, block: 4, x: 187.5 }), slots('up', 4, { ...GIG, start: 25, x: 374.6 }), mains(1, { x: 383.5 })] }),

  // Sockets marked WAN/LAN can be either. They are drawn as LAN, except the fibre slot, which people mostly use for the internet.
  make('ER605', gateway('ER605'), { ...box(158, 101, 25), kind: 'firewall', groups: [
    usb(1, { x: 35.5 }), jacks('wan', 1, { role: 'wan', x: 54.4 }), jacks('lan', 4, { start: 2, x: 71.7 })] }),
  make('ER7206', gateway('ER7206'), { ...box(226, 131, 35), kind: 'firewall', finish: 'graphite', groups: [
    usb(1, { x: 52.5 }), slots('sfp', 1, { ...GIG, labels: ['1 (SFP)'], role: 'wan', x: 89.2 }), jacks('wan', 1, { start: 2, role: 'wan', x: 117.4 }), jacks('lan', 4, { start: 3, x: 136.4 })] }),
];

/** These were sold with TL- in front before they became part of Omada, with the same sockets. The older names are from TP-Link's datasheet and old product page. */
export const TPLINK_CODES: Codes = {
  'tplink-sg2008p': ['TL-SG2008P'],
  'tplink-sg2210p': ['TL-SG2210P'],
  'tplink-sg2428p': ['TL-SG2428P'],
  'tplink-sg3428': ['TL-SG3428'],
};
