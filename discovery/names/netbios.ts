// NetBIOS, the old Windows way of saying who you are. Windows, Samba and many printers still answer it.
import { type Clue, clue } from './clues.ts';
import { decode } from './text.ts';

/** 'What names do you go by?' The name asked for is '*', which means all of them. */
export const NETBIOS_QUESTION: Buffer = Buffer.concat([
  Buffer.from([0x46, 0x61, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0x20]), Buffer.from(`CK${'A'.repeat(30)}`), Buffer.from([0, 0, 0x21, 0, 1]),
]);

const STATUS = 0x21;
const COMPUTER = 0x00;
const FILES = 0x20;
const DOMAIN_CONTROLLERS = 0x1c;

export function readNetbios(ip: string, buf: Buffer): Clue | null {
  if (buf.length < 57 || !(buf[2] & 0x80)) return null;
  let at = 12;
  while (at < buf.length && buf[at] !== 0 && buf[at] < 0xc0) at += buf[at] + 1;
  at += buf[at] >= 0xc0 ? 2 : 1;
  if (at + 11 > buf.length || buf.readUInt16BE(at) !== STATUS) return null;
  at += 10;
  const names: { name: string; use: number; group: boolean }[] = [];
  let left = buf[at++];
  for (; left > 0 && at + 18 <= buf.length; left--, at += 18) {
    names.push({ name: decode(buf.subarray(at, at + 15)).replace(/[\s\0]+$/, ''), use: buf[at + 15], group: (buf[at + 16] & 0x80) !== 0 });
  }
  if (!names.length) return null;
  const offers = [
    ...(names.some((n) => n.use === FILES && !n.group) ? ['netbios:files'] : []),
    ...(names.some((n) => n.use === DOMAIN_CONTROLLERS && n.group) ? ['netbios:domain-controller'] : []),
    'netbios:computer',
  ];
  const mac = left === 0 && at + 6 <= buf.length ? [...buf.subarray(at, at + 6)].map((b) => b.toString(16).padStart(2, '0')).join(':') : '';
  return clue(ip, 'netbios', { name: names.find((n) => n.use === COMPUTER && !n.group)?.name, mac, offers });
}
