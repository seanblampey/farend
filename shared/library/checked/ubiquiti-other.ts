// Typed in from the "Networking Interface", "Connectivity" and "Power Method" lines and the labelled pictures on each model's own page at
// techspecs.ui.com. Of the CloudKeys' and small UNAS models' USB-C sockets, the ones only for power are counted as power, and so is the
// "USP-RPS DC input" for a lead from a UniFi backup power unit.
export const COUNTED: Record<string, string> = {
  'ubnt-unvr': '1 rj45 1G, 1 sfp 10G, 1 inlet, 1 dc',
  'ubnt-unvr-pro': '1 rj45 1G, 1 sfp 10G, 1 inlet, 1 dc',
  'ubnt-unvr-g2': '1 rj45 2.5G, 1 sfp 10G, 1 inlet, 1 dc',
  'ubnt-unvr-g2-pro': '1 rj45 2.5G, 1 sfp 10G, 1 inlet, 1 dc',
  'ubnt-unvr-instant': '7 rj45 1G, 1 inlet, PoE 6 af',
  'ubnt-unas-2': '1 rj45 2.5G, 1 usb, PoE 1 bt',
  'ubnt-unas-4': '1 rj45 2.5G, 1 usb, PoE 1 bt',
  'ubnt-unas-pro': '1 rj45 1G, 1 sfp 10G, 1 inlet, 1 dc',
  'ubnt-unas-pro-4': '1 rj45 1G, 2 sfp 10G, 1 inlet, 1 dc',
  'ubnt-unas-pro-8': '1 rj45 10G, 2 sfp 10G, 2 inlet',
  'ubnt-uck-g2': '1 rj45 1G, 1 dc, PoE 1 af',
  'ubnt-uck-g2-plus': '1 rj45 1G, 1 usb, 1 dc, PoE 1 af',
  'ubnt-utp-touch': '2 rj45 1G, PoE 1 af',
  'ubnt-utp-g3-touch-pro': '2 rj45 1G, PoE 1 af',
};
