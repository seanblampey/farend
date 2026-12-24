import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { special } from '../shared/routes.ts';
import { dayOf } from '../shared/make.ts';
import { createCopies } from './copies.ts';
import { openFile, type Db } from './db.ts';
import { JPG, form } from './test-pictures.ts';
import { DAY, HOUR, PASSWORD, addSite, change, startKit, until, type Kit } from './testkit.ts';

const disk = vi.hoisted(() => ({ free: Infinity }));
vi.mock('node:fs', async (original) => {
  const { statfsSync, ...rest } = await original<typeof import('node:fs')>();
  return { ...rest, statfsSync: (path: string) => ({ ...statfsSync(path), bsize: 1, bavail: disk.free }) };
});

let kit: Kit;
beforeEach(() => { disk.free = Infinity; });
afterEach(() => kit.close());
const folder = (): string => join(kit.dir, 'copies');
const names = (): string[] => (existsSync(folder()) ? readdirSync(folder()).sort() : []);
const named = (at: number): string => `farend-${dayOf(at)}.db`;
const NOON = new Date(2026, 11, 20, 12).getTime();
/** Waits for today's. */
const made = (): Promise<void> => until(() => names().includes(named(kit.clock.now)));
const quiet = (): Promise<void> => new Promise((r) => setTimeout(r, 60));

describe('the nightly copy', () => {
  it('is made soon after the start and then once a day, and the newest seven stay', async () => {
    kit = await startKit({ copyMs: 5 });
    await made();
    expect(names()).toEqual([named(kit.clock.now)]);
    const site = await addSite(kit);
    kit.clock.now = NOON;
    for (let day = 0; day < 9; day++) {
      await made();
      kit.clock.pass(DAY);
    }
    expect(names()).toEqual([22, 23, 24, 25, 26, 27, 28].map((day) => `farend-2026-12-${day}.db`));
    if (process.platform !== 'win32') expect([folder(), join(folder(), names()[0])].map((f) => (statSync(f).mode & 0o777).toString(8))).toEqual(['700', '600']);
    const copy = openFile(join(folder(), names()[0]));
    expect(copy.all('SELECT name FROM users ORDER BY name')).toEqual([{ name: 'Ada Admin' }, { name: 'Eddie Editor' }, { name: 'Vera Viewer' }]);
    expect(copy.all('SELECT id FROM sites')).toEqual([{ id: site.id }]);
    copy.close();
    expect(kit.logs).toEqual([]);
  });

  it('counts one with a date still to come as the oldest, because it was made while the clock was wrong', async () => {
    kit = await startKit();
    await kit.app.close();
    mkdirSync(folder());
    const before = [14, 15, 16, 17, 18, 19].map((day) => `farend-2026-12-${day}.db`);
    for (const name of [...before, 'farend-2031-01-01.db', 'farend-2026-12-02-replaced.db']) writeFileSync(join(folder(), name), 'a copy');
    kit = await startKit({ dataDir: kit.dir, people: false, copyMs: 5, now: () => NOON });
    await until(() => !names().includes('farend-2031-01-01.db'));
    expect(names()).toEqual(['farend-2026-12-02-replaced.db', ...before, named(NOON)]);
  });

  it('waits until somebody has an account, so an empty database never pushes good copies out', async () => {
    kit = await startKit({ copyMs: 5, people: false });
    await quiet();
    expect(names()).toEqual([]);
    await kit.stranger().call('setup', {}, { body: { name: 'Ada Admin', email: 'ada@example.com', password: PASSWORD, code: kit.app.farend.setupCode() } });
    await made();
  });

  it('takes the place of what a power cut left half done', async () => {
    kit = await startKit();
    await kit.app.close();
    mkdirSync(folder());
    for (const end of ['', '-journal', '-wal']) writeFileSync(join(folder(), `unfinished.db${end}`), 'half a copy');
    kit = await startKit({ dataDir: kit.dir, people: false, copyMs: 5 });
    await made();
    expect(names()).toEqual([named(kit.clock.now)]);
  });

  it('can be put back by hand without costing a photo that was put back since', async () => {
    kit = await startKit({ copyMs: 5 });
    kit.clock.now = NOON;
    const site = await addSite(kit);
    const photo = (await kit.editor.send('POST', special.addPhoto(site.id), form([{ name: 'meta', value: JSON.stringify({ on: { type: 'site' }, caption: '', width: 1, height: 1 }) }, { name: 'photo', value: JPG, file: 'a.jpg' }]))).body;
    await change(kit.editor, site.id, [{ op: 'photo.remove', id: photo.id }]);
    for (let day = 0; day < 8; day++) {
      kit.clock.pass(DAY);
      await kit.restart();
      await made();
    }
    expect((await change(kit.editor, site.id, [{ op: 'photo.add', photo }])).status).toBe(200);
    await kit.app.close();
    copyFileSync(join(folder(), named(kit.clock.now)), join(kit.dir, 'farend.db'));
    kit.clock.pass(HOUR);
    await kit.restart();
    expect(readdirSync(join(kit.dir, 'photos', site.id))).toEqual([`${photo.id}.jpg`]);
  });
});

describe('a copy that can’t be made', () => {
  /** Copies made by hand, with something else in the place of the real copying. */
  const start = async (copyTo: Db['copyTo']) => {
    kit = await startKit();
    kit.clock.now = NOON;
    mkdirSync(folder());
    writeFileSync(join(folder(), 'farend-2026-12-19.db'), 'yesterday’s');
    let tries = 0;
    const db = { get: () => ({}), copyTo: (...a: Parameters<Db['copyTo']>) => { tries += 1; return copyTo(...a); } } as unknown as Db;
    const copies = createCopies({ db, dataDir: kit.dir, now: () => kit.clock.now, log: (line) => kit.logs.push(line), everyMs: 2 });
    return { copies, tries: () => tries };
  };

  it('is one line in the log a day, and is tried again every hour', async () => {
    const { copies, tries } = await start(async (file) => { writeFileSync(file, 'half'); throw Object.assign(new Error('disk I/O error'), { errcode: 10 }); });
    await until(() => kit.logs.length === 1);
    await quiet();
    expect(tries()).toBe(1);
    for (const n of [2, 3]) { kit.clock.pass(HOUR); await until(() => tries() === n); }
    kit.clock.now = NOON - 30 * DAY; // the clock is put right
    await until(() => tries() === 4);
    await copies.stop();
    expect(kit.logs).toHaveLength(2);
    expect(kit.logs[0]).toMatch(/^Today’s copy of the database could not be made\. The disk that .* is on may be failing/);
    expect(names()).toEqual(['farend-2026-12-19.db']);
  });

  it('never takes the place of a good one when the database is damaged', async () => {
    const { copies } = await start(async (file) => { writeFileSync(file, 'this is no database'.repeat(300)); });
    await until(() => kit.logs.length === 1);
    await copies.stop();
    expect(kit.logs[0]).toContain('farend.db is damaged. Don’t delete it.');
    expect(names()).toEqual(['farend-2026-12-19.db']);
  });

  it('is given up when Farend stops, without a word', async () => {
    const { copies, tries } = await start((file, signal) => new Promise((_, reject) => { writeFileSync(file, 'half'); signal.addEventListener('abort', () => reject(signal.reason)); }));
    await until(() => tries() === 1);
    await copies.stop();
    await quiet();
    expect([tries(), names(), kit.logs]).toEqual([1, ['farend-2026-12-19.db'], []]);
  });

  it('isn’t begun when it would take the last of the room', async () => {
    disk.free = 1000;
    const { copies, tries } = await start(async () => {});
    await until(() => kit.logs.length === 1);
    await copies.stop();
    expect(tries()).toBe(0);
    expect(kit.logs[0]).toContain('There is too little room left on the disk');
  });
});
