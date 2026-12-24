// Typed in from Ruckus's ICX 7150 hardware installation guide: table 6, the management interfaces listed under it, and figures 1 to 8.
// Each has an RJ45 console and a USB-C one, and the USB-C one counts as USB beside the ordinary USB socket.
// The two uplink jacks, C1 and C2, give no PoE. Slots run at 1 Gb/s until a licence takes them to 10.
export const COUNTED: Record<string, string> = {
  'ruckus-icx7150-c12p': '14 rj45 1G, 1 rj45 1G management, 2 sfp 10G, 1 console, 2 usb, 1 inlet, PoE 12 at',
  'ruckus-icx7150-24': '26 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 console, 2 usb, 1 inlet',
  'ruckus-icx7150-24p': '26 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 console, 2 usb, 1 inlet, PoE 24 at',
  'ruckus-icx7150-48': '50 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 console, 2 usb, 1 inlet',
  'ruckus-icx7150-48p': '50 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 console, 2 usb, 1 inlet, PoE 48 at',
};
