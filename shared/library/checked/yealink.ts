// Typed in from the 'Interface' list on each phone's data sheet and the drawing of its back in its quick start guide.
// All of them take 802.3af power on the jack marked Internet, or a 5 V plug pack. That jack goes to the switch, so it isn't counted as a wan port.
// The two small square sockets for the handset and the headset are left out: only the phone's own cords fit them.
export const COUNTED: Record<string, string> = {
  'yealink-sip-t33g': '2 rj45 1G, 1 dc, PoE 1 af',
  'yealink-sip-t43u': '2 rj45 1G, 2 usb, 1 dc, PoE 1 af',
  'yealink-sip-t46u': '2 rj45 1G, 2 usb, 1 dc, PoE 1 af',
  'yealink-sip-t53w': '2 rj45 1G, 1 usb, 1 dc, PoE 1 af',
  'yealink-sip-t54w': '2 rj45 1G, 1 usb, 1 dc, PoE 1 af',
  'yealink-sip-t57w': '2 rj45 1G, 1 usb, 1 dc, PoE 1 af',
};
