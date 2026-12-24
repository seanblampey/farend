// Small questions about network addresses: is it this computer, is it nearby, is it out on the internet?
import { BlockList, SocketAddress, isIP } from 'node:net';

function ranges(list: string[]): BlockList {
  const out = new BlockList();
  for (const entry of list) {
    const [address, bits] = entry.split('/');
    out.addSubnet(address, Number(bits), isIP(address) === 6 ? 'ipv6' : 'ipv4');
  }
  return out;
}

const THIS_COMPUTER = ranges(['127.0.0.0/8', '::1/128']);
const NEARBY = ranges(['127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16', '100.64.0.0/10', '::1/128', 'fc00::/7', 'fe80::/10']);

/** One way to write each address: '::ffff:10.0.0.5' and '::FFFF:A00:5' are longer ways to write '10.0.0.5', and 'fe80::1%eth0' names an adapter we don't need. */
export function tidyAddress(address: string | undefined): string {
  const plain = (address ?? '').replace(/%.*$/, '');
  if (isIP(plain) !== 6) return plain;
  return new SocketAddress({ address: plain, family: 'ipv6' }).address.replace(/^::ffff:(?=\d+\.)/, '');
}

/** Some web servers pass visitors on as '198.51.100.9:51234' or '[2001:db8::9]:51234', with another port for every connection. */
const withoutPort = (address = ''): string => (isIP(address) ? address : address.replace(/:\d+$/, '').replace(/^\[(.*)\]$/, '$1'));

const isIn = (list: BlockList, address: string | undefined): boolean => {
  const a = tidyAddress(address);
  const kind = isIP(a);
  return kind !== 0 && list.check(a, kind === 6 ? 'ipv6' : 'ipv4');
};

/** Strict, because it lets people set Farend up without the code. The addresses a computer has for itself never name an adapter, so one with a '%' is something else. */
export const isThisComputer = (address: string | undefined): boolean => !address?.includes('%') && isIn(THIS_COMPUTER, address);
export const isNearby = (address: string | undefined): boolean => isIn(NEARBY, address);
/** True only for a number out on the internet. A name such as 'unifi.example.com' could be either, so it says no. */
export const isPublicAddress = (address: string): boolean => isIP(tidyAddress(address)) !== 0 && !isNearby(address);

/** Does a list of addresses and ranges, such as ['10.0.0.5', '172.18.0.0/16'], include this one? Throws when the list makes no sense. */
export function matcher(list: string[]): (address: string | undefined) => boolean {
  const known = ranges(list.map((x) => {
    const [address, bits] = x.split('/');
    const kind = isIP(address);
    const most = kind === 6 ? 128 : 32;
    if (!kind || (bits !== undefined && !(/^\d+$/.test(bits) && Number(bits) <= most))) throw new Error(`Not an address or a range: ${x}`);
    return `${address}/${bits ?? most}`;
  }));
  return (address) => isIn(known, withoutPort(address));
}

/** People on one IPv6 network can use billions of addresses, so tries are counted for the whole network. Anything that isn't an address counts as one and the same caller. */
export function countAs(address: string | undefined, bits: 48 | 64 = 64): string {
  const a = tidyAddress(withoutPort(address));
  if (isIP(a) !== 6) return isIP(a) ? a : '';
  const [head, tail = ''] = a.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const all = a.includes('::') ? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right] : left;
  return `${all.slice(0, bits / 16).join(':')}::/${bits}`;
}

/** Splits 'nas.local:4870', '10.0.0.5' or '[::1]:4870' into the name and nothing else. Lower case, no brackets. Anything odder stays whole, so it matches nothing. */
export const hostName = (host: string): string => host.replace(/^(?:\[([^\]:]*:[^\]]*)\]|([^:]*))(?::\d+)?$/, '$1$2').toLowerCase();

/** Is this what someone types to reach the computer they are sitting at? */
export function isLocalName(host: string): boolean {
  const name = hostName(host);
  return /^([\w-]+\.)*localhost$/.test(name) || isThisComputer(name);
}
