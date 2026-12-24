// Typed in from Sophos's operating instructions: the interface tables, and the drawings for what is printed.
// Every one has two console sockets, both called COM: an RJ45, and a micro-USB one that counts as a USB socket here because it is drawn as one.
// 2/WAN shares a block with the LAN jacks, so it counts as one of them.
export const COUNTED: Record<string, string> = {
  'sophos-xgs-87': '4 rj45 1G, 1 sfp 1G, 1 console, 3 usb, 1 dc',
  'sophos-xgs-107': '8 rj45 1G, 1 sfp 1G, 1 console, 3 usb, 2 dc',
  'sophos-xgs-88': '4 rj45 2.5G, 1 console, 3 usb, 1 dc',
  'sophos-xgs-108': '6 rj45 2.5G, 1 sfp 1G, 1 console, 3 usb, 2 dc',
  'sophos-xgs-116': '8 rj45 1G, 1 sfp 1G, 1 console, 3 usb, 2 dc, PoE 1 at',
  'sophos-xgs-126': '12 rj45 1G, 2 sfp 1G, 1 console, 3 usb, 2 dc, PoE 2 at',
  'sophos-xgs-136': '10 rj45 1G, 2 rj45 2.5G, 2 sfp 1G, 1 console, 3 usb, 2 dc, PoE 2 at',
  'sophos-xgs-118': '9 rj45 2.5G, 1 sfp 1G, 1 console, 3 usb, 2 dc',
  'sophos-xgs-128': '9 rj45 2.5G, 1 sfp 1G, 1 console, 3 usb, 2 dc',
  'sophos-xgs-138': '4 rj45 1G, 2 rj45 2.5G, 2 sfp 10G, 1 console, 3 usb, 2 dc, PoE 2 at',
  // One mains inlet, and a socket under a cover for the optional second supply that hangs on the back.
  'sophos-xgs-2100': '8 rj45 1G, 1 rj45 1G management, 2 sfp 1G, 1 console, 4 usb, 1 inlet, 1 dc',
  'sophos-xgs-2300': '8 rj45 1G, 1 rj45 1G management, 2 sfp 1G, 1 console, 4 usb, 1 inlet, 1 dc',
  'sophos-xgs-3100': '8 rj45 1G, 1 rj45 1G management, 2 sfp 1G, 2 sfp 10G, 1 console, 4 usb, 1 inlet, 1 dc',
  'sophos-xgs-3300': '8 rj45 1G, 1 rj45 1G management, 2 sfp 1G, 2 sfp 10G, 1 console, 4 usb, 1 inlet, 1 dc',
};
