// Yealink desk phones. Speeds and sizes are from each data sheet, and socket positions from the picture of the back in its quick start guide.
// Drawn lying flat, so the sockets underneath show on the back edge. Left out: handset, headset and USB sockets, and the round power plug.
import { makeTemplate } from '../make.ts';
import type { Template } from '../schema.ts';
import { jack, type Codes } from './parts.ts';

/**
 * `pc` and `lan` are millimetres from the left edge as you look at the back.
 * The phone says 'Internet' where this says LAN. When a stand-in turns into the real model, a jack called Internet
 * is taken for one that faces the provider, and the phone's cable would land in the PC jack instead.
 */
const phone = (model: string, [width, height, depth]: [number, number, number], pc: number, lan: number, sheet: string): Template => makeTemplate({
  id: `yealink-${model.toLowerCase()}`, maker: 'Yealink', model, kind: 'phone', form: 'desktop', finish: 'graphite', width, height, depth, source: `https://${sheet}`,
  groups: [jack('pc', 'PC', { face: 'rear', x: pc }), jack('lan', 'LAN', { face: 'rear', x: lan, poe: 'af' })],
});

const SHEETS = 'www.yealink.com/website-service/attachment/product_resource/documents';

export const YEALINK: Template[] = [
  phone('SIP-T33G', [212, 42, 186], 70.8, 86.8, `${SHEETS}/20231123/20231123024408796954f9a7e4af886ccfb9eb87871fd.pdf`),
  phone('SIP-T43U', [224.9, 52, 206.2], 70.9, 88.4, `${SHEETS}/20231122/20231122031405305f97d755e42b18b58c8f80f36f808.pdf`),
  phone('SIP-T46U', [244, 54, 213], 67.1, 84, 'support-cdn.yealink.com/attachment/document/20210902/ae78d3894fdf62a2Yealink+SIP-T46U+Datasheet.pdf'),
  phone('SIP-T53W', [212, 41.7, 210.6], 36.2, 52.5, 'www.yealink.com/website-service/attachment/product/documents/20240627/20240627082710175892d.pdf'),
  phone('SIP-T54W', [233, 41.7, 222.6], 40.1, 57.9, `${SHEETS}/20231115/202311151009213612934e97944bd99e9b5cd904e8e18.pdf`),
  phone('SIP-T57W', [259.4, 44.5, 220], 50.9, 67.3, `${SHEETS}/20231115/2023111510051320007a33c974fa7a4f9a3bcebfd473a.pdf`),
];

/** The screen and the web page leave out SIP. The T53 is the T53W without Wi-Fi, and Yealink gives both the same guide. */
export const YEALINK_CODES: Codes = {
  ...Object.fromEntries(YEALINK.map((t) => [t.id, [t.model.replace('SIP-', 'Yealink ')]])),
  'yealink-sip-t53w': ['Yealink T53W', 'SIP-T53', 'Yealink T53'],
};
