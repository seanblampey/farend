// Typed in from Juniper's hardware guides for the EX2300 and the EX3400: the port tables, and the drawings for what is printed.
// Each has an RJ45 console and a mini-USB one, and the mini-USB one counts as USB beside the ordinary USB socket.
export const COUNTED: Record<string, string> = {
  'juniper-ex2300-c-12t': '12 rj45 1G, 1 rj45 1G management, 2 sfp 10G, 1 console, 2 usb, 1 inlet',
  'juniper-ex2300-c-12p': '12 rj45 1G, 1 rj45 1G management, 2 sfp 10G, 1 console, 2 usb, 1 inlet, PoE 12 at',
  'juniper-ex2300-24t': '24 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 console, 2 usb, 1 inlet',
  'juniper-ex2300-24p': '24 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 console, 2 usb, 1 inlet, PoE 24 at',
  'juniper-ex2300-48t': '48 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 console, 2 usb, 1 inlet',
  'juniper-ex2300-48p': '48 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 console, 2 usb, 1 inlet, PoE 48 at',
  // Two slots for power supplies, PSU 0 and PSU 1. It is sold with one, and the other slot has a cover until somebody buys a second.
  'juniper-ex3400-24t': '24 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 2 qsfp 40G, 1 console, 2 usb, 2 inlet',
  'juniper-ex3400-24p': '24 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 2 qsfp 40G, 1 console, 2 usb, 2 inlet, PoE 24 at',
  'juniper-ex3400-48t': '48 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 2 qsfp 40G, 1 console, 2 usb, 2 inlet',
  'juniper-ex3400-48p': '48 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 2 qsfp 40G, 1 console, 2 usb, 2 inlet, PoE 48 at',
};
