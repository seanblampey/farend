// What a hardware address gives away on its own. Addresses here are always lower case with colons.

/** Virtual machines and containers: made-up addresses that stay the same, unlike a phone's. */
const VIRTUAL = /^(52:54:00|02:42):/;

/** Invented by the device rather than given out by its maker. Phones and laptops do this for privacy, and may change it. */
export const isPrivateMac = (mac: string): boolean => /^.[26ae]:/.test(mac) && !VIRTUAL.test(mac);

/** 'Everyone' and multicast addresses, which never belong to one device. */
export const isGroupMac = (mac: string): boolean => /^.[13579bdf]:/.test(mac);

/** From the same maker's block, give or take the 'made up' bit. One device's own hardware addresses nearly always are. */
export const sameBlock = (a: string, b: string): boolean => a.slice(2, 8) === b.slice(2, 8) && (Number.parseInt(a.slice(0, 2), 16) | 2) === (Number.parseInt(b.slice(0, 2), 16) | 2);

/** Two or more routers can share one address so that a spare can take over. The address itself says so. */
export function sharedBy(mac: string): '' | 'VRRP' | 'HSRP' | 'GLBP' {
  if (/^00:00:5e:00:0[12]:/.test(mac)) return 'VRRP';
  if (/^00:00:0c:(07:ac|9f:f.):/.test(mac) || /^00:05:73:a0:0.:/.test(mac)) return 'HSRP';
  return mac.startsWith('00:07:b4:00:') ? 'GLBP' : '';
}
