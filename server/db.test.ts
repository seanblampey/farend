import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StartProblem } from './config.ts';
import { openDb } from './db.ts';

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
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('says so when it isn’t allowed to write', () => {
    const locked = join(dir, '..', 'locked');
    mkdirSync(locked, { mode: 0o500 });
    expect(() => openDb(join(locked, 'data'))).toThrow('Farend isn’t allowed to write there');
    chmodSync(locked, 0o700);
  });
});
