// Typed in from nbn's own fact sheet for the fibre connection box, pages 5 and 6: the pictures of each box from below.
// It gives no speeds. Those come from nbn's Ethernet product technical specification of 1 December 2026, section 3.2.1 (2.5GBASE-T on both boxes),
// and section 13.3 of the product description (the one-port box is on GPON, 2.5G down the fibre; the four-port one can be on XGS-PON, 10G).
export const COUNTED: Record<string, string> = {
  'nbn-fibre-box-1-port': '1 rj45 2.5G, 1 fiber 2.5G wan, 1 dc',
  'nbn-fibre-box-4-port': '4 rj45 any speed, 1 fiber 10G wan, 1 dc', // one is a '10GE UNI-D port' and three go at 2.5G, but it never says which is which
};
