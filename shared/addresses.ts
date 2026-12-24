// IPv4 arithmetic, and reading what people type as a place to scan. The page and the scanner both use it, so they always agree.
import { count } from './words.ts';

export const MOST_ADDRESSES = 65_536;
const TAKES_A_WHILE = 4096;

const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`^${OCTET}(?:\\.${OCTET}){3}$`);

/** '10.0.0.1' as a number, or null when it is not an IPv4 address. */
export function ipToInt(ip: string): number | null {
  return IPV4.test(ip) ? ip.split('.').reduce((n, part) => n * 256 + Number(part), 0) : null;
}
export const intToIp = (n: number): string => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.');

/** Both ends included. */
export type Range = { from: number; to: number };

type Net = { base: number; bits: number; size: number };

function readCidr(text: string): Net | null {
  const m = /^([\d.]+)\/(\d{1,2})$/.exec(text);
  const ip = m && ipToInt(m[1]);
  if (!m || ip == null || Number(m[2]) > 32) return null;
  const size = 2 ** (32 - Number(m[2]));
  return { base: Math.floor(ip / size) * size, bits: Number(m[2]), size };
}

/** The addresses devices can have. The first and last of a network are reserved, except in the tiny /31 and /32. */
const usable = (n: Net): Range => (n.bits >= 31 ? { from: n.base, to: n.base + n.size - 1 } : { from: n.base + 1, to: n.base + n.size - 2 });

/** The network an address is on: '10.0.0.57' with '255.255.255.0' gives '10.0.0.0/24'. '' when the mask makes no sense. */
export function cidrOf(ip: string, mask: string): string {
  const [address, m] = [ipToInt(ip), ipToInt(mask)];
  if (address == null || m == null) return '';
  const bits = Math.clz32(~m >>> 0);
  if (2 ** 32 - 2 ** (32 - bits) !== m) return '';
  return `${intToIp(readCidr(`${ip}/${bits}`)!.base)}/${bits}`;
}

/** How many devices could be on a network. */
export function sizeOf(cidr: string): number {
  const n = readCidr(cidr);
  if (!n) return 0;
  const r = usable(n);
  return r.to - r.from + 1;
}

export function inCidr(ip: string, cidr: string): boolean {
  const [address, n] = [ipToInt(ip), readCidr(cidr)];
  return address != null && n != null && address >= n.base && address < n.base + n.size;
}

export const maskBits = (cidr: string): number => readCidr(cidr)?.bits ?? 0;

/** The two addresses on a network that belong to no single device: its own number and 'everyone'. */
export function reservedIn(cidr: string): number[] {
  const n = readCidr(cidr);
  return n && n.bits < 31 ? [n.base, n.base + n.size - 1] : [];
}

const OWN = '127.0.0.0/8';
const PRIVATE = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16', '100.64.0.0/10', OWN].map((c) => readCidr(c)!);
const NEVER = ['0.0.0.0/8', '224.0.0.0/3'].map((c) => readCidr(c)!); // 'this network', then groups, reserved and 'everyone'

const touches = (r: Range, n: Net): boolean => r.from < n.base + n.size && r.to >= n.base;
const allPrivate = (r: Range): boolean => PRIVATE.some((n) => r.from >= n.base && r.to < n.base + n.size);

export function isPrivateIp(ip: string): boolean {
  const n = ipToInt(ip);
  return n != null && allPrivate({ from: n, to: n });
}
export const isLoopback = (ip: string): boolean => inCidr(ip, OWN);

type Target = { label: string; range: Range; /** The first address in what was typed, to suggest something near it. */ near: number };
const EXAMPLES = 'Use something like 10.0.0.0/24, 10.0.0.10-50 or 10.0.0.5.';

/** One place, or what to change about it. */
function readTarget(text: string): Target | string {
  const t = text.replace(/\s*[-–—]\s*/g, '-');
  const shown = t.length > 40 ? `${t.slice(0, 40)}…` : t;
  const near = ipToInt(t.split('/')[0]);
  if (near != null && /^[\d.]+\/\d{1,2}$/.test(t)) {
    const n = readCidr(t);
    return n ? { label: `${intToIp(n.base)}/${n.bits}`, range: usable(n), near } : `Farend can’t scan ${shown}. The number after the slash goes up to 32.`;
  }
  const [first, last, extra] = t.split('-');
  const from = ipToInt(first);
  const to = last == null ? from : /^\d{1,3}$/.test(last) ? ipToInt(first.replace(/\d+$/, last)) : ipToInt(last);
  if (from == null || to == null || extra != null) return `Farend can’t scan “${shown}”. ${EXAMPLES}`;
  if (to < from) return `The range ${shown} runs backwards. Put the lower address first.`;
  const end = intToIp(to);
  const sameStart = first.slice(0, first.lastIndexOf('.')) === end.slice(0, end.lastIndexOf('.'));
  return { label: from === to ? first : `${first}-${sameStart ? end.slice(end.lastIndexOf('.') + 1) : end}`, range: { from, to }, near: from };
}

/** Whether two ways of writing a place mean the same one: '10.20.0.7/24' is '10.20.0.0/24'. */
export function samePlace(a: string, b: string): boolean {
  const [x, y] = [readTarget(a), readTarget(b)];
  return typeof x === 'string' || typeof y === 'string' ? a.trim() === b.trim() : x.label === y.label;
}

/** What may be looked at besides private networks. */
export type Allowed = {
  /** Addresses on the internet. */
  public?: boolean;
  /** The inside of the computer that scans. Only for whoever is at that computer: some of what is there trusts anybody who can reach it. */
  own?: boolean;
};

function outOfBounds({ label, range }: Target, allow: Allowed): string {
  if (NEVER.some((n) => touches(range, n))) return `Some of the addresses in ${label} can’t belong to a device. ${EXAMPLES}`;
  if (!allow.own && touches(range, readCidr(OWN)!)) return `${label} is inside the computer Farend runs on, not on your network. ${EXAMPLES}`;
  if (allow.public || allPrivate(range)) return '';
  return `Farend only looks at private networks, such as 192.168.1.0/24, and ${label} is on the public internet. If it really is your own network, start Farend with FAREND_ALLOW_PUBLIC=1.`;
}

function mergeRanges(ranges: Range[]): Range[] {
  const out: Range[] = [];
  for (const r of [...ranges].sort((a, b) => a.from - b.from)) {
    const last = out[out.length - 1];
    if (last && r.from <= last.to + 1) last.to = Math.max(last.to, r.to); else out.push({ ...r });
  }
  return out;
}

export type TargetPlan = {
  /** Lowest first, none overlapping. */
  ranges: Range[];
  /** Different addresses in all of them together. */
  count: number;
  /** What was asked for, tidied and without repeats: '10.0.0.0/24', '10.0.0.10-50', '10.0.0.5'. */
  targets: string[];
  /** Enough addresses that people should expect to wait. */
  big: boolean;
  /** What to change before any of it can be scanned, or ''. Everything above is then about the parts that could be read. */
  problem: string;
};

/** Turns what people typed into addresses. Only the computer that scans knows whether public ones are allowed there. */
export function planTargets(typed: string[], allow: Allowed = {}): TargetPlan {
  const read = typed.flatMap((t) => t.split(/[,;\n]/)).map((t) => t.trim()).filter(Boolean).map(readTarget);
  const list = read.filter((t) => typeof t !== 'string');
  const ranges = mergeRanges(list.map((t) => t.range));
  const total = ranges.reduce((sum, r) => sum + r.to - r.from + 1, 0);
  const tooMany = total > MOST_ADDRESSES
    ? `That is ${count(total, 'address', 'addresses')}. Farend looks at up to ${MOST_ADDRESSES.toLocaleString('en-AU')} at a time, so choose a smaller range, such as ${intToIp(list[0].near & ~255)}/24.` : '';
  const problem = [read.find((t) => typeof t === 'string'), ...list.map((t) => outOfBounds(t, allow)), tooMany].find(Boolean) ?? '';
  return { ranges, count: total, targets: [...new Set(list.map((t) => t.label))], big: total > TAKES_A_WHILE, problem };
}

/** Is this one of the addresses to look at? */
export const inPlan = (ip: string, plan: { ranges: Range[] }): boolean => { const n = ipToInt(ip); return n != null && plan.ranges.some((r) => n >= r.from && n <= r.to); };

/** Does any of it lie on this network? */
export const touchesNetwork = (plan: { ranges: Range[] }, cidr: string): boolean => { const n = readCidr(cidr); return n != null && plan.ranges.some((r) => touches(r, n)); };

export function* addressesIn(plan: { ranges: Range[] }): Generator<number> {
  for (const r of plan.ranges) for (let n = r.from; n <= r.to; n++) yield n;
}
