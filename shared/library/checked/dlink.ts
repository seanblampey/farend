// Typed in from D-Link's DGS-1100V2 and DGS-1210 (hardware version F) datasheets and the photos of both faces on its product pages.
export const COUNTED: Record<string, string> = {
  'dlink-dgs-1100-05v2': '5 rj45 1G, 1 dc',
  'dlink-dgs-1100-08v2': '8 rj45 1G, 1 dc',
  'dlink-dgs-1100-08pv2': '8 rj45 1G, 1 dc, PoE 8 at',
  'dlink-dgs-1100-16v2': '16 rj45 1G, 1 inlet',
  'dlink-dgs-1100-24v2': '24 rj45 1G, 1 inlet',
  // Only 1 to 12 give power.
  'dlink-dgs-1100-24pv2': '24 rj45 1G, 1 inlet, PoE 12 at',
  'dlink-dgs-1210-10': '8 rj45 1G, 2 sfp 1G, 1 inlet',
  'dlink-dgs-1210-10p': '8 rj45 1G, 2 sfp 1G, 1 dc, PoE 8 at',
  'dlink-dgs-1210-10mp': '8 rj45 1G, 2 sfp 1G, 1 inlet, PoE 8 at',
  // On the 20, 28 and 52 port models the last four numbers are each a jack and a slot.
  'dlink-dgs-1210-20': '20 rj45 1G, 4 sfp 1G, 1 inlet',
  'dlink-dgs-1210-26': '24 rj45 1G, 2 sfp 1G, 1 inlet',
  'dlink-dgs-1210-28': '28 rj45 1G, 4 sfp 1G, 1 inlet',
  'dlink-dgs-1210-28p': '28 rj45 1G, 4 sfp 1G, 1 inlet, PoE 24 at',
  'dlink-dgs-1210-28mp': '28 rj45 1G, 4 sfp 1G, 1 inlet, PoE 24 at',
  'dlink-dgs-1210-52': '52 rj45 1G, 4 sfp 1G, 1 inlet',
  'dlink-dgs-1210-52mp': '52 rj45 1G, 4 sfp 1G, 1 inlet, PoE 48 at',
};
