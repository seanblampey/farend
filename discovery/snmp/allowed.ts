// Farend only talks to private networks, unless the person running it says otherwise.
import { BlockList, isIP } from 'node:net';

const PRIVATE = new BlockList();
for (const [net, bits] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16], ['100.64.0.0', 10], ['127.0.0.0', 8]] as const) PRIVATE.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['fc00::', 7], ['fe80::', 10], ['::1', 128]] as const) PRIVATE.addSubnet(net, bits, 'ipv6');

const publicToo = (): boolean => /^(1|true|yes|on)$/i.test((process.env.FAREND_ALLOW_PUBLIC ?? '').trim());

/** Takes an address, not a name. */
export function mayAsk(ip: string): boolean {
  const kind = isIP(ip.split('%')[0]);
  return kind !== 0 && (publicToo() || PRIVATE.check(ip.split('%')[0], kind === 6 ? 'ipv6' : 'ipv4'));
}

export const TOO_FAR = 'That address is out on the internet. Farend only talks to private networks unless it is started with FAREND_ALLOW_PUBLIC=1.';
