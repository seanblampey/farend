// Older switches scramble SNMP version 3 with DES. Node 22 no longer offers plain DES, so net-snmp can't use it.
// Triple DES with the same key three times gives exactly the same bytes, and Node still has that.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import snmp from 'net-snmp';

const BLOCK = 8;

/** One block-aligned message, scrambled or unscrambled with a single 8-byte DES key. */
export function des(way: 'encrypt' | 'decrypt', key: Buffer, iv: Buffer, data: Buffer): Buffer {
  const triple = Buffer.concat([key, key, key]);
  const c = way === 'encrypt' ? createCipheriv('des-ede3-cbc', triple, iv) : createDecipheriv('des-ede3-cbc', triple, iv);
  c.setAutoPadding(false);
  return Buffer.concat([c.update(data), c.final()]);
}

/** RFC 3414, 8.1.1.1: the first half of the localised key is the DES key, the second half mixes with the salt. */
function keyAndIv(auth: number, password: string, engineID: Buffer, salt: Buffer): { key: Buffer; iv: Buffer } {
  const local = snmp.Authentication.passwordToKey(auth, password, engineID);
  return { key: local.subarray(0, BLOCK), iv: Buffer.from(salt.map((b, i) => b ^ local[BLOCK + i])) };
}

const privacy = snmp.Encryption.algorithms[snmp.PrivProtocols.des];

privacy.encryptPdu = (pdu, _priv, password, auth, engine) => {
  const salt = randomBytes(BLOCK);
  const { key, iv } = keyAndIv(auth, password, engine.engineID, salt);
  const padded = Buffer.alloc(Math.ceil(pdu.length / BLOCK) * BLOCK);
  pdu.copy(padded);
  return { encryptedPdu: des('encrypt', key, iv, padded), msgPrivacyParameters: salt };
};

privacy.decryptPdu = (pdu, _priv, salt, password, auth, engine) => {
  const { key, iv } = keyAndIv(auth, password, engine.engineID, salt);
  return des('decrypt', key, iv, pdu);
};
