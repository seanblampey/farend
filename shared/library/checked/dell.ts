// Typed in from Dell's N1500 getting started guide and N2200-ON installation guide: the lists of ports, and the pictures for what is printed.
// Sockets for a separate backup supply (RPS, MPS or EPS) are only for power, so they count as dc.
export const COUNTED: Record<string, string> = {
  'dell-n1524': '24 rj45 1G, 4 sfp 10G, 1 console, 1 usb, 1 inlet, 1 dc',
  'dell-n1524p': '24 rj45 1G, 4 sfp 10G, 1 console, 1 usb, 1 inlet, 1 dc, PoE 24 at',
  'dell-n1548': '48 rj45 1G, 4 sfp 10G, 1 console, 1 usb, 1 inlet, 1 dc',
  'dell-n1548p': '48 rj45 1G, 4 sfp 10G, 1 console, 1 usb, 1 inlet, 1 dc, PoE 48 at',
  // One of the two USB sockets is a micro-USB console. Two power supplies fit, and one comes with it. Half the PoE ports give 30 W and half 60 W.
  'dell-n2224x-on': '24 rj45 2.5G, 1 rj45 1G management, 4 sfp 25G, 2 qsfp 40G, 1 console, 2 usb, 2 inlet',
  'dell-n2224px-on': '24 rj45 2.5G, 1 rj45 1G management, 4 sfp 25G, 2 qsfp 40G, 1 console, 2 usb, 2 inlet, 2 dc, PoE 12 at 12 bt',
  'dell-n2248x-on': '48 rj45 2.5G, 1 rj45 1G management, 4 sfp 25G, 2 qsfp 40G, 1 console, 2 usb, 2 inlet',
  'dell-n2248px-on': '48 rj45 2.5G, 1 rj45 1G management, 4 sfp 25G, 2 qsfp 40G, 1 console, 2 usb, 2 inlet, 2 dc, PoE 24 at 24 bt',
};
