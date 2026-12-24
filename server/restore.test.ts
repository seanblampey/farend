import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayOf } from '../shared/make.ts';
import { special } from '../shared/routes.ts';
import type { Site } from '../shared/schema.ts';
import { listCopies, photosInCopies } from './copies.ts';
import { openDb } from './db.ts';
import { hello } from './hello.ts';
import { restore } from './restore.ts';
import { JPG, form } from './test-pictures.ts';
import { addSite, startKit, until, type Client, type Kit } from './testkit.ts';

/** While this names a file, that file can't be moved. */
const stuck = vi.hoisted(() => ({ on: '', code: '' }));
vi.mock('node:fs', async (original) => {
  const { renameSync, ...rest } = await original<typeof import('node:fs')>();
  return { ...rest, renameSync: (from: string, to: string) => { if (stuck.on && from.endsWith(stuck.on)) throw Object.assign(new Error('not now'), { code: stuck.code }); renameSync(from, to); } };
});

describe('going back to a copy', () => {
  let kit: Kit;
  let first: Site;
  const today = dayOf(Date.now());
  const copy = (): string => join(kit.dir, 'copies', `farend-${today}.db`);
  const live = (): string => join(kit.dir, 'farend.db');
  const names = async (who: Client): Promise<string[]> => (await who.call('sites')).body.map((s: { name: string }) => s.name);
  /** One site when the copy was made, and another since. Then Farend was stopped. */
  beforeEach(async () => {
    stuck.on = '';
    kit = await startKit();
    first = await addSite(kit, 'Saltbush Brewing');
    await kit.app.close();
    mkdirSync(join(kit.dir, 'copies'));
    copyFileSync(live(), copy());
    await kit.restart();
    await addSite(kit, 'Second Shop');
    await kit.app.close();
  });
  afterEach(() => kit.close());

  it('puts everything back as it was, and keeps what was there', async () => {
    const said = restore(kit.dir, today);
    expect(said).toContain('is back in place');
    expect(said).toContain(`kept as farend-${today}-replaced.db`);
    await kit.restart();
    expect((await kit.admin.call('state')).body.user).toBeNull(); // whoever was signed out since must not be let in again
    expect(await names(await kit.signIn('ada@example.com'))).toEqual(['Saltbush Brewing']);
    expect(readdirSync(kit.dir).filter((name) => /part|wal|shm/.test(name) && !name.startsWith('farend.db-'))).toEqual([]);

    await kit.app.close();
    expect(restore(kit.dir, `${today}-replaced`)).toContain(`kept as farend-${today}-replaced-2.db`);
    await kit.restart();
    expect(await names(await kit.signIn('ada@example.com'))).toEqual(['Saltbush Brewing', 'Second Shop']);
    expect(listCopies(kit.dir).map((c) => c.name)).toEqual([`${today}-replaced-2`, `${today}-replaced`, today]);
  });

  it('brings a removed site back with its photos', async () => {
    await kit.restart();
    const meta = JSON.stringify({ on: { type: 'site' }, caption: '', width: 1, height: 1 });
    const photo = (await kit.editor.send('POST', special.addPhoto(first.id), form([{ name: 'meta', value: meta }, { name: 'photo', value: JPG, file: 'a.jpg' }]))).body;
    await kit.app.close();
    copyFileSync(live(), copy());
    await kit.restart();
    await kit.admin.call('removeSite', { id: first.id });
    await kit.app.close();
    restore(kit.dir, `farend-${today}.db`); // the name of the file will do
    await kit.restart();
    expect((await (await kit.signIn('vera@example.com')).send('GET', special.photo(first.id, photo.id))).status).toBe(200);
  });

  it.each([
    ['damaged', () => writeFileSync(live(), 'nothing like a database'.repeat(400))],
    ['empty', () => writeFileSync(live(), '')],
    ['gone', () => rmSync(live())],
  ])('works when the database there is %s, with changes a crash left beside it', async (_, spoil) => {
    // Another database's changes. Played into the copy, they would undo it or ruin it.
    const other = join(kit.dir, 'other');
    const db = openDb(other);
    db.run('INSERT INTO settings VALUES (?, ?)', 'a', 'from before the crash');
    spoil();
    copyFileSync(join(other, 'farend.db-wal'), `${live()}-wal`);
    db.close();
    restore(kit.dir, today);
    expect(existsSync(`${live()}-wal`)).toBe(false);
    expect(readdirSync(kit.dir).filter((name) => name.includes('-replaced'))).toContain(`farend-${today}-replaced.db-wal`);
    await kit.restart();
    expect(await names(await kit.signIn('ada@example.com'))).toEqual(['Saltbush Brewing']);
    // The next one taken out that day has to stay away from those changes as well.
    await kit.app.close();
    expect(restore(kit.dir, today)).toContain(`kept as farend-${today}-replaced-2.db`);
  });

  it('goes back to one that was taken out after a crash with its latest changes, and keeps the photos in them until then', () => {
    const db = openDb(kit.dir);
    db.run('INSERT INTO photos VALUES (?, ?, ?, 1, ?, NULL)', first.id, 'p_latest', 'jpg', '');
    const crashed = ['', '-wal'].map((end) => [live() + end, readFileSync(live() + end)] as const);
    db.close();
    for (const [file, was] of crashed) writeFileSync(file, was);
    restore(kit.dir, today);
    expect([...photosInCopies(kit.dir)]).toEqual([`${first.id}/p_latest.jpg`]);
    restore(kit.dir, `${today}-replaced`);
    const again = openDb(kit.dir);
    expect(again.all('SELECT id FROM photos')).toEqual([{ id: 'p_latest' }]);
    again.close();
  });

  it('changes nothing when the copy is damaged', () => {
    const before = readFileSync(live());
    const spoilt = readFileSync(copy()).fill('?', 20_000, 30_000);
    writeFileSync(copy(), spoilt);
    expect(() => restore(kit.dir, today)).toThrow('That copy is damaged');
    expect(readFileSync(live()).equals(before)).toBe(true);
    expect(readFileSync(copy()).equals(spoilt)).toBe(true);
    expect(readdirSync(kit.dir).filter((name) => /^farend/.test(name))).toEqual(['farend.db']);
  });

  it.each([
    ['EPERM', 'Farend isn’t allowed to read and write in'],
    ['EBUSY', 'Another program is using a file in'], // on Windows, one that is looking for viruses or making a backup
  ])('puts everything back when it can’t finish, and says why (%s)', (code, words) => {
    const before = readFileSync(live());
    Object.assign(stuck, { on: 'farend.db.part', code });
    expect(() => restore(kit.dir, today)).toThrow(words);
    expect(readFileSync(live()).equals(before)).toBe(true);
    expect(readdirSync(kit.dir).filter((name) => /^farend/.test(name))).toEqual(['farend.db']);
  });

  it('waits until Farend has been stopped, but says which copies there are at any time', async () => {
    await kit.restart();
    expect(() => restore(kit.dir, today)).toThrow('Another Farend is already using');
    expect(restore(kit.dir, '')).toContain(today);
    expect(await names(kit.admin)).toHaveLength(2);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('says so when this account may not look in the folder', () => {
    chmodSync(kit.dir, 0);
    try { expect(() => restore(kit.dir, '')).toThrow('Farend isn’t allowed to read and write in'); } finally { chmodSync(kit.dir, 0o700); }
  });

  it('says which copies there are, in words, and how to choose one', () => {
    for (const [name, size] of [['farend-2026-02-03.db', 2_345_678], ['farend-2026-02-03-replaced.db', 800]] as const) writeFileSync(join(kit.dir, name), Buffer.alloc(size));
    const said = restore(kit.dir, '');
    expect(said).toMatch(/2026-02-03-replaced +taken out by --restore on Tuesday 3 February 2026, 1 kB\n +2026-02-03 +made on Tuesday 3 February 2026, 2\.3 MB\n/);
    expect(said).toContain(`such as --restore ${today}`);
    expect(() => restore(kit.dir, '2026-02-04')).toThrow(/There is no copy called “2026-02-04”\.[^]*2026-02-03/);
    expect(() => restore(join(kit.dir, 'elsewhere'), '')).toThrow('There are no copies of the database in');
  });
});

describe('from the command line', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'farend-restore-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
  const type = (...words: string[]) => spawnSync(process.execPath, [join(import.meta.dirname, 'main.ts'), ...words], { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, FAREND_PORT: '0' } });

  it('lists the copies, puts one back, and says so when it can’t', async () => {
    const kit = await startKit({ dataDir: join(dir, 'data'), copyMs: 5 });
    await until(() => listCopies(kit.dir).length === 1);
    await kit.app.close();
    const [{ name }] = listCopies(kit.dir);
    const list = type('--restore');
    expect([list.status, list.stderr]).toEqual([0, '']);
    expect(list.stdout).toContain(name);
    const back = type('--restore', name);
    expect([back.status, back.stderr]).toEqual([0, '']);
    expect(back.stdout).toContain('Start Farend again.');
    const wrong = type('--restore', '1999-01-01');
    expect(wrong.status).toBe(1);
    expect(wrong.stderr).toContain('Nothing was changed. There is no copy called “1999-01-01”.');
  });
  it('makes nothing when it is run in the wrong folder', () => {
    const r = type('--restore', '2026-12-20');
    expect(r.stderr).toContain('Nothing was changed. There are no copies of the database in');
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe('an empty Farend beside copies of a database', () => {
  it('says how to go back to one, rather than only how to start again', async () => {
    const kit = await startKit({ people: false });
    const show = (): string => hello({ addresses: [], setupCode: 'ABCD-EFGH-JKMN', dataDir: kit.dir, host: '127.0.0.1' });
    expect(show()).not.toContain('--restore');
    mkdirSync(join(kit.dir, 'copies'));
    writeFileSync(join(kit.dir, 'copies', 'farend-2026-12-20.db'), 'x');
    expect(show()).toContain('There are copies of a database here, the newest from Sunday 20 December 2026. If your sites should be here, don’t set it up again: stop Farend, then start it once with --restore.');
    await kit.close();
  });
});
