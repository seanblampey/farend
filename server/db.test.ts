import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StartProblem } from './config.ts';
import { STEPS, openDb, openFile, type Db } from './db.ts';

let dir: string;
beforeEach(() => { dir = join(mkdtempSync(join(tmpdir(), 'farend-db-')), 'data'); });
afterEach(() => rmSync(join(dir, '..'), { recursive: true, force: true }));
const mode = (path: string): string => (statSync(path).mode & 0o777).toString(8);

describe('the database', () => {
  it.skipIf(process.platform === 'win32')('keeps the folder and every file in it to its owner', () => {
    const db = openDb(dir);
    db.run('INSERT INTO settings VALUES (?, ?)', 'a', '1');
    expect(mode(dir)).toBe('700');
    const files = readdirSync(dir);
    expect(files).toContain('farend.db');
    expect(files.map((f) => [f, mode(join(dir, f))])).toEqual(files.map((f) => [f, '600']));
    db.close();
  });
  it('does all of a piece of work or none of it', () => {
    const db = openDb(dir);
    expect(() => db.tx(() => {
      db.run('INSERT INTO settings VALUES (?, ?)', 'a', '1');
      db.tx(() => db.run('INSERT INTO settings VALUES (?, ?)', 'b', '2'));
      throw new Error('changed my mind');
    })).toThrow('changed my mind');
    expect(db.all('SELECT * FROM settings')).toEqual([]);
    expect(() => db.tx(() => Promise.resolve())).toThrow('can’t wait');
    expect(db.tx(() => db.run('INSERT INTO settings VALUES (?, ?)', 'a', '1'))).toBe(1);
    db.close();
  });
  it('takes rows belonging to a site away with it', () => {
    const db = openDb(dir);
    db.run('INSERT INTO sites VALUES (?, 1, ?)', 's1', '{}');
    db.run('INSERT INTO activity (site_id, at, who, text, version) VALUES (?, ?, ?, ?, 1)', 's1', 'now', 'Sam', 'Did a thing');
    expect(db.run('DELETE FROM sites WHERE id = ?', 's1')).toBe(1);
    expect(db.all('SELECT * FROM activity')).toEqual([]);
    db.close();
  });
  it('moves old data forward one version at a time, once', () => {
    const one = openDb(dir, ['CREATE TABLE a (x INTEGER)']);
    one.run('INSERT INTO a VALUES (7)');
    one.close();
    const steps = ['CREATE TABLE a (x INTEGER)', 'ALTER TABLE a ADD COLUMN y INTEGER; UPDATE a SET y = x * 2'];
    for (let i = 0; i < 2; i++) {
      const two = openDb(dir, steps);
      expect(two.get('SELECT * FROM a')).toEqual({ x: 7, y: 14 });
      two.close();
    }
  });
  it('keeps the logins it already had, for every site', () => {
    const old = openDb(dir, STEPS.slice(0, 1));
    old.run('INSERT INTO credentials (id, name, type, hint, secret, created_at) VALUES (?, ?, ?, ?, ?, ?)', 'l1', 'Switches', 'snmp-community', '', Buffer.from('locked'), 'then');
    old.close();
    const db = openDb(dir);
    expect(db.all('SELECT id, name, site_id FROM credentials')).toEqual([{ id: 'l1', name: 'Switches', site_id: null }]);
    db.close();
  });
  it('leaves the data alone when a step fails', () => {
    openDb(dir, ['CREATE TABLE a (x INTEGER)']).close();
    expect(() => openDb(dir, ['CREATE TABLE a (x INTEGER)', 'CREATE TABLE b (x INTEGER); NONSENSE'])).toThrow();
    const db = openDb(dir, ['CREATE TABLE a (x INTEGER)']);
    expect(db.get('SELECT count(*) AS n FROM sqlite_schema WHERE name = ?', 'b')).toEqual({ n: 0 });
    db.close();
  });
  it('refuses data from a newer version, a second Farend, and a folder it can’t write to', () => {
    openDb(dir, ['CREATE TABLE a (x INTEGER)', 'CREATE TABLE b (x INTEGER)']).close();
    expect(() => openDb(dir, ['CREATE TABLE a (x INTEGER)'])).toThrow('newer version of Farend');
    const other = join(dir, '..', 'other');
    const first = openDb(other);
    expect(() => openDb(other)).toThrow('Another Farend is already using');
    first.close();
    openDb(other).close();
    writeFileSync(join(dir, '..', 'file'), '');
    expect(() => openDb(join(dir, '..', 'file', 'data'))).toThrow(StartProblem);
  });
});

describe('a copy of the database', () => {
  const copy = (): string => join(dir, 'copy.db');
  const big = (): Db => { const db = openDb(dir); for (let i = 0; i < 300; i++) db.run('INSERT INTO sites VALUES (?, 1, ?)', `s${i}`, 'x'.repeat(20_000)); return db; };

  it('has everything in it, also what is saved while it is being made', async () => {
    const db = big();
    let isDone = false;
    const save = async (): Promise<void> => {
      for (let i = 0; !isDone; i++) {
        db.tx(() => { for (let j = 0; j < 50; j++) db.run('INSERT INTO settings VALUES (?, ?)', `${i} ${j}`, '1'); });
        await new Promise((r) => setTimeout(r, 1));
      }
    };
    await Promise.all([save(), db.copyTo(copy(), new AbortController().signal).finally(() => { isDone = true; })]);
    db.close();
    const back = openFile(copy());
    expect(back.get('SELECT count(*) AS n FROM sites')).toEqual({ n: 300 });
    const { n } = back.get<{ n: number }>('SELECT count(*) AS n FROM settings')!;
    expect(n).toBeGreaterThan(0);
    expect(n % 50).toBe(0); // no piece of work is ever half in it
    back.close();
  });
  it('waits for its turn when it is asked for in the middle of something', async () => {
    const db = big();
    let copying: Promise<void> | undefined;
    db.tx(() => {
      copying = db.copyTo(copy(), new AbortController().signal);
      db.run('DELETE FROM sites WHERE id = ?', 's0');
      for (const until = performance.now() + 30; performance.now() < until;); // long enough for it to have a first look
    });
    await copying;
    db.close();
    const back = openFile(copy());
    expect(back.get('SELECT count(*) AS n FROM sites')).toEqual({ n: 299 });
    back.close();
  });
  it('can be given up halfway', async () => {
    const db = big();
    const stop = new AbortController();
    const copying = db.copyTo(copy(), stop.signal);
    stop.abort();
    await expect(copying).rejects.toThrow('aborted');
    expect(db.run('DELETE FROM sites')).toBe(300);
    db.close();
  });
});

describe('a database that can’t be used', () => {
  const file = (): string => join(dir, 'farend.db');
  /** Something worth keeping, spread over a good many pages. */
  const fill = (): void => { const db = openDb(dir); for (let i = 0; i < 40; i++) db.run('INSERT INTO sites VALUES (?, 1, ?)', `s${i}`, 'x'.repeat(5000)); db.close(); };

  it.each([
    ['cut short', (whole: Buffer) => whole.subarray(0, 30_000)],
    ['something else altogether', () => Buffer.from('This was a letter to the council.'.repeat(300))],
    ['damaged in the middle', (whole: Buffer) => Buffer.from(whole).fill('?', 40_960, 49_152)],
    // The site is still there, but looking it up by its id finds nothing.
    ['wrong in the list of ids only', (whole: Buffer) => { const b = Buffer.from(whole); b.write('s3?', b.indexOf('s39')); return b; }],
  ])('is kept as it is when it is %s, and people hear how to go back to a copy', (_, spoil) => {
    fill();
    const spoilt = spoil(readFileSync(file()));
    writeFileSync(file(), spoilt);
    expect(() => openDb(dir)).toThrow(StartProblem);
    expect(() => openDb(dir)).toThrow(`${file()} is damaged. Don’t delete it.`);
    expect(() => openDb(dir)).toThrow('--restore');
    expect(readFileSync(file()).equals(spoilt)).toBe(true);
  });

  it('isn’t replaced by an empty one while its latest changes are still there', () => {
    const db = openDb(dir);
    db.run('INSERT INTO settings VALUES (?, ?)', 'a', '1');
    // What a crash leaves behind: the changes are in the second file, not yet in the first.
    const crashed = join(dir, '..', 'crashed');
    mkdirSync(crashed);
    for (const name of ['farend.db', 'farend.db-wal']) copyFileSync(join(dir, name), join(crashed, name));
    db.close();
    for (const spoil of [() => renameSync(join(crashed, 'farend.db'), join(crashed, 'moved.db')), () => writeFileSync(join(crashed, 'farend.db'), '')]) {
      spoil();
      expect(() => openDb(crashed)).toThrow('farend.db-wal is still there, and it holds the latest changes');
    }
    renameSync(join(crashed, 'moved.db'), join(crashed, 'farend.db'));
    const back = openDb(crashed);
    expect(back.get('SELECT value FROM settings')).toEqual({ value: '1' });
    back.close();
    expect(existsSync(join(crashed, 'farend.db-wal'))).toBe(false);
  });

  it('says when the disk is full', () => {
    expect(() => openDb(dir, ['PRAGMA max_page_count = 3; CREATE TABLE a (x); CREATE TABLE b (x); CREATE TABLE c (x)'])).toThrow(`The disk that ${dir} is on is full. Make some room on it, then try again.`);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('says so when it isn’t allowed to read or write something', () => {
    const locked = join(dir, '..', 'locked');
    mkdirSync(locked, { mode: 0o500 });
    expect(() => openDb(join(locked, 'data'))).toThrow('Farend isn’t allowed to read and write in');
    chmodSync(locked, 0o700);
    fill();
    writeFileSync(`${file()}-wal`, 'x', { mode: 0 });
    expect(() => openDb(dir)).toThrow('Farend isn’t allowed to read and write in');
  });
});
