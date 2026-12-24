// Typed in from Fortinet's datasheets and the 100F quick start guide.
export const COUNTED: Record<string, string> = {
  'fortinet-40f': '4 rj45 1G, 1 rj45 1G wan, 1 console, 1 usb, 1 dc',
  'fortinet-60f': '8 rj45 1G, 2 rj45 1G wan, 1 console, 1 usb, 1 dc',
  // The two WAN jacks and the two slots are the same two ports: "2 x RJ45/SFP shared media WAN ports".
  'fortinet-80f': '8 rj45 1G, 2 rj45 1G wan, 2 sfp 1G wan, 1 console, 1 usb, 2 dc',
  'fortinet-80f-poe': '8 rj45 1G, 2 rj45 1G wan, 2 sfp 1G wan, 1 console, 1 usb, 2 dc, PoE 8 at',
  // Jacks: MGMT, DMZ, 2 WAN, 2 HA, 1 to 12, 17 to 20. Slots 13 to 20, of which 17 to 20 are shared with jacks.
  'fortinet-100f': '19 rj45 1G, 1 rj45 1G management, 2 rj45 1G wan, 8 sfp 1G, 2 sfp 10G, 1 console, 1 usb, 2 inlet',
};
