// Typed in from SonicWall's quick start guide for the TZ270 to TZ470 and its back-panel and front-panel pages for the TZ570 and TZ670.
// X1/WAN and X2/WAN share a block with the other jacks, so they count as such. On the TZ570P they stand alone, because the jacks beside them give power and they don't.
export const COUNTED: Record<string, string> = {
  'sonicwall-tz270': '8 rj45 1G, 1 console, 2 usb, 1 dc',
  'sonicwall-tz370': '8 rj45 1G, 1 console, 2 usb, 1 dc',
  'sonicwall-tz470': '8 rj45 1G, 2 sfp 2.5G, 1 console, 2 usb, 1 dc',
  // From here on: a second power input for a spare supply, and a second console on micro-USB, which counts as a USB socket because it is drawn as one.
  'sonicwall-tz570': '8 rj45 1G, 2 sfp 5G, 1 console, 3 usb, 2 dc',
  // Five jacks at 802.3af, or three of them at 802.3at.
  'sonicwall-tz570p': '6 rj45 1G, 2 rj45 1G wan, 2 sfp 5G, 1 console, 3 usb, 2 dc, PoE 5 at',
  'sonicwall-tz670': '8 rj45 1G, 2 sfp 10G, 1 console, 3 usb, 2 dc',
};
