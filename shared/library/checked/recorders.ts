// Typed in from the specification table, the numbered picture of the back and the size drawing (which shows the front USB sockets) in each model's own datasheet,
// Hikvision's and Dahua's. Video, sound, eSATA and alarm sockets are left out. A console is a nine-pin RS-232 socket.
// Both makers print IEEE 802.3af/at for their PoE jacks, and Dahua prints 25.5 W as the most one jack gives, so they are all "at".
// Hikvision's sheets and Dahua's EI ones print 10/100 for the PoE jacks. Dahua's 4KS2 sheets print no speed for them, so they are "any speed".
export const COUNTED: Record<string, string> = {
  'hikvision-ds-7604ni-k1': '1 rj45 100M, 2 usb, 1 dc',
  'hikvision-ds-7604ni-k1-4p': '5 rj45 100M, 2 usb, 1 dc, PoE 4 at',
  'hikvision-ds-7608ni-i2': '1 rj45 1G, 2 usb, 1 dc',
  'hikvision-ds-7608ni-i2-8p': '8 rj45 100M, 1 rj45 1G, 2 usb, 1 inlet, PoE 8 at',
  'hikvision-ds-7616ni-i2': '1 rj45 1G, 2 usb, 1 dc',
  'hikvision-ds-7616ni-i2-16p': '16 rj45 100M, 1 rj45 1G, 2 usb, 1 inlet, PoE 16 at',
  'hikvision-ds-7616ni-m2': '2 rj45 1G, 2 usb, 1 dc',
  'hikvision-ds-7608nxi-i2-8p-s': '8 rj45 100M, 1 rj45 1G, 2 usb, 1 inlet, PoE 8 at',
  // Its table says "100 to 240 VAC", but its picture shows a round 12 V socket and no mains inlet.
  'hikvision-ds-7616nxi-i2-s': '2 rj45 1G, 2 usb, 1 dc',
  'hikvision-ds-7616nxi-i2-16p-s': '16 rj45 100M, 1 rj45 1G, 2 usb, 1 inlet, PoE 16 at',
  'hikvision-ds-7732nxi-i4-16p-vpro': '16 rj45 100M, 1 rj45 1G, 1 console, 3 usb, 1 inlet, PoE 16 at',

  'dahua-nvr4104hs-p-4ks2': '4 rj45 any speed, 1 rj45 100M, 2 usb, 1 dc, PoE 4 at',
  // Records eight cameras but powers four.
  'dahua-nvr4108hs-p-4ks2': '4 rj45 any speed, 1 rj45 100M, 2 usb, 1 dc, PoE 4 at',
  'dahua-nvr4104hs-p-4ks2-l': '4 rj45 any speed, 1 rj45 100M, 2 usb, 1 dc, PoE 4 at',
  'dahua-nvr4108hs-8p-4ks2-l': '8 rj45 any speed, 1 rj45 100M, 2 usb, 1 dc, PoE 8 at',
  'dahua-nvr4104hs-p-ei': '5 rj45 100M, 2 usb, 1 dc, PoE 4 at',
  'dahua-nvr4108hs-8p-ei': '8 rj45 100M, 1 rj45 1G, 2 usb, 1 dc, PoE 8 at',
  'dahua-nvr4208-8p-4ks2': '8 rj45 any speed, 1 rj45 1G, 2 usb, 1 inlet, PoE 8 at',
  'dahua-nvr4208-8p-ei': '8 rj45 100M, 1 rj45 1G, 2 usb, 1 inlet, PoE 8 at',
  'dahua-nvr4216-16p-4ks2-l': '16 rj45 any speed, 1 rj45 1G, 1 console, 2 usb, 1 inlet, PoE 16 at',
  'dahua-nvr4216-16p-ei': '16 rj45 100M, 1 rj45 1G, 1 console, 2 usb, 1 inlet, PoE 16 at',
  'dahua-nvr5216-16p-ei': '16 rj45 100M, 1 rj45 1G, 1 console, 2 usb, 1 inlet, PoE 16 at',
  'dahua-nvr5432-16p-ei': '16 rj45 100M, 1 rj45 1G, 1 console, 3 usb, 1 inlet, PoE 16 at',
};
