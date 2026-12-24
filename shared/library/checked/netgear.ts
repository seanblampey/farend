// Typed in from Netgear's data sheets for the small switches ('Hardware at a glance' and the table of specifications) and from the hardware
// installation guides for the rest: chapter 2, the lists of what is on the front and the back.
// The USB-C socket for setting up is counted as USB, and so is 'LED EXT' on the front of the M4250s that go in a rack, though the guide says that it isn't used yet.
export const COUNTED: Record<string, string> = {
  'netgear-gs105': '5 rj45 1G, 1 dc',
  'netgear-gs108': '8 rj45 1G, 1 dc',
  'netgear-gs116': '16 rj45 1G, 1 dc',
  'netgear-gs305': '5 rj45 1G, 1 dc',
  'netgear-gs308': '8 rj45 1G, 1 dc',

  'netgear-gs716t': '16 rj45 1G, 2 sfp 1G, 1 inlet',
  'netgear-gs724t': '24 rj45 1G, 2 sfp 1G, 1 inlet',
  // Two of the four slots share their number with jacks 47 and 48.
  'netgear-gs748t': '48 rj45 1G, 4 sfp 1G, 1 inlet',

  // These two run from a power adapter and have no console jack.
  'netgear-m4250-9g1f-poe-plus': '9 rj45 1G, 1 rj45 1G management, 1 sfp 1G, 2 usb, 1 dc, PoE 8 at',
  'netgear-m4250-8g2xf-poe-plus': '8 rj45 1G, 1 rj45 1G management, 2 sfp 10G, 2 usb, 1 dc, PoE 8 at',
  'netgear-m4250-10g2f-poe-plus': '10 rj45 1G, 1 rj45 1G management, 2 sfp 1G, 1 console, 3 usb, 1 inlet, PoE 8 at',
  'netgear-m4250-10g2xf-poe-plus': '10 rj45 1G, 1 rj45 1G management, 2 sfp 10G, 1 console, 3 usb, 1 inlet, PoE 8 at',
  'netgear-m4250-10g2xf-poe-plus-plus': '10 rj45 1G, 1 rj45 1G management, 2 sfp 10G, 1 console, 3 usb, 1 inlet, PoE 8 bt',
  'netgear-m4250-12m2xf': '12 rj45 2.5G, 1 rj45 1G management, 2 sfp 10G, 1 console, 3 usb, 1 inlet',
  'netgear-m4250-16xf': '1 rj45 1G management, 16 sfp 10G, 1 console, 3 usb, 1 inlet',
  'netgear-m4250-26g4f-poe-plus': '26 rj45 1G, 1 rj45 1G management, 4 sfp 1G, 1 console, 3 usb, 1 inlet, PoE 24 at',
  'netgear-m4250-26g4xf-poe-plus': '26 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 console, 3 usb, 1 inlet, PoE 24 at',
  // Two power supplies with a lead each.
  'netgear-m4250-26g4f-poe-plus-plus': '26 rj45 1G, 1 rj45 1G management, 4 sfp 1G, 1 console, 3 usb, 2 inlet, PoE 24 bt',
  'netgear-m4250-40g8f-poe-plus': '40 rj45 1G, 1 rj45 1G management, 8 sfp 1G, 1 console, 3 usb, 1 inlet, PoE 40 at',
  'netgear-m4250-40g8xf-poe-plus': '40 rj45 1G, 1 rj45 1G management, 8 sfp 10G, 1 console, 3 usb, 1 inlet, PoE 40 at',
  // Three power supplies.
  'netgear-m4250-40g8xf-poe-plus-plus': '40 rj45 1G, 1 rj45 1G management, 8 sfp 10G, 1 console, 3 usb, 3 inlet, PoE 40 bt',
};
