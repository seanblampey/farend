import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { cleanPicture } from './images.ts';
import { Refusal } from './problems.ts';
import { JPG, PNG, PRIVATE, WEBP, WEBP_LOSSLESS, jpgWithNotes, pngSaying, pngWithNotes, webpWithNotes } from './test-pictures.ts';

const has = (bytes: Buffer, text: string): boolean => bytes.includes(Buffer.from(text));
const turned = (turn: number): Buffer => jpgWithNotes(turn);

describe('cleaning photos', () => {
  it('knows the three kinds by what is in them, and measures them', () => {
    expect([JPG, PNG, WEBP, WEBP_LOSSLESS].map((f) => { const { ext, width, height } = cleanPicture(f); return [ext, width, height]; }))
      .toEqual([['jpg', 16, 8], ['png', 16, 8], ['webp', 16, 8], ['webp', 16, 8]]);
  });

  it('takes out everything private and leaves the picture alone', () => {
    for (const [dirty, clean] of [[jpgWithNotes(), JPG], [pngWithNotes(), PNG]]) {
      expect(has(dirty, PRIVATE)).toBe(true);
      expect(cleanPicture(dirty).bytes.equals(cleanPicture(clean).bytes)).toBe(true);
    }
    expect(cleanPicture(PNG).bytes.equals(PNG)).toBe(true);
    expect(cleanPicture(JPG).bytes.equals(JPG)).toBe(true);
    const webp = cleanPicture(webpWithNotes()).bytes;
    expect([PRIVATE, 'EXIF', 'XMP ', 'ODD '].filter((x) => has(webp, x))).toEqual([]);
    expect(webp.readUInt32LE(4)).toBe(webp.length - 8);
    expect(webp.includes(WEBP.subarray(12))).toBe(true); // the picture itself, byte for byte
    expect(webp[20] & 0x0c).toBe(0); // and it no longer claims to have notes
  });

  it('leaves the picture data readable', () => {
    const { bytes } = cleanPicture(pngWithNotes());
    const at = bytes.indexOf('IDAT');
    expect(inflateSync(bytes.subarray(at + 4, at + 4 + bytes.readUInt32BE(at - 4)))).toHaveLength(8 * (1 + 16 * 3));
  });

  it('remembers only which way up a photo goes', () => {
    for (const little of [true, false]) {
      const { bytes, width, height } = cleanPicture(jpgWithNotes(6, little));
      expect([width, height]).toEqual([8, 16]); // as people see it
      expect(has(bytes, PRIVATE)).toBe(false);
      expect(bytes.indexOf('Exif')).toBe(6);
      expect(cleanPicture(bytes)).toEqual({ ext: 'jpg', bytes, width, height }); // cleaning again changes nothing
    }
    expect(cleanPicture(turned(3))).toMatchObject({ width: 16, height: 8 });
    for (const odd of [0, 1, 9, 77]) expect(has(cleanPicture(turned(odd)).bytes, 'Exif')).toBe(false);
  });

  it('refuses anything that isn’t a photo, whatever it is called', () => {
    const others = ['', 'x', 'GIF89a'.padEnd(40, '\0'), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', '<!doctype html><script>alert(1)</script>'.padEnd(60), '%PDF-1.7'.padEnd(60), 'RIFF\0\0\0\0WAVEfmt '.padEnd(60, '\0'), 'BM'.padEnd(60, '\0')];
    for (const text of others) expect(() => cleanPicture(Buffer.from(text, 'latin1'))).toThrow('Choose a JPEG, PNG or WebP.');
    expect(() => cleanPicture(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('<script>alert(1)</script>')]))).toThrow('damaged');
  });

  it('refuses pictures too big for a browser to open', () => {
    expect(() => cleanPicture(pngSaying(20_001, 10))).toThrow('too many pixels');
    expect(() => cleanPicture(pngSaying(15_000, 15_000))).toThrow('too many pixels');
    expect(() => cleanPicture(pngSaying(0, 10))).toThrow('damaged');
    expect(cleanPicture(pngSaying(12_000, 9000))).toMatchObject({ width: 12_000 });
  });

  it('copes with a photo cut short anywhere, or damaged anywhere', () => {
    /** The cleaned photo, or null when it was refused politely. Anything else is a fault. */
    const attempt = (file: Buffer): Buffer | null => {
      try { return cleanPicture(file).bytes; } catch (e) { if (e instanceof Refusal && e.status === 400) return null; throw e; }
    };
    let seed = 7;
    const random = (below: number): number => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % below; };
    for (const file of [turned(6), pngWithNotes(), webpWithNotes(), WEBP_LOSSLESS]) {
      for (let n = 0; n < file.length; n++) expect(attempt(file.subarray(0, n))?.includes(PRIVATE) ?? false).toBe(false);
      for (let i = 0; i < 3000; i++) {
        const broken = Buffer.from(file);
        for (let k = 0; k <= random(4); k++) broken[random(broken.length)] = random(256);
        attempt(broken);
      }
    }
  });
});
