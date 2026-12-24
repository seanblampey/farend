// Makes sense of what devices send. Everything that comes from the network passes through here before it is kept.
import { tidyMac } from '../../shared/make.ts';
import type { Value } from './session.ts';

const strictUtf8 = new TextDecoder('utf-8', { fatal: true });
const windows1252 = new TextDecoder('windows-1252');

function decode(b: Buffer): string {
  // Every second byte empty means it was written as UTF-16, which a few Windows-based devices do.
  if (b.length >= 4 && b.length % 2 === 0) {
    const zeros = (from: number): boolean => b.every((x, i) => i % 2 !== from || x === 0);
    if (zeros(1)) return b.toString('utf16le');
    if (zeros(0)) return Buffer.from(b).swap16().toString('utf16le');
  }
  try { return strictUtf8.decode(b); } catch { return windows1252.decode(b); }
}

/** Words that are safe to keep and show: one line, no control characters or invisible direction marks, not too long. */
export function tidyText(text: string, most = 200): string {
  const line = text.slice(0, 4 * most).replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').replace(/[\p{Cf}\p{Cs}\p{Co}\ufffd]/gu, '').trim();
  return line.length > most ? line.slice(0, most).trimEnd() : line;
}

export function asText(value: Value | undefined, most = 200): string {
  if (value === undefined) return '';
  if (typeof value !== 'object') return tidyText(String(value), most);
  const end = value.length >= 4 && value[1] === 0 ? -1 : value.indexOf(0); // padded with nothing, as C programs do
  return tidyText(decode(end < 0 ? value : value.subarray(0, end)), most);
}

export function asNumber(value: Value | undefined): number | null {
  if (typeof value === 'number') return value;
  const n = Number(asText(value) || 'none');
  return Number.isFinite(n) ? n : null;
}

const hex = (bytes: Iterable<number>): string => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(':');

/** A hardware address from six raw bytes, or from the same thing written out. '' when it is neither, or is all zeros. */
export function asMac(value: Value | undefined): string {
  const mac = Buffer.isBuffer(value) && value.length === 6 ? hex(value) : tidyMac(asText(value));
  return mac === '00:00:00:00:00:00' || mac === 'ff:ff:ff:ff:ff:ff' ? '' : mac;
}

/** The last six numbers of a row's address, where tables of learned addresses keep the hardware address. */
export function macOfRow(row: string): string {
  const parts = row.split('.').slice(-6).map(Number);
  return parts.length === 6 && parts.every((n) => n >= 0 && n <= 255) ? asMac(Buffer.from(parts)) : '';
}

/** An IP address from its raw bytes. '' for anything that isn't 4 or 16 long, or is nobody's address. */
export function ipOfBytes(bytes: Uint8Array): string {
  if (bytes.length === 4) return bytes.every((b) => b === 0) ? '' : bytes.join('.');
  if (bytes.length !== 16 || bytes.every((b) => b === 0)) return '';
  const groups = Array.from({ length: 8 }, (_, i) => ((bytes[i * 2] << 8) | bytes[i * 2 + 1]).toString(16));
  return new URL(`http://[${groups.join(':')}]`).hostname.slice(1, -1); // the shortest way to write it
}

/** Reads a map of ports, 8 to each byte with the first port in the highest bit. Nothing has more ports than fit in this much of it. */
export function portsInMap(value: Value | undefined, bytes = 1024): number[] {
  if (!Buffer.isBuffer(value)) return [];
  const out: number[] = [];
  value.subarray(0, bytes).forEach((byte, i) => { for (let bit = 0; bit < 8; bit++) if (byte & (0x80 >> bit)) out.push(i * 8 + bit + 1); });
  return out;
}
