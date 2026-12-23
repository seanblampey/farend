// Reads what people type as a place to scan, so the page can say how big a job it is before it starts.
// It follows the scanner's own rules (discovery/net/addresses.ts). The scanner checks everything again and has the last word.
import { count } from '../../../../shared/words.ts';

/** More than this and people should expect to wait. */
export const TAKES_A_WHILE = 4096;
/** More than this and the scanner refuses. */
export const MOST_ADDRESSES = 65_536;

const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`^${OCTET}(?:\\.${OCTET}){3}$`);
const EXAMPLES = 'Use something like 10.0.0.0/24, 10.0.0.10-50 or 10.0.0.5.';

/** '10.0.0.1' as a number, or null when it is not an IPv4 address. */
export const ipNumber = (ip: string): number | null => (IPV4.test(ip) ? ip.split('.').reduce((n, part) => n * 256 + Number(part), 0) : null);
const ipText = (n: number): string => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.');

/** Both ends included. */
type Range = { from: number; to: number };
type Place = { target: string; range: Range } | { problem: string };

function readPlace(text: string): Place {
  const t = text.replace(/\s*[-–—]\s*/g, '-');
  const shown = t.length > 40 ? `${t.slice(0, 40)}…` : t;
  const [, ip, bitsText] = /^([\d.]+)\/(\d{1,2})$/.exec(t) ?? [];
  const inside = ip ? ipNumber(ip) : null;
  if (inside !== null) {
    const bits = Number(bitsText);
    if (bits > 32) return { problem: `Farend can’t scan ${shown}. The number after the slash goes up to 32.` };
    const size = 2 ** (32 - bits);
    const base = Math.floor(inside / size) * size;
    // The first and last address of a network belong to nobody, except in the tiny /31 and /32.
    return { target: `${ipText(base)}/${bits}`, range: bits >= 31 ? { from: base, to: base + size - 1 } : { from: base + 1, to: base + size - 2 } };
  }
  const [first, last, extra] = t.split('-');
  const from = ipNumber(first);
  const to = last === undefined ? from : ipNumber(/^\d{1,3}$/.test(last) ? first.replace(/\d+$/, last) : last);
  if (from === null || to === null || extra !== undefined) return { problem: `Farend can’t scan “${shown}”. ${EXAMPLES}` };
  if (to < from) return { problem: `The range ${shown} runs backwards. Put the lower address first.` };
  const end = ipText(to);
  const [start] = /^.+\./.exec(end)!;
  return { target: from === to ? first : `${first}-${first.startsWith(start) ? end.slice(start.length) : end}`, range: { from, to } };
}

/** How many different addresses there are, however much the ranges overlap. */
function total(ranges: Range[]): number {
  let sum = 0;
  let end = -1;
  for (const r of [...ranges].sort((a, b) => a.from - b.from)) {
    if (r.to <= end) continue;
    sum += r.to - Math.max(r.from, end + 1) + 1;
    end = r.to;
  }
  return sum;
}

export type Plan = {
  /** What to ask the scanner for, tidied and without repeats. */
  targets: string[];
  /** Different addresses in all of them together. */
  count: number;
  /** What to change before it can be scanned, or ''. */
  problem: string;
};

const pieces = (typed: string): string[] => typed.split(/[,;\n]/).map((t) => t.trim()).filter(Boolean);

/** The networks ticked and whatever was typed, as one job. */
export function planScan(ticked: string[], typed: string): Plan {
  const places = [...ticked, ...pieces(typed)].map(readPlace);
  const good = places.filter((p) => 'target' in p);
  const targets = [...new Set(good.map((p) => p.target))];
  const addresses = total(good.map((p) => p.range));
  const wrong = places.find((p) => 'problem' in p);
  const problem = wrong ? wrong.problem
    : addresses > MOST_ADDRESSES ? `That is ${count(addresses, 'address', 'addresses')}. Farend looks at up to ${MOST_ADDRESSES.toLocaleString('en-AU')} at a time, so choose a smaller range, such as ${ipText(Math.min(...good.map((p) => p.range.from)) & ~255)}/24.`
      : '';
  return { targets, count: addresses, problem };
}

/** How many devices could be at a place. 0 when it can't be read. */
export const addressesAt = (target: string): number => { const p = readPlace(target); return 'range' in p ? total([p.range]) : 0; };

/** Whether two ways of writing a place mean the same one: '10.20.0.7/24' is '10.20.0.0/24'. */
export const samePlace = (a: string, b: string): boolean => { const [x, y] = [readPlace(a), readPlace(b)]; return 'target' in x && 'target' in y ? x.target === y.target : a.trim() === b.trim(); };
