// Typed in from the 'Hardware features' table on each model's own page at www.tp-link.com or www.omadanetworks.com.
// The USB-C socket for setting up is counted as USB. The routers' sockets marked 'WAN/LAN' are counted as they come from the factory, which TP-Link's
// installation guides say in the 'Interface' table on page 1: the jacks are LAN, and the ER7206's fibre slot is WAN (7100002154 for the ER605, 7100002146 for the ER7206).
export const COUNTED: Record<string, string> = {
  'tplink-tl-sg105': '5 rj45 1G, 1 dc',
  'tplink-tl-sg108': '8 rj45 1G, 1 dc',
  'tplink-tl-sg1016d': '16 rj45 1G, 1 inlet',
  'tplink-tl-sg1024d': '24 rj45 1G, 1 inlet',
  'tplink-tl-sg1016': '16 rj45 1G, 1 inlet',
  'tplink-tl-sg1024': '24 rj45 1G, 1 inlet',

  'tplink-sg2008p': '8 rj45 1G, 1 dc, PoE 4 at',
  'tplink-sg2210p': '8 rj45 1G, 2 sfp 1G, 1 dc, PoE 8 at',
  'tplink-sg2428p': '24 rj45 1G, 4 sfp 1G, 1 inlet, PoE 24 at',
  'tplink-sg3428': '24 rj45 1G, 4 sfp 1G, 1 console, 1 usb, 1 inlet',

  'tplink-er605': '4 rj45 1G, 1 rj45 1G wan, 1 usb, 1 dc',
  'tplink-er7206': '4 rj45 1G, 1 rj45 1G wan, 1 sfp 1G wan, 1 usb, 1 dc',
};
