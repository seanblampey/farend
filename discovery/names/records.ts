// Reads DNS answers from devices that may get them wrong. A bad record never spoils the good ones before it, and no
// packet, however hostile, takes more than a moment.
import packet from 'dns-packet';
import { decode } from './text.ts';

/** dns-packet follows shortened names safely. Its types leave this part out. */
type NameReader = { (buf: Buffer, at: number): string; bytes: number };
const readName = (packet as unknown as { name: { decode: NameReader } }).name.decode;

export type Rec =
  | { type: 'A'; name: string; ip: string }
  | { type: 'PTR'; name: string; to: string }
  | { type: 'SRV'; name: string; to: string; port: number }
  /** 'key=value' pairs, with lower-case keys. */
  | { type: 'TXT'; name: string; text: Map<string, string> };

const MOST_RECORDS = 400;
const MOST_TEXTS = 64;
/** Bytes that a device may use to say what it can do. The longest real ones, from printers, take about 1,300. */
const MOST_TEXT = 4096;

function readTexts(data: Buffer): Map<string, string> {
  const text = new Map<string, string>();
  for (let at = 0; at < Math.min(data.length, MOST_TEXT) && text.size < MOST_TEXTS;) {
    const end = at + 1 + data[at];
    const pair = decode(data.subarray(at + 1, end));
    const cut = pair.indexOf('=');
    const key = (cut < 0 ? pair : pair.slice(0, cut)).toLowerCase();
    if (key && !text.has(key)) text.set(key, cut < 0 ? '' : pair.slice(cut + 1)); // the first one counts
    at = end;
  }
  return text;
}

/** Everything useful in an answer. Questions and broken packets give nothing. */
export function readRecords(buf: Buffer): Rec[] {
  const out: Rec[] = [];
  if (buf.length < 12 || !(buf[2] & 0x80)) return out;
  try {
    let at = 12;
    for (let i = Math.min(buf.readUInt16BE(4), MOST_RECORDS); i > 0; i--) { readName(buf, at); at += readName.bytes + 4; }
    const count = buf.readUInt16BE(6) + buf.readUInt16BE(8) + buf.readUInt16BE(10);
    for (let i = Math.min(count, MOST_RECORDS); i > 0; i--) {
      const name = readName(buf, at);
      at += readName.bytes;
      const type = buf.readUInt16BE(at);
      const start = at + 10;
      const end = start + buf.readUInt16BE(at + 8);
      if (end > buf.length) break;
      const data = buf.subarray(start, end);
      if (type === 1 && data.length === 4) out.push({ type: 'A', name, ip: data.join('.') });
      else if (type === 12 && data.length) out.push({ type: 'PTR', name, to: readName(buf, start) });
      else if (type === 16) out.push({ type: 'TXT', name, text: readTexts(data) });
      else if (type === 33 && data.length > 6) out.push({ type: 'SRV', name, to: readName(buf, start + 6), port: data.readUInt16BE(4) });
      at = end;
    }
  } catch { /* keep what was good */ }
  return out;
}

export type Question = { name: string; type: 'PTR' | 'SRV' | 'TXT' | 'A' };
/** One packet holding a few questions. */
export const askDns = (questions: Question[]): Buffer => packet.encode({ type: 'query', id: 0, flags: 0, questions });

/** '10.0.0.5' to '5.0.0.10.in-addr.arpa'. */
export const reverseName = (ip: string): string => `${ip.split('.').reverse().join('.')}.in-addr.arpa`;
