// Works out whether a scan covered an address, so silence only counts as silence when somebody asked.
import { plainIp } from './names.ts';

type Address = { six: boolean; n: bigint };

function read(text: string): Address | null {
  const s = plainIp(text);
  if (!s) return null;
  if (s.includes('.')) return s.includes(':') ? null : { six: false, n: s.split('.').reduce((n, part) => n * 256n + BigInt(part), 0n) };
  return { six: true, n: s.split(':').reduce((n, part) => n * 65536n + BigInt(`0x${part}`), 0n) };
}

type Range = { six: boolean; from: bigint; to: bigint };

/** '10.0.0.0/24', '10.0.0.10-50', '10.0.0.10-10.0.0.50' or '10.0.0.5'. */
function readTarget(target: string): Range | null {
  const [first, bits] = target.split('/');
  if (bits !== undefined) {
    const a = read(first);
    const size = a?.six ? 128 : 32;
    if (!a || !/^\d{1,3}$/.test(bits.trim()) || Number(bits) > size) return null;
    const block = 1n << BigInt(size - Number(bits));
    const from = a.n - (a.n % block);
    return { six: a.six, from, to: from + block - 1n };
  }
  const [low, high] = target.split('-').map((s) => s.trim());
  const from = read(low);
  if (!from) return null;
  if (high === undefined) return { six: from.six, from: from.n, to: from.n };
  const to = read(/^\d{1,3}$/.test(high) ? low.replace(/\d+$/, high) : high);
  return to && to.six === from.six ? { six: from.six, from: from.n, to: to.n } : null;
}

/** Tells whether an address is inside any of the places a scan was asked to look. */
export function covering(targets: string[]): (ip: string) => boolean {
  const ranges = targets.map(readTarget).filter((r) => r !== null);
  return (ip) => {
    const a = read(ip);
    return a !== null && ranges.some((r) => r.six === a.six && a.n >= r.from && a.n <= r.to);
  };
}
