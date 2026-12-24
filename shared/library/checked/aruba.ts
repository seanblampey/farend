// Typed in from HPE Aruba's own QuickSpecs and data sheets, and the 2530's installation guide.
// A console socket that is USB-shaped counts as USB. The 2530s and 2930Fs have a micro-USB one beside their RJ45 one. On the 6100s and
// 6200Fs it is USB-C and the only one, next to an ordinary USB socket. Models run from a separate power supply have a dc socket.
export const COUNTED: Record<string, string> = {
  // Port 1 of the 1830 8G can also be powered by another switch. It gives no power out, so it has no PoE here.
  'aruba-1830-8g': '8 rj45 1G, 1 dc',
  'aruba-1830-8g-poe': '8 rj45 1G, 1 inlet, PoE 4 at',
  'aruba-1830-24g': '24 rj45 1G, 2 sfp 1G, 1 inlet',
  'aruba-1830-24g-poe': '24 rj45 1G, 2 sfp 1G, 1 inlet, PoE 12 at',
  'aruba-1830-48g': '48 rj45 1G, 4 sfp 1G, 1 inlet',
  'aruba-1830-48g-poe': '48 rj45 1G, 4 sfp 1G, 1 inlet, PoE 24 at',

  'aruba-1930-8g': '8 rj45 1G, 2 sfp 1G, 1 dc',
  'aruba-1930-8g-poe': '8 rj45 1G, 2 sfp 1G, 1 inlet, PoE 8 at',
  'aruba-1930-24g': '24 rj45 1G, 4 sfp 10G, 1 inlet',
  'aruba-1930-24g-poe': '24 rj45 1G, 4 sfp 10G, 1 inlet, PoE 24 at',
  'aruba-1930-48g': '48 rj45 1G, 4 sfp 10G, 1 inlet',
  'aruba-1930-48g-poe': '48 rj45 1G, 4 sfp 10G, 1 inlet, PoE 48 at',

  // Class 6 PoE (60 W) is on the first 4 or 8 ports only, and the rest are class 4 (30 W).
  'aruba-1960-12xgt': '12 rj45 10G, 4 sfp 10G, 1 inlet',
  'aruba-1960-24g': '24 rj45 1G, 2 rj45 10G, 2 sfp 10G, 1 inlet',
  'aruba-1960-24g-poe': '24 rj45 1G, 2 rj45 10G, 2 sfp 10G, 1 inlet, PoE 20 at 4 bt',
  'aruba-1960-48g': '48 rj45 1G, 2 rj45 10G, 2 sfp 10G, 1 inlet',
  'aruba-1960-48g-poe': '48 rj45 1G, 2 rj45 10G, 2 sfp 10G, 1 inlet, PoE 40 at 8 bt',

  // On the 8-port ones, 9 and 10 are dual-personality: one port with a jack and a slot, so both are counted.
  'aruba-2530-8g': '10 rj45 1G, 2 sfp 1G, 1 console, 1 usb, 1 dc',
  'aruba-2530-8g-poe': '10 rj45 1G, 2 sfp 1G, 1 console, 1 usb, 1 dc, PoE 8 at',
  'aruba-2530-24': '24 rj45 100M, 2 rj45 1G, 2 sfp 1G, 1 console, 1 usb, 1 inlet',
  'aruba-2530-24-poe': '24 rj45 100M, 2 rj45 1G, 2 sfp 1G, 1 console, 1 usb, 1 inlet, PoE 24 at',
  'aruba-2530-24g': '24 rj45 1G, 4 sfp 1G, 1 console, 1 usb, 1 inlet',
  'aruba-2530-24g-poe': '24 rj45 1G, 4 sfp 1G, 1 console, 1 usb, 1 inlet, PoE 24 at',
  'aruba-2530-48g': '48 rj45 1G, 4 sfp 1G, 1 console, 1 usb, 1 inlet',
  'aruba-2530-48g-poe': '48 rj45 1G, 4 sfp 1G, 1 console, 1 usb, 1 inlet, PoE 48 at',

  // The 8G has an external 54 V supply, the 12G a built-in one. The 12G's two extra jacks give no PoE.
  'aruba-2930f-8g-poe-2sfp-plus': '8 rj45 1G, 2 sfp 10G, 1 console, 1 usb, 1 dc, PoE 8 at',
  'aruba-2930f-12g-poe-2sfp-plus': '14 rj45 1G, 2 sfp 10G, 1 console, 1 usb, 1 inlet, PoE 12 at',
  'aruba-2930f-24g-4sfp': '24 rj45 1G, 4 sfp 1G, 1 console, 1 usb, 1 inlet',
  'aruba-2930f-24g-4sfp-plus': '24 rj45 1G, 4 sfp 10G, 1 console, 1 usb, 1 inlet',
  'aruba-2930f-24g-poe-4sfp': '24 rj45 1G, 4 sfp 1G, 1 console, 1 usb, 1 inlet, PoE 24 at',
  'aruba-2930f-24g-poe-4sfp-plus': '24 rj45 1G, 4 sfp 10G, 1 console, 1 usb, 1 inlet, PoE 24 at',
  'aruba-2930f-48g-4sfp': '48 rj45 1G, 4 sfp 1G, 1 console, 1 usb, 1 inlet',
  'aruba-2930f-48g-4sfp-plus': '48 rj45 1G, 4 sfp 10G, 1 console, 1 usb, 1 inlet',
  'aruba-2930f-48g-poe-4sfp': '48 rj45 1G, 4 sfp 1G, 1 console, 1 usb, 1 inlet, PoE 48 at',
  'aruba-2930f-48g-poe-4sfp-plus': '48 rj45 1G, 4 sfp 10G, 1 console, 1 usb, 1 inlet, PoE 48 at',

  'aruba-6100-12g-poe': '14 rj45 1G, 2 sfp 10G, 2 usb, 1 inlet, PoE 12 at',
  'aruba-6100-24g': '24 rj45 1G, 4 sfp 10G, 2 usb, 1 inlet',
  'aruba-6100-24g-poe': '24 rj45 1G, 4 sfp 10G, 2 usb, 1 inlet, PoE 24 at',
  'aruba-6100-48g': '48 rj45 1G, 4 sfp 10G, 2 usb, 1 inlet',
  'aruba-6100-48g-poe': '48 rj45 1G, 4 sfp 10G, 2 usb, 1 inlet, PoE 48 at',

  // The first hardware, part numbers ending in A. The later one, ending in B, has an RJ45 console as well.
  'aruba-6200f-24g': '24 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 2 usb, 1 inlet',
  'aruba-6200f-24g-poe': '24 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 2 usb, 1 inlet, PoE 24 at',
  'aruba-6200f-48g': '48 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 2 usb, 1 inlet',
  'aruba-6200f-48g-poe': '48 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 2 usb, 1 inlet, PoE 48 at',
};
