import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPasswords } from './passwords.ts';
import { resetPassword } from './reset-password.ts';
import { PASSWORD, startKit, type Kit } from './testkit.ts';

const quick = createPasswords({ N: 2, r: 1, p: 1 });
const passwordIn = (said: string): string => /Password: +(\S+)/.exec(said)?.[1] ?? '';

describe('a forgotten password', () => {
  let kit: Kit;
  beforeEach(async () => { kit = await startKit(); });
  afterEach(() => kit.close());

  it('gets that person a new one, and signs them out everywhere', async () => {
    await kit.app.close();
    const said = await resetPassword(kit.dir, ' Ada@Example.com ', quick);
    expect(said).toContain('Ada Admin has a new password');
    expect(said).toContain('ada@example.com');
    await kit.restart();
    expect((await kit.admin.call('state')).body.user).toBeNull();
    await expect(kit.signIn('ada@example.com', PASSWORD)).rejects.toThrow('don’t match');
    const back = await kit.signIn('ada@example.com', passwordIn(said));
    expect(back.user?.role).toBe('admin');
  });

  it('leaves everyone else as they were', async () => {
    await kit.app.close();
    await resetPassword(kit.dir, 'ada@example.com', quick);
    await kit.restart();
    expect((await kit.editor.call('state')).body.user.name).toBe('Eddie Editor');
    await kit.signIn('vera@example.com', PASSWORD);
  });

  it('is made up afresh each time', async () => {
    await kit.app.close();
    const [first, second] = [await resetPassword(kit.dir, 'ada@example.com', quick), await resetPassword(kit.dir, 'ada@example.com', quick)];
    expect(passwordIn(first)).toMatch(/^[a-z]+(-[a-z]+){4}$/);
    expect(passwordIn(second)).not.toBe(passwordIn(first));
  });

  it('says who the admins are when the address is wrong or missing', async () => {
    await kit.admin.call('addPerson', {}, { body: { name: 'Zoe Admin', email: 'zoe@example.com', password: PASSWORD, role: 'admin' } });
    await kit.app.close();
    const all = 'The admins are:\n  Ada Admin, ada@example.com\n  Zoe Admin, zoe@example.com';
    await expect(resetPassword(kit.dir, 'adda@example.com', quick)).rejects.toThrow(`Nobody signs in with adda@example.com. ${all}`);
    await expect(resetPassword(kit.dir, '', quick)).rejects.toThrow(`Say whose password, by adding their email address. ${all}`);
  });

  it('waits until Farend has been stopped', async () => {
    await expect(resetPassword(kit.dir, 'ada@example.com', quick)).rejects.toThrow('Another Farend is already using');
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('doesn’t say nothing is there when this account may not look', async () => {
    chmodSync(kit.dir, 0);
    try { await expect(resetPassword(kit.dir, 'ada@example.com', quick)).rejects.toThrow('Farend isn’t allowed to read and write in'); } finally { chmodSync(kit.dir, 0o700); }
  });
});

describe('from the command line', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'farend-reset-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
  const type = (...words: string[]) => spawnSync(process.execPath, [join(import.meta.dirname, 'main.ts'), ...words], { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, FAREND_PORT: '0' } });

  it('makes nothing when it is run in the wrong folder', () => {
    const r = type('--reset-password', 'ada@example.com');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('The password is still the same. There is nothing saved in');
    expect(readdirSync(dir)).toEqual([]);
  });
  it('sends people to start Farend when nobody has an account', async () => {
    const kit = await startKit({ people: false, dataDir: join(dir, 'data') });
    await kit.app.close();
    expect(type('--reset-password', 'ada@example.com').stderr).toContain('Nobody has an account yet.');
  });
  it('prints the new password and ends well', async () => {
    const kit = await startKit({ dataDir: join(dir, 'data') });
    await kit.app.close();
    const r = type('--reset-password', 'ada@example.com');
    expect([r.status, r.stderr]).toEqual([0, '']);
    expect(passwordIn(r.stdout)).toMatch(/^[a-z]+(-[a-z]+){4}$/);
  });
  it('doesn’t start when it is asked for something else', () => {
    const r = type('--rest-password', 'ada@example.com');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('It doesn’t know “--rest-password”.');
    expect(existsSync(join(dir, 'data'))).toBe(false);
  });
});
