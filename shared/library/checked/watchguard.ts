// Typed in from WatchGuard's hardware guides: the interface tables, and the photos for what is printed.
// 'wan' is only for a WAN jack that stands alone. On the T80, T85-PoE, T185 and M295, 0/WAN shares a block with the jacks beside it and counts as one of them.
export const COUNTED: Record<string, string> = {
  'watchguard-t20': '4 rj45 1G, 1 rj45 1G wan, 1 console, 2 usb, 1 dc',
  'watchguard-t25': '4 rj45 1G, 1 rj45 1G wan, 1 console, 2 usb, 1 dc',
  'watchguard-t40': '4 rj45 1G, 1 rj45 1G wan, 1 console, 2 usb, 1 dc, PoE 1 at',
  'watchguard-t45': '4 rj45 1G, 1 rj45 1G wan, 1 console, 2 usb, 1 dc',
  'watchguard-t45-poe': '4 rj45 1G, 1 rj45 1G wan, 1 console, 2 usb, 1 dc, PoE 1 at',
  'watchguard-t80': '8 rj45 1G, 1 console, 2 usb, 1 dc, PoE 2 at',
  'watchguard-t85-poe': '8 rj45 1G, 1 console, 2 usb, 1 dc, PoE 2 at',
  // The guide's text says two USB sockets, but its table and its photo show one.
  'watchguard-t115-w': '2 rj45 1G, 1 rj45 1G wan, 1 console, 1 usb, 1 dc',
  'watchguard-t125': '4 rj45 1G, 1 rj45 2.5G wan, 1 console, 2 usb, 1 dc',
  'watchguard-t145': '4 rj45 1G, 1 rj45 2.5G wan, 1 sfp 10G, 1 console, 2 usb, 1 dc',
  'watchguard-t185': '4 rj45 1G, 4 rj45 2.5G, 1 sfp 10G, 1 console, 2 usb, 1 inlet, PoE 2 at',
  'watchguard-m270': '8 rj45 1G, 1 console, 2 usb, 1 inlet',
  'watchguard-m290': '8 rj45 1G, 1 console, 2 usb, 1 inlet',
  'watchguard-m295': '4 rj45 1G, 4 rj45 2.5G, 2 sfp 10G, 1 console, 2 usb, 1 inlet',
  'watchguard-m370': '8 rj45 1G, 1 console, 2 usb, 1 inlet',
  'watchguard-m390': '8 rj45 1G, 1 console, 2 usb, 1 inlet',
  'watchguard-m395': '12 rj45 2.5G, 2 sfp 1G, 2 sfp 10G, 1 console, 2 usb, 1 inlet',
  'watchguard-m470': '8 rj45 1G, 1 console, 2 usb, 1 inlet',
  // Two mains supplies, and a 54 V socket that only feeds the PoE module.
  'watchguard-m590': '8 rj45 1G, 2 sfp 10G, 1 console, 2 usb, 2 inlet, 1 dc',
  'watchguard-m690': '8 rj45 1G, 2 rj45 10G, 2 sfp 10G, 1 console, 2 usb, 2 inlet, 1 dc',
};
