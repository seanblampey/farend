// The container that Office used until 2007. An .xls is one, and so is a newer workbook with a password on it.
import type { Trouble } from './trouble.ts';

const MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
export const isOldOffice = (bytes: Uint8Array): boolean => MAGIC.every((b, i) => bytes[i] === b);

/** Its list of contents has an entry every 128 bytes, each with a name in wide letters. So the names can be looked for without following any of its chains. */
export function whatIsInside(bytes: Uint8Array): Trouble {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const has = (name: string): boolean => {
    for (let at = 512; at + 128 <= bytes.length; at += 128) {
      if (view.getUint16(at + 64, true) !== (name.length + 1) * 2) continue;
      let i = 0;
      while (i < name.length && view.getUint16(at + i * 2, true) === name.charCodeAt(i)) i++;
      if (i === name.length) return true;
    }
    return false;
  };
  if (has('EncryptedPackage')) return 'password';
  if (has('Workbook') || has('Book')) return 'old';
  return has('WordDocument') || has('PowerPoint Document') ? 'document' : 'old-or-password';
}
