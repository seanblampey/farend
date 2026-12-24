// Typed in from Ubiquiti's own tech specs page for each switch: its port table for speeds and PoE, its front and back pictures for the rest.
// The US-16-150W has no such page any more, so it comes from its quick start guide, pages 5 to 8.
// The second way in for power counts as a dc here: 'USP Connect' takes a lead from a UniFi backup power unit, not a plug pack.
export const COUNTED: Record<string, string> = {
  'ubnt-usw-flex-mini': '5 rj45 1G, 1 dc',
  'ubnt-usw-flex': '5 rj45 1G, PoE 4 at', // powered over port 1 and no other way
  'ubnt-usw-flex-2-5g-5': '5 rj45 2.5G, 1 dc',
  'ubnt-usw-flex-2-5g-8': '8 rj45 2.5G, 1 rj45 10G, 1 sfp 10G, 1 dc', // jack 9 and the slot share a number
  'ubnt-usw-flex-2-5g-8-poe': '8 rj45 2.5G, 1 rj45 10G, 1 sfp 10G, 1 dc, PoE 8 bt',
  'ubnt-usw-flex-xg': '1 rj45 1G, 4 rj45 10G, 1 dc',
  'ubnt-usw-lite-8-poe': '8 rj45 1G, 1 dc, PoE 4 at',
  'ubnt-usw-lite-16-poe': '16 rj45 1G, 1 inlet, PoE 8 at',
  'ubnt-usw-ultra': '8 rj45 1G, 1 dc, PoE 7 at',
  'ubnt-usw-ultra-60w': '8 rj45 1G, 1 dc, PoE 7 at',
  'ubnt-usw-ultra-210w': '8 rj45 1G, 1 dc, PoE 7 at',
  'ubnt-usw-pro-8-poe': '8 rj45 1G, 2 sfp 10G, 1 inlet, PoE 6 at 2 bt',
  'ubnt-usw-enterprise-8-poe': '8 rj45 2.5G, 2 sfp 10G, 1 inlet, PoE 8 at',
  'ubnt-usw-pro-max-16': '12 rj45 1G, 4 rj45 2.5G, 2 sfp 10G, 1 dc',
  'ubnt-usw-pro-max-16-poe': '12 rj45 1G, 4 rj45 2.5G, 2 sfp 10G, 1 dc, PoE 12 at 4 bt',
  'ubnt-usw-pro-xg-8-poe': '8 rj45 10G, 2 sfp 10G, 1 dc, PoE 8 bt',
  'ubnt-usw-industrial': '10 rj45 1G, 1 inlet, PoE 8 bt',
  'ubnt-usw-16-poe': '16 rj45 1G, 2 sfp 1G, 1 inlet, PoE 8 at',

  'ubnt-usw-24': '24 rj45 1G, 2 sfp 1G, 1 inlet',
  'ubnt-usw-24-poe': '24 rj45 1G, 2 sfp 1G, 1 inlet, PoE 16 at',
  'ubnt-usw-48': '48 rj45 1G, 4 sfp 1G, 1 inlet',
  'ubnt-usw-48-poe': '48 rj45 1G, 4 sfp 1G, 1 inlet, PoE 32 at',
  'ubnt-usw-pro-24': '24 rj45 1G, 2 sfp 10G, 1 inlet, 1 dc',
  'ubnt-usw-pro-24-poe': '24 rj45 1G, 2 sfp 10G, 1 inlet, 1 dc, PoE 16 at 8 bt',
  'ubnt-usw-pro-48': '48 rj45 1G, 4 sfp 10G, 1 inlet, 1 dc',
  'ubnt-usw-pro-48-poe': '48 rj45 1G, 4 sfp 10G, 1 inlet, 1 dc, PoE 40 at 8 bt',
  'ubnt-usw-pro-max-24': '16 rj45 1G, 8 rj45 2.5G, 2 sfp 10G, 1 inlet, 1 dc',
  'ubnt-usw-pro-max-24-poe': '16 rj45 1G, 8 rj45 2.5G, 2 sfp 10G, 1 inlet, 1 dc, PoE 8 at 16 bt',
  'ubnt-usw-pro-max-48': '32 rj45 1G, 16 rj45 2.5G, 4 sfp 10G, 1 inlet, 1 dc',
  'ubnt-usw-pro-max-48-poe': '32 rj45 1G, 16 rj45 2.5G, 4 sfp 10G, 1 inlet, 1 dc, PoE 32 at 16 bt',
  'ubnt-usw-pro-hd-24': '22 rj45 2.5G, 2 rj45 10G, 4 sfp 10G, 1 inlet, 1 dc',
  'ubnt-usw-pro-hd-24-poe': '22 rj45 2.5G, 2 rj45 10G, 4 sfp 10G, 1 inlet, 1 dc, PoE 24 bt',
  'ubnt-usw-pro-xg-10-poe': '10 rj45 10G, 2 sfp 10G, 1 inlet, 1 dc, PoE 10 bt',
  'ubnt-usw-pro-xg-24': '8 rj45 2.5G, 16 rj45 10G, 2 sfp 25G, 1 inlet, 1 dc',
  'ubnt-usw-pro-xg-24-poe': '8 rj45 2.5G, 16 rj45 10G, 2 sfp 25G, 1 inlet, 1 dc, PoE 24 bt',
  'ubnt-usw-pro-xg-48': '16 rj45 2.5G, 32 rj45 10G, 4 sfp 25G, 1 inlet, 1 dc',
  'ubnt-usw-pro-xg-48-poe': '16 rj45 2.5G, 32 rj45 10G, 4 sfp 25G, 1 inlet, 1 dc, PoE 48 bt',
  'ubnt-usw-enterprise-24-poe': '12 rj45 1G, 12 rj45 2.5G, 2 sfp 10G, 1 inlet, 1 dc, PoE 24 at',
  'ubnt-usw-enterprise-48-poe': '48 rj45 2.5G, 4 sfp 10G, 1 inlet, 1 dc, PoE 48 at',
  'ubnt-usw-aggregation': '8 sfp 10G, 1 inlet',
  'ubnt-usw-pro-aggregation': '28 sfp 10G, 4 sfp 25G, 1 inlet, 1 dc',
  'ubnt-usw-pro-xg-aggregation': '32 sfp 25G, 1 inlet, 1 dc',

  'ubnt-us-8': '8 rj45 1G, 1 dc, PoE 1 af', // passes 12 W on from port 1 to port 8
  'ubnt-us-8-60w': '8 rj45 1G, 1 dc, PoE 4 af',
  'ubnt-us-8-150w': '8 rj45 1G, 2 sfp 1G, 1 inlet, PoE 8 at',
  'ubnt-us-16-150w': '16 rj45 1G, 2 sfp 1G, 1 console, 1 inlet, PoE 16 at',
  'ubnt-us-24': '24 rj45 1G, 2 sfp 1G, 1 console, 1 inlet, 1 dc', // a round 25 V socket beside the mains
  'ubnt-us-24-250w': '24 rj45 1G, 2 sfp 1G, 1 console, 1 inlet, PoE 24 at',
  'ubnt-us-24-500w': '24 rj45 1G, 2 sfp 1G, 1 console, 1 inlet, PoE 24 at',
  'ubnt-us-48': '48 rj45 1G, 2 sfp 1G, 2 sfp 10G, 1 console, 1 inlet, 1 dc',
  'ubnt-us-48-500w': '48 rj45 1G, 2 sfp 1G, 2 sfp 10G, 1 console, 1 inlet, PoE 48 at',
  'ubnt-us-48-750w': '48 rj45 1G, 2 sfp 1G, 2 sfp 10G, 1 console, 1 inlet, PoE 48 at',
};
