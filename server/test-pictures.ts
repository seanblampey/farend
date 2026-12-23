// For tests only: four tiny real pictures, and the same ones stuffed with the sort of private notes phones and editors leave inside.
import { crc32 } from 'node:zlib';

const from = (text: string): Buffer => Buffer.from(text, 'base64');
/** 16 by 8 pixels of a colour ramp. */
export const JPG = from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/2wBDARweHigjKE4rK06kbl1upKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKT/wgARCAAIABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAUAQEAAAAAAAAAAAAAAAAAAAAC/9oADAMBAAIQAxAAAAGNgn//xAAWEAADAAAAAAAAAAAAAAAAAAAAAQP/2gAIAQEAAQUCUxTP/8QAFxEAAwEAAAAAAAAAAAAAAAAAAAECA//aAAgBAwEBPwHK2f/EABYRAQEBAAAAAAAAAAAAAAAAAAEAAv/aAAgBAgEBPwF03//EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEABj8CP//EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8hA//aAAwDAQACAAMAAAAQ+//EABURAQEAAAAAAAAAAAAAAAAAAABR/9oACAEDAQE/EKX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/EG//xAAVEAEBAAAAAAAAAAAAAAAAAAAAYf/aAAgBAQABPxCST//Z');
export const PNG = from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAIAAAB/FOjAAAAAGklEQVR42mNkYKgQYGAgHrEwyDGQBEY1EAMAxioCWHPtuZ4AAAAASUVORK5CYII=');
export const WEBP = from('UklGRkAAAABXRUJQVlA4IDQAAACwAQCdASoQAAgABABoJbACdAEOuwSAAP7s3gqg95N4glUX2s3e11qCrfdGvAyz376U9oAA');
export const WEBP_LOSSLESS = from('UklGRioAAABXRUJQVlA4TB4AAAAvD8ABALmM6H/sIqL/ASEBYYn/TyV9IAYvJgCpyg4=');

/** Turns up wherever these pictures hide something, so a test can look for it afterwards. */
export const PRIVATE = 'Taken at 33.8688 S 151.2093 E';

const segment = (marker: number, inside: Buffer): Buffer => {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(inside.length + 2, 2);
  return Buffer.concat([head, inside]);
};

/** Camera notes: which way up the picture goes, then the private part. `little` is the byte order, which differs between cameras. */
export function cameraNotes(turn: number, little = true): Buffer {
  const b = Buffer.alloc(8 + 2 + 12 * 2 + 4);
  const u16 = (v: number, at: number): number => (little ? b.writeUInt16LE(v, at) : b.writeUInt16BE(v, at));
  const u32 = (v: number, at: number): number => (little ? b.writeUInt32LE(v, at) : b.writeUInt32BE(v, at));
  b.write(little ? 'II' : 'MM', 0, 'latin1'); u16(42, 2); u32(8, 4); u16(2, 8);
  u16(0x010f, 10); u16(2, 12); u32(PRIVATE.length + 1, 14); u32(b.length, 18); // who made the camera
  u16(0x0112, 22); u16(3, 24); u32(1, 26); u16(turn, 30); // which way up
  return Buffer.concat([b, Buffer.from(`${PRIVATE}\0`)]);
}

export function jpgWithNotes(turn = 1, little = true): Buffer {
  const text = Buffer.from(PRIVATE);
  return Buffer.concat([
    JPG.subarray(0, 2),
    segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), cameraNotes(turn, little)])),
    segment(0xe1, Buffer.concat([Buffer.from('http://ns.adobe.com/xap/1.0/\0'), text])),
    segment(0xe2, Buffer.concat([Buffer.from('MPF\0'), text])), segment(0xe5, text), segment(0xed, Buffer.concat([Buffer.from('Photoshop 3.0\0'), text])), segment(0xfe, text),
    JPG.subarray(2), text, // phones put a video after the end
  ]);
}

const chunk = (name: string, inside: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(name), inside]);
  const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  size.writeUInt32BE(inside.length);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, sum]);
};
export function pngWithNotes(): Buffer {
  const text = Buffer.from(PRIVATE);
  const start = PNG.subarray(0, 33); // the signature and the header
  const notes = ['tEXt', 'iTXt', 'zTXt', 'eXIf', 'prVt'].map((name) => chunk(name, Buffer.concat([Buffer.from('Comment\0'), text])));
  return Buffer.concat([start, ...notes, PNG.subarray(33), text]);
}
/** A header that says the picture is `width` by `height`, whatever it really is. */
export function pngSaying(width: number, height: number): Buffer {
  const head = Buffer.from(PNG.subarray(16, 29));
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  return Buffer.concat([PNG.subarray(0, 8), chunk('IHDR', head), PNG.subarray(33)]);
}

export function webpWithNotes(): Buffer {
  const riff = (name: string, inside: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.write(name, 'latin1');
    head.writeUInt32LE(inside.length, 4);
    return Buffer.concat([head, inside, Buffer.alloc(inside.length % 2)]);
  };
  const about = Buffer.from([0x0c, 0, 0, 0, 15, 0, 0, 7, 0, 0]); // 'has camera notes and a description', 16 by 8
  const inside = Buffer.concat([Buffer.from('WEBP'), riff('VP8X', about), WEBP.subarray(12), riff('EXIF', cameraNotes(1)), riff('XMP ', Buffer.from(PRIVATE)), riff('ODD ', Buffer.from(PRIVATE))]);
  return Buffer.concat([riff('RIFF', inside), Buffer.from(PRIVATE)]);
}

/** The body of a form with a photo in it, as a browser would send it. */
export function form(parts: { name: string; value: string | Buffer; file?: string; type?: string }[]): { body: Buffer; headers: Record<string, string> } {
  const line = '----farend-test';
  const body = parts.flatMap((p) => [
    Buffer.from(`--${line}\r\ncontent-disposition: form-data; name="${p.name}"${p.file === undefined ? '' : `; filename="${p.file}"`}\r\n${p.type ? `content-type: ${p.type}\r\n` : ''}\r\n`),
    Buffer.from(p.value), Buffer.from('\r\n'),
  ]);
  return { body: Buffer.concat([...body, Buffer.from(`--${line}--\r\n`)]), headers: { 'content-type': `multipart/form-data; boundary=${line}` } };
}
