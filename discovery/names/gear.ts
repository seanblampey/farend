// How Ubiquiti and MikroTik equipment introduces itself. Both send a list of numbered facts, each with its length.
import { type Clue, clue } from './clues.ts';
import { decode } from './text.ts';

const MOST_FACTS = 200;

/** Numbered facts until the packet ends or stops making sense. */
function facts(buf: Buffer, start: number, wideNumbers: boolean): Map<number, Buffer> {
  const out = new Map<number, Buffer>();
  const head = wideNumbers ? 4 : 3;
  for (let at = start; at + head <= buf.length && out.size < MOST_FACTS;) {
    const number = wideNumbers ? buf.readUInt16BE(at) : buf[at];
    const end = at + head + buf.readUInt16BE(at + head - 2);
    if (end > buf.length) break;
    if (!out.has(number)) out.set(number, buf.subarray(at + head, end));
    at = end;
  }
  return out;
}
const mac = (b?: Buffer): string => (b && b.length >= 6 ? [...b.subarray(0, 6)].map((x) => x.toString(16).padStart(2, '0')).join(':') : '');
const words = (b?: Buffer): string => (b ? decode(b).replace(/\0.*$/s, '') : '');

/** Older equipment only knows the first question, newer only the second. */
export const UBIQUITI_QUESTIONS: Buffer[] = [Buffer.from([1, 0, 0, 0]), Buffer.from([2, 8, 0, 0])];

export function readUbiquiti(ip: string, buf: Buffer): Clue | null {
  if (buf.length < 8 || (buf[0] !== 1 && buf[0] !== 2) || buf.readUInt16BE(2) > buf.length - 4) return null;
  const f = facts(buf.subarray(0, 4 + buf.readUInt16BE(2)), 4, false);
  const model = words(f.get(21)) || words(f.get(20)) || words(f.get(12));
  const version = words(f.get(22)) || /v\d+\.\d+(\.\d+)?/.exec(words(f.get(3)))?.[0] || '';
  const name = words(f.get(11));
  const address = mac(f.get(2)) || mac(f.get(1));
  if (!model && !name && !address) return null;
  return clue(ip, 'ubnt', { name, model, maker: 'Ubiquiti', mac: address, system: version && `Firmware ${version.replace(/^v/, '')}`, offers: ['ubnt'], said: [words(f.get(12)), words(f.get(3))] });
}

/** Four empty bytes ask every MikroTik to say hello now rather than within the minute. */
export const MIKROTIK_QUESTION: Buffer = Buffer.alloc(4);

export function readMikrotik(ip: string, buf: Buffer): Clue | null {
  if (buf.length < 14) return null;
  const f = facts(buf, 4, true);
  const [name, version, platform, board] = [5, 7, 8, 12].map((n) => words(f.get(n)));
  const address = mac(f.get(1));
  if (!address || !(name || platform || board)) return null;
  return clue(ip, 'mndp', { name, model: board, maker: platform || 'MikroTik', mac: address, system: version && `RouterOS ${version}`, offers: ['mndp'] });
}
