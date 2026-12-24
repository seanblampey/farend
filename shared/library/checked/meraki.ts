// Typed in from Meraki's installation guides and datasheets: the hardware tables, and the drawings of both faces.
// The tables give no speed for the management jack on the back.
export const COUNTED: Record<string, string> = {
  'meraki-mx67': '4 rj45 1G, 1 rj45 1G wan, 1 usb, 1 dc',
  'meraki-mx68': '10 rj45 1G, 2 rj45 1G wan, 1 usb, 1 dc, PoE 2 at', // the USB socket is on the side of the case
  'meraki-ms120-8': '8 rj45 1G, 2 sfp 1G, 1 dc',
  'meraki-ms120-8lp': '8 rj45 1G, 2 sfp 1G, 1 dc, PoE 8 at',
  'meraki-ms120-8fp': '8 rj45 1G, 2 sfp 1G, 1 inlet, PoE 8 at',
  'meraki-ms120-24': '24 rj45 1G, 1 rj45 1G management, 4 sfp 1G, 1 inlet',
  'meraki-ms120-24p': '24 rj45 1G, 1 rj45 1G management, 4 sfp 1G, 1 inlet, PoE 24 at',
  'meraki-ms120-48': '48 rj45 1G, 1 rj45 1G management, 4 sfp 1G, 1 inlet',
  'meraki-ms120-48lp': '48 rj45 1G, 1 rj45 1G management, 4 sfp 1G, 1 inlet, PoE 48 at',
  'meraki-ms120-48fp': '48 rj45 1G, 1 rj45 1G management, 4 sfp 1G, 1 inlet, PoE 48 at',
  'meraki-ms125-24': '24 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 inlet',
  'meraki-ms125-24p': '24 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 inlet, PoE 24 at',
  'meraki-ms125-48': '48 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 inlet',
  'meraki-ms125-48lp': '48 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 inlet, PoE 48 at',
  'meraki-ms125-48fp': '48 rj45 1G, 1 rj45 1G management, 4 sfp 10G, 1 inlet, PoE 48 at',
  // The installation guide calls the MS130's PoE 802.3bt, but at 30 W a jack. The datasheet and the case say 802.3at.
  'meraki-ms130-8': '8 rj45 1G, 2 sfp 1G, 1 dc',
  'meraki-ms130-8p': '8 rj45 1G, 2 sfp 1G, 1 dc, PoE 8 at',
  'meraki-ms130-8x': '6 rj45 1G, 2 rj45 2.5G, 2 sfp 10G, 1 dc, PoE 8 at',
  'meraki-ms130-12x': '8 rj45 1G, 4 rj45 2.5G, 2 sfp 10G, 1 dc, PoE 12 at',
  'meraki-ms130-24': '24 rj45 1G, 1 rj45 1G management, 4 sfp 1G, 1 inlet',
  'meraki-ms130-24p': '24 rj45 1G, 1 rj45 1G management, 4 sfp 1G, 1 inlet, PoE 24 at',
  'meraki-ms130-24x': '18 rj45 1G, 6 rj45 2.5G, 1 rj45 1G management, 4 sfp 10G, 1 inlet, PoE 24 at',
  'meraki-ms130-48': '48 rj45 1G, 1 rj45 1G management, 4 sfp 1G, 1 inlet',
  'meraki-ms130-48p': '48 rj45 1G, 1 rj45 1G management, 4 sfp 1G, 1 inlet, PoE 48 at',
  'meraki-ms130-48x': '40 rj45 1G, 8 rj45 2.5G, 1 rj45 1G management, 4 sfp 10G, 1 inlet, PoE 48 at',
};
