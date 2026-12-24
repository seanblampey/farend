// Typed in from the specification table, brochure and pictures on each model's own page at mikrotik.com.
// MikroTik's own low-voltage PoE is not one of the three standard classes, so a jack that gives or takes only that isn't counted as PoE.
// 'wan' is where the case says Internet, or on the RB4011 and RB5009 the first port, where their user manuals say to connect the internet cable.
export const COUNTED: Record<string, string> = {
  'mikrotik-hex': '4 rj45 1G, 1 rj45 1G wan, 1 usb, 1 dc', // the USB socket is on the right-hand side of the case
  'mikrotik-hex-s': '4 rj45 1G, 1 rj45 1G wan, 1 sfp 1G wan, 1 usb, 1 dc', // jack 1 and the slot both have Internet under them
  'mikrotik-rb4011': '9 rj45 1G, 1 rj45 1G wan, 1 sfp 10G, 1 console, 1 dc',
  'mikrotik-rb5009': '7 rj45 1G, 1 rj45 2.5G wan, 1 sfp 10G, 1 usb, 2 dc', // a round socket on the front and a screw terminal on the left-hand side
  'mikrotik-crs326-24g-2s': '24 rj45 1G, 2 sfp 10G, 1 console, 1 dc',
  'mikrotik-crs328-24p-4s': '24 rj45 1G, 4 sfp 10G, 1 console, 1 inlet, PoE 24 at',
};
