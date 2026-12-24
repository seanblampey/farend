// Yealink desk phones. Speeds and sizes are from each data sheet, and socket positions from the picture of the back in its quick start guide.
// Drawn lying flat, so the sockets underneath show on the back edge. How far along each one is was measured, and how high is only for show.
// Left out: the two small sockets for the handset and the headset, which only their own cords fit.
import { makeTemplate } from '../make.ts';
import type { Template } from '../schema.ts';
import { jack, plugPack, usb, type Codes } from './parts.ts';

/** Millimetres from the left edge as you look at the back. `screen` is the USB socket behind the screen, and `usb` the one two models have beside the PC jack. */
type Along = { pc: number; lan: number; dc: number; usb?: number; screen?: number };

/**
 * The phone says 'Internet' where this says LAN. When a stand-in turns into the real model, a jack called Internet
 * is taken for one that faces the provider, and the phone's cable would land in the PC jack instead.
 */
const phone = (model: string, [width, height, depth]: [number, number, number], x: Along, sheet: string): Template => makeTemplate({
  id: `yealink-${model.toLowerCase()}`, maker: 'Yealink', model, kind: 'phone', form: 'desktop', finish: 'graphite', width, height, depth, source: `https://${sheet}`,
  groups: [
    jack('pc', 'PC', { face: 'rear', x: x.pc, y: 24 }), jack('lan', 'LAN', { face: 'rear', x: x.lan, y: 24, poe: 'af' }), plugPack({ x: x.dc, y: 25.3 }),
    ...(x.usb ? [usb(1, { face: 'rear', x: x.usb, y: 26.9 })] : []),
    ...(x.screen ? [usb(1, { id: 'screen', labels: ['Screen USB'], face: 'rear', x: x.screen, y: 2.5 })] : []),
  ],
});

const SHEETS = 'www.yealink.com/website-service/attachment/product_resource/documents';

export const YEALINK: Template[] = [
  phone('SIP-T33G', [212, 42, 186], { pc: 70.8, lan: 86.8, dc: 122.4 }, `${SHEETS}/20231123/20231123024408796954f9a7e4af886ccfb9eb87871fd.pdf`),
  phone('SIP-T43U', [224.9, 52, 206.2], { pc: 70.9, lan: 88.4, dc: 108, usb: 53.4, screen: 72.5 }, `${SHEETS}/20231122/20231122031405305f97d755e42b18b58c8f80f36f808.pdf`),
  phone('SIP-T46U', [244, 54, 213], { pc: 67.1, lan: 84, dc: 103.5, usb: 51.1, screen: 97.9 }, 'support-cdn.yealink.com/attachment/document/20210902/ae78d3894fdf62a2Yealink+SIP-T46U+Datasheet.pdf'),
  phone('SIP-T53W', [212, 41.7, 210.6], { pc: 36.2, lan: 52.5, dc: 71.1, screen: 61.9 }, 'www.yealink.com/website-service/attachment/product/documents/20240627/20240627082710175892d.pdf'),
  phone('SIP-T54W', [233, 41.7, 222.6], { pc: 40.1, lan: 57.9, dc: 78.1, screen: 68.1 }, `${SHEETS}/20231115/202311151009213612934e97944bd99e9b5cd904e8e18.pdf`),
  phone('SIP-T57W', [259.4, 44.5, 220], { pc: 50.9, lan: 67.3, dc: 86.2, screen: 85.3 }, `${SHEETS}/20231115/2023111510051320007a33c974fa7a4f9a3bcebfd473a.pdf`),
];

/** The screen and the web page leave out SIP. The T53 is the T53W without Wi-Fi, and Yealink gives both the same guide. */
export const YEALINK_CODES: Codes = {
  ...Object.fromEntries(YEALINK.map((t) => [t.id, [t.model.replace('SIP-', 'Yealink ')]])),
  'yealink-sip-t53w': ['Yealink T53W', 'SIP-T53', 'Yealink T53'],
};
