// Checks that a photo really is one, and removes everything a camera hides inside it: where it was taken, when, and by what.
// Only the parts needed to draw the picture are copied across, so an unknown hiding place is left behind too.
import { badRequest } from './problems.ts';

export type Ext = 'jpg' | 'png' | 'webp';
export type Picture = { ext: Ext; bytes: Buffer; width: number; height: number };
export const MIME: Record<Ext, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

const MOST_SIDE = 20_000;
const MOST_PIXELS = 120_000_000;
const damaged = () => badRequest('That photo is damaged, or only part of it arrived. Try another copy of it.');

export function cleanPicture(file: Buffer): Picture {
  const made = read(file);
  const { width, height } = made;
  if (width < 1 || height < 1) throw damaged();
  if (width > MOST_SIDE || height > MOST_SIDE || width * height > MOST_PIXELS) throw badRequest('That photo has too many pixels. Make it smaller, then add it again.');
  return made;
}

function read(file: Buffer): Picture {
  try {
    if (file.length > 3 && file.readUInt16BE(0) === 0xffd8 && file[2] === 0xff) return jpeg(file);
    if (file.length > 24 && file.subarray(0, 8).equals(PNG_START)) return png(file);
    if (file.length > 24 && ascii(file, 0, 4) === 'RIFF' && ascii(file, 8, 12) === 'WEBP') return webp(file);
  } catch (e) {
    if (e instanceof RangeError) throw damaged(); // it ended before it should have
    throw e;
  }
  throw badRequest('That file isn’t a photo Farend can use. Choose a JPEG, PNG or WebP.');
}

const ascii = (b: Buffer, from: number, to: number): string => b.toString('latin1', from, to);

/* ------------------------------------------------------------------ JPEG: a chain of marked segments, then the picture */

const isFrame = (marker: number): boolean => marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

function jpeg(file: Buffer): Picture {
  const kept: Buffer[] = [];
  let [width, height, turn] = [0, 0, 1];
  let at = 2;
  let drawn = false;
  for (;;) {
    while (file.readUInt8(at) === 0xff && file.readUInt8(at + 1) === 0xff) at++; // padding is allowed before a marker
    if (file.readUInt8(at) !== 0xff) throw damaged();
    const marker = file.readUInt8(at + 1);
    if (marker === 0xd9) break; // the end. Phones like to add a video or a second picture after this.
    const size = file.readUInt16BE(at + 2);
    const end = at + 2 + size;
    if (size < 2 || end > file.length) throw damaged();
    const inside = file.subarray(at + 4, end);
    if (isFrame(marker)) {
      height = inside.readUInt16BE(1);
      width = inside.readUInt16BE(3);
    }
    if (marker === 0xe1) turn = orientation(inside) ?? turn;
    if (marker === 0xe0 && ascii(inside, 0, 5) === 'JFIF\0') kept.push(segment(0xe0, Buffer.concat([inside.subarray(0, 12), Buffer.alloc(2)]))); // without its thumbnail
    else if (isNeeded(marker, inside)) kept.push(file.subarray(at, end));
    at = end;
    if (marker === 0xda) {
      drawn = true;
      at = endOfScan(file, end);
      kept.push(file.subarray(end, at));
      if (at >= file.length) break; // some cameras forget the end marker, and browsers don't mind
    }
  }
  if (!drawn || !width || !height) throw damaged();
  // Phones hold the sensor sideways and leave a note saying which way up the picture goes. That note is the only one we keep.
  const upright = turn === 1 ? [] : [segment(0xe1, orientationNote(turn))];
  const bytes = Buffer.concat([Buffer.from([0xff, 0xd8]), ...upright, ...kept, Buffer.from([0xff, 0xd9])]);
  return { ext: 'jpg', bytes, ...(turn >= 5 ? { width: height, height: width } : { width, height }) };
}

/** Colour profiles and Adobe's colour flag change how the picture looks. Every other 'application' segment and comment goes. */
function isNeeded(marker: number, inside: Buffer): boolean {
  if (marker === 0xe2) return ascii(inside, 0, 12) === 'ICC_PROFILE\0';
  if (marker === 0xee) return ascii(inside, 0, 5) === 'Adobe';
  return !(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe;
}

/** Picture data runs until the next real marker. 'FF 00' is an ordinary byte, and D0 to D7 are signposts inside the data. */
function endOfScan(file: Buffer, from: number): number {
  for (let i = file.indexOf(0xff, from); i >= 0 && i < file.length - 1; i = file.indexOf(0xff, i + 1)) {
    const next = file[i + 1];
    if (next !== 0x00 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) return i;
  }
  return file.length;
}

function segment(marker: number, inside: Buffer): Buffer {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(inside.length + 2, 2);
  return Buffer.concat([head, inside]);
}

/** Which way up the picture goes, 1 to 8, from the camera's notes. */
function orientation(inside: Buffer): number | null {
  if (ascii(inside, 0, 6) !== 'Exif\0\0' || inside.length < 14) return null;
  const tiff = inside.subarray(6);
  const little = ascii(tiff, 0, 2) === 'II';
  const u16 = (at: number): number => (at + 2 > tiff.length ? 0 : little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const first = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
  const entries = Math.min(u16(first), 200);
  for (let i = 0; i < entries; i++) {
    const at = first + 2 + i * 12;
    if (u16(at) !== 0x0112) continue;
    const value = u16(at + 8);
    return value >= 1 && value <= 8 ? value : null;
  }
  return null;
}

function orientationNote(turn: number): Buffer {
  const note = Buffer.alloc(32);
  note.write('Exif\0\0II*\0', 'latin1');
  note.writeUInt32LE(8, 10); // where the list starts
  note.writeUInt16LE(1, 14); // one entry in it
  note.writeUInt16LE(0x0112, 16);
  note.writeUInt16LE(3, 18); // a 16-bit number
  note.writeUInt32LE(1, 20);
  note.writeUInt16LE(turn, 24);
  return note;
}

/* ------------------------------------------------------------------ PNG: named chunks */

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'cICP', 'bKGD', 'pHYs', 'sPLT', 'hIST', 'acTL', 'fcTL', 'fdAT']);

function png(file: Buffer): Picture {
  const kept: Buffer[] = [PNG_START];
  const seen = new Set<string>();
  let at = 8;
  if (ascii(file, 12, 16) !== 'IHDR') throw damaged();
  while (!seen.has('IEND')) {
    const end = at + 12 + file.readUInt32BE(at);
    const name = ascii(file, at + 4, at + 8);
    if (end > file.length) throw damaged();
    if (PNG_KEEP.has(name)) kept.push(file.subarray(at, end));
    seen.add(name);
    at = end;
  }
  if (!seen.has('IDAT')) throw damaged();
  return { ext: 'png', bytes: Buffer.concat(kept), width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
}

/* ------------------------------------------------------------------ WebP: named chunks inside one big one */

const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ANIM', 'ANMF', 'ALPH', 'ICCP']);

function webp(file: Buffer): Picture {
  const kept: Buffer[] = [];
  const stop = 8 + file.readUInt32LE(4);
  if (stop > file.length + 1) throw damaged(); // the last padding byte is sometimes left off
  let size: { width: number; height: number } | null = null;
  let drawn = false;
  for (let at = 12; at + 8 <= Math.min(stop, file.length);) {
    const name = ascii(file, at, at + 4);
    const length = file.readUInt32LE(at + 4);
    const inside = file.subarray(at + 8, at + 8 + length);
    if (inside.length < length) throw damaged();
    if (WEBP_KEEP.has(name)) {
      const chunk = Buffer.alloc(8 + length + (length % 2));
      file.copy(chunk, 0, at, at + 8 + length);
      if (name === 'VP8X') chunk[8] &= ~0x0c; // no longer says there are camera notes to read
      kept.push(chunk);
    }
    size ??= webpSize(name, inside);
    drawn ||= name === 'VP8 ' || name === 'VP8L' || name === 'ANMF';
    at += 8 + length + (length % 2);
  }
  if (!size || !drawn) throw damaged();
  const head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1');
  head.writeUInt32LE(4 + kept.reduce((sum, c) => sum + c.length, 0), 4);
  return { ext: 'webp', bytes: Buffer.concat([head, ...kept]), ...size };
}

function webpSize(name: string, inside: Buffer): { width: number; height: number } | null {
  if (name === 'VP8X') return { width: 1 + inside.readUIntLE(4, 3), height: 1 + inside.readUIntLE(7, 3) };
  if (name === 'VP8 ') return { width: inside.readUInt16LE(6) & 0x3fff, height: inside.readUInt16LE(8) & 0x3fff };
  if (name === 'VP8L') {
    const bits = inside.readUInt32LE(1);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
  }
  return null;
}
