// Reading the files inside a zip, which is what .xlsx and .ods both are. They come from strangers, so nothing in them is taken on trust.
import { BookError, damaged } from './trouble.ts';

/** Everything that may come out of one file, however small it is. A sheet with a million cells is about 60 MB. */
const MOST_OUT = 200_000_000;
const MOST_FILES = 20_000;
const END = 0x06054b50;
const END_64 = 0x06064b50;
const FIND_END_64 = 0x07064b50;
const ENTRY = 0x02014b50;
const LOCAL = 0x04034b50;

type Entry = { at: number; packed: number; size: number; crc: number; method: number; locked: boolean };
export type Zip = {
  has: (name: string) => boolean;
  names: () => string[];
  /** What is in a file, or null when it isn't there. Throws when it is damaged. */
  read: (name: string) => Promise<Uint8Array | null>;
};

/** Names are compared without capitals, and some programs start them with a slash. */
const plainName = (s: string): string => s.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();

let table: Uint32Array | null = null;
function crcOf(bytes: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Unpacks a piece at a time, and stops as soon as more comes out than was promised. */
async function unpack(packed: Uint8Array, size: number): Promise<Uint8Array> {
  const out = new Uint8Array(size);
  const reader = new Blob([packed as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) { reader.cancel().catch(() => {}); throw damaged(); }
    out.set(value, at);
    at += value.length;
  }
  if (at !== size) throw damaged();
  return out;
}

/** The list of files is at the end, so that is where reading starts. */
export function openZip(bytes: Uint8Array): Zip {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fits = (at: number, length: number): boolean => Number.isSafeInteger(at) && at >= 0 && at + length <= bytes.length;
  const u16 = (at: number): number => { if (!fits(at, 2)) throw damaged(); return view.getUint16(at, true); };
  const u32 = (at: number): number => { if (!fits(at, 4)) throw damaged(); return view.getUint32(at, true); };
  const u64 = (at: number): number => { if (!fits(at, 8)) throw damaged(); const n = Number(view.getBigUint64(at, true)); if (!Number.isSafeInteger(n)) throw damaged(); return n; };

  let end = bytes.length - 22;
  const last = Math.max(0, end - 0xffff);
  while (end >= last && !(u32(end) === END && end + 22 + u16(end + 20) <= bytes.length)) end--;
  if (end < last) throw damaged();
  let [count, length, start] = [u16(end + 10), u32(end + 12), u32(end + 16)];
  let finish = end;
  if (count === 0xffff || length === 0xffffffff || start === 0xffffffff) {
    if (end < 20 || u32(end - 20) !== FIND_END_64) throw damaged();
    finish = u64(end - 12);
    // It comes right before that, wherever it says it is when there is something in front of the zip.
    if (!fits(finish, 56) || u32(finish) !== END_64) finish = end - 76;
    if (u32(finish) !== END_64) throw damaged();
    [count, length, start] = [u64(finish + 32), u64(finish + 40), u64(finish + 48)];
  }
  if (count > MOST_FILES || !fits(start, length)) throw damaged();
  // With something else in front of the zip, every place in it is out by that much.
  const shift = finish - length - start;
  if (shift < 0 || (count > 0 && u32(start + shift) !== ENTRY)) throw damaged();

  const files = new Map<string, Entry>();
  const names: string[] = [];
  let at = start + shift;
  for (let i = 0; i < count; i++) {
    if (!fits(at, 46) || u32(at) !== ENTRY) throw damaged();
    const [nameLength, extra, comment] = [u16(at + 28), u16(at + 30), u16(at + 32)];
    if (!fits(at + 46, nameLength + extra + comment)) throw damaged();
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    let [packed, size, place] = [u32(at + 20), u32(at + 24), u32(at + 42)];
    // The big numbers, for whichever of the three didn't fit.
    for (let x = at + 46 + nameLength; x + 4 <= at + 46 + nameLength + extra; x += 4 + u16(x + 2)) {
      if (u16(x) !== 1) continue;
      let y = x + 4;
      if (size === 0xffffffff) { size = u64(y); y += 8; }
      if (packed === 0xffffffff) { packed = u64(y); y += 8; }
      if (place === 0xffffffff) place = u64(y);
    }
    if (!files.has(plainName(name))) { files.set(plainName(name), { at: place + shift, packed, size, crc: u32(at + 16), method: u16(at + 10), locked: (u16(at + 8) & 1) === 1 }); names.push(name); }
    at += 46 + nameLength + extra + comment;
  }

  let out = 0;
  return {
    has: (name) => files.has(plainName(name)),
    names: () => names,
    read: async (name) => {
      const file = files.get(plainName(name));
      if (!file) return null;
      if (file.locked) throw new BookError('password');
      out += file.size;
      if (out > MOST_OUT) throw new BookError('too-big');
      if (u32(file.at) !== LOCAL) throw damaged();
      const from = file.at + 30 + u16(file.at + 26) + u16(file.at + 28);
      if (!fits(from, file.packed)) throw damaged();
      const packed = bytes.subarray(from, from + file.packed);
      let data: Uint8Array;
      if (file.method === 0) data = packed;
      else if (file.method === 8) try { data = await unpack(packed, file.size); } catch { throw damaged(); }
      else throw damaged();
      if (data.length !== file.size || crcOf(data) !== file.crc) throw damaged();
      return data;
    },
  };
}
