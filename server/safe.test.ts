import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSafe, hideSecrets, secretsIn } from './safe.ts';

const disk = vi.hoisted(() => ({ isFull: false }));
vi.mock('node:fs', async (original) => {
  const { writeSync, ...rest } = await original<typeof import('node:fs')>();
  return { ...rest, writeSync: (file: number, data: Buffer) => { if (disk.isFull) throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }); return writeSync(file, data); } };
});

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'farend-safe-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('locking secrets away', () => {
  it('opens what it locked, and never locks the same thing the same way twice', () => {
    const safe = createSafe(dir);
    const [a, b] = [safe.lock('login_1', 'hunter2 ✓'), safe.lock('login_1', 'hunter2 ✓')];
    expect(a.equals(b)).toBe(false);
    expect(a.includes('hunter2')).toBe(false);
    expect(safe.open('login_1', a)).toBe('hunter2 ✓');
    expect(createSafe(dir).open('login_1', a)).toBe('hunter2 ✓'); // same key after a restart
  });
  it('refuses a box moved to another login, changed by anyone, or locked with another key', () => {
    const safe = createSafe(dir);
    const box = safe.lock('login_1', 'hunter2');
    expect(safe.open('login_2', box)).toBeNull();
    for (const at of [0, 5, 20, box.length - 1]) {
      const bad = Buffer.from(box);
      bad[at] ^= 1;
      expect(safe.open('login_1', bad), `byte ${at}`).toBeNull();
    }
    expect(safe.open('login_1', box.subarray(0, 10))).toBeNull();
    rmSync(join(dir, 'secret.key'));
    expect(createSafe(dir).open('login_1', box)).toBeNull();
  });
  it.skipIf(process.platform === 'win32')('keeps the key readable by its owner only, and doesn’t replace a damaged one', () => {
    createSafe(dir);
    expect((statSync(join(dir, 'secret.key')).mode & 0o777).toString(8)).toBe('600');
    expect(existsSync(join(dir, 'secret.key.part'))).toBe(false);
    writeFileSync(join(dir, 'secret.key'), 'short');
    expect(() => createSafe(dir)).toThrow('is damaged. Put back the copy from your last backup. If you don’t have one, move the file somewhere else');
    expect(readFileSync(join(dir, 'secret.key'), 'utf8')).toBe('short');
  });
  it('says why there can’t be a new key, and leaves no half of one', () => {
    disk.isFull = true;
    expect(() => createSafe(dir)).toThrow(`The disk that ${dir} is on is full. Make some room on it, then try again.`);
    expect(readdirSync(dir)).toEqual([]);
    disk.isFull = false;
    createSafe(dir);
  });
});

describe('keeping secrets out of messages', () => {
  const v3 = { type: 'snmp-v3' as const, name: 'x', user: 'monitor', authProtocol: 'sha' as const, authKey: 'long pass/word', privProtocol: 'aes' as const, privKey: 'long' };
  it('hides them however they are written', () => {
    const secrets = secretsIn(v3);
    expect(hideSecrets('Tried monitor with long pass/word, long%20pass%2Fword and long.', secrets)).toBe('Tried monitor with [hidden], [hidden] and [hidden].');
    const unifi = secretsIn({ type: 'unifi', name: 'x', address: '10.20.0.1', apiKey: 'a"b\\c+d$e', allowSelfSigned: true });
    expect(hideSecrets('{"key":"a\\"b\\\\c+d$e"} a"b\\c+d$e', unifi)).toBe('{"key":"[hidden]"} [hidden]');
  });
  it('leaves ordinary words whole when a secret is very short', () => {
    const secrets = secretsIn({ type: 'snmp-community', name: 'x', community: 'a#' });
    expect(hideSecrets('a scan of a# failed at 10.20.0.5: "a#"', secrets)).toBe('a scan of [hidden] failed at 10.20.0.5: "[hidden]"');
    expect(hideSecrets('Answers to public', secretsIn({ type: 'snmp-community', name: 'x', community: 'public' }))).toBe('Answers to public');
  });
});
