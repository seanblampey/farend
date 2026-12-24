// Locks away the keys and passwords for switches, so a copy of the database alone can't give them up.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { closeSync, fsyncSync, openSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import type { NewCredential } from '../shared/schema.ts';
import { StartProblem } from './config.ts';
import { inWords } from './db.ts';

const FORMAT = 1;
const TAG = 16;
const IV = 12;

export type Safe = {
  /** `id` is sealed in too, so one login's box can't be swapped for another's. */
  lock: (id: string, text: string) => Buffer;
  /** Null when the box was locked with another key, or someone has changed it. */
  open: (id: string, box: Uint8Array) => string | null;
};

export function createSafe(dataDir: string): Safe {
  const key = readKey(dataDir);
  return {
    lock: (id, text) => {
      const iv = randomBytes(IV);
      const c = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG }).setAAD(Buffer.from(id));
      const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
      return Buffer.concat([Buffer.from([FORMAT]), iv, c.getAuthTag(), body]);
    },
    open: (id, box) => {
      const b = Buffer.from(box);
      if (b[0] !== FORMAT || b.length < 1 + IV + TAG) return null;
      const d = createDecipheriv('aes-256-gcm', key, b.subarray(1, 1 + IV), { authTagLength: TAG }).setAAD(Buffer.from(id)).setAuthTag(b.subarray(1 + IV, 1 + IV + TAG));
      try { return Buffer.concat([d.update(b.subarray(1 + IV + TAG)), d.final()]).toString('utf8'); } catch { return null; }
    },
  };
}

function readKey(dataDir: string): Buffer {
  const file = join(dataDir, 'secret.key');
  try {
    const key = readFileSync(file);
    if (key.length === 32) return key;
    throw new StartProblem(`${file} is damaged. Put back the copy from your last backup. If you don’t have one, move the file somewhere else and add your saved logins again.`);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw inWords(e, dataDir);
  }
  // Written beside it first, so stopping halfway can't leave half a key.
  const key = randomBytes(32);
  try {
    const part = openSync(`${file}.part`, 'w', 0o600);
    try { writeSync(part, key); fsyncSync(part); } finally { closeSync(part); }
    renameSync(`${file}.part`, file);
  } catch (e) {
    rmSync(`${file}.part`, { force: true });
    throw inWords(e, dataDir);
  }
  return key;
}

/* ------------------------------------------------------------------ keeping them out of messages */

const SHOWN = '[hidden]';

/** The parts of a saved login nobody should ever see. 'public' is the setting switches come with, so it isn't one. */
export function secretsIn(c: NewCredential): string[] {
  const all = c.type === 'snmp-community' ? [c.community] : c.type === 'snmp-v3' ? [c.authKey, c.privKey] : [c.apiKey];
  return all.filter((s) => s !== '' && s.toLowerCase() !== 'public').flatMap((s) => [...new Set([s, encodeURIComponent(s), JSON.stringify(s).slice(1, -1)])]);
}

/** Takes secrets out of words that came from somewhere else, such as an error from a switch. */
export function hideSecrets(text: string, secrets: string[]): string {
  // Longest first, in case one is part of another. A very short one is only hidden where it stands alone, or ordinary words would lose letters.
  return [...secrets].sort((a, b) => b.length - a.length).reduce((t, s) => {
    if (s.length > 3) return t.replaceAll(s, SHOWN);
    return t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu'), SHOWN);
  }, text);
}
