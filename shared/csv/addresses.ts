// Addresses the way people and programs write them in a cell.
import { tidyMac } from '../make.ts';
import { Ip } from '../schema.ts';

const V4 = /^\d{1,3}(\.\d{1,3}){3}$/;
/** Without the web address, the port or the size of the network around it: '10.20.0.5' out of 'https://10.20.0.5:8443/' and '10.20.0.5/24'. */
const alone = (s: string): string => s.replace(/^https?:\/\//i, '').replace(/^\[|\]?(\/.*)?$/g, '').replace(/^(\d+(?:\.\d+){3}):\d+$/, '$1').replace(/%.*$/, '');

/** Every IP address in a cell, IPv4 first. Anything that only looks like one is left out. */
export function ipsIn(cell: string): string[] {
  if (!/[.:]/.test(cell)) return [];
  const all = cell.split(/[\s,;|()]+/).map(alone).flatMap((s) => (V4.test(s) || s.includes(':') ? Ip.safeParse(s).data || [] : []));
  return [...new Set(all.filter((ip) => ip !== '0.0.0.0' && ip !== '::'))].sort((a, b) => Number(b.includes('.')) - Number(a.includes('.')));
}
export const readIp = (cell: string): string => ipsIn(cell)[0] ?? '';

/** A hardware address, or ''. Routers show a row of noughts for something that never answered. */
export function readMac(cell: string): string {
  const mac = tidyMac(cell) || cell.split(/[\s,;|()]+/).map(tidyMac).find(Boolean) || '';
  return /^(00(:00){5}|ff(:ff){5})$/.test(mac) ? '' : mac;
}
