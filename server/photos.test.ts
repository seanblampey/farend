import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { special } from '../shared/routes.ts';
import type { Site } from '../shared/schema.ts';
import { JPG, PNG, PRIVATE, WEBP, form, jpgWithNotes } from './test-pictures.ts';
import { DAY, PASSWORD, addSite, change, read, startKit, type Answer, type Client, type Kit } from './testkit.ts';

/** While `isFull` is set, a file takes a few bytes and then there is no room for the rest. */
const disk = vi.hoisted(() => ({ isFull: false }));
vi.mock('node:fs/promises', async (original) => {
  const { open, ...rest } = await original<typeof import('node:fs/promises')>();
  return {
    ...rest,
    open: async (...a: Parameters<typeof open>) => {
      const file = await open(...a);
      if (disk.isFull) file.writeFile = async () => { await file.write('half'); throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }); };
      return file;
    },
  };
});

let kit: Kit;
let site: Site;
beforeEach(async () => { disk.isFull = false; kit = await startKit(); site = await addSite(kit); });
afterEach(() => kit.close());
const said = (r: Answer): [number, string] => [r.status, r.body.error];

const META = { on: { type: 'site' }, caption: 'The cellar', width: 9999, height: 1 };
const send = (who: Client, picture: Buffer | null, meta: unknown = META, more: { file?: string; type?: string; last?: boolean } = {}): Promise<Answer> => {
  const parts = [
    ...(meta === null ? [] : [{ name: 'meta', value: typeof meta === 'string' ? meta : JSON.stringify(meta) }]),
    ...(picture ? [{ name: 'photo', value: picture, file: more.file ?? 'IMG_1234.jpg', type: more.type ?? 'image/jpeg' }] : []),
  ];
  return who.send('POST', special.addPhoto(site.id), form(more.last ? parts.reverse() : parts));
};
const get = (who: Client, id: string, headers = {}): Promise<Answer> => who.send('GET', special.photo(site.id, id), { headers });
const folder = (): string => join(kit.dir, 'photos', site.id);
const files = (): string[] => (existsSync(folder()) ? readdirSync(folder()).sort() : []);

describe('adding a photo', () => {
  it('puts it on the site, cleaned and measured, under a name of our own', async () => {
    const r = await send(kit.editor, jpgWithNotes(6), META, { file: '../../../evil.html', type: 'text/html' });
    expect(r.body).toMatchObject({ on: { type: 'site' }, caption: 'The cellar', width: 8, height: 16, by: 'Eddie Editor' });
    expect(files()).toEqual([`${r.body.id}.jpg`]);
    expect(readFileSync(join(folder(), files()[0])).includes(PRIVATE)).toBe(false);
    if (process.platform !== 'win32') expect(statSync(join(folder(), files()[0])).mode & 0o777).toBe(0o600);
    const { site: now } = await read(kit.viewer, site.id);
    expect([now.version, now.photos]).toEqual([2, [r.body]]);
    expect((await kit.viewer.call('activity', { id: site.id })).body[0]).toMatchObject({ who: 'Eddie Editor', version: 2 });
  });

  it.each([['jpg', JPG, 'image/jpeg'], ['png', PNG, 'image/png'], ['webp', WEBP, 'image/webp']] as const)('serves a %s safely, and only to people signed in', async (_, picture, type) => {
    const { id } = (await send(kit.editor, picture, META, { type: 'application/octet-stream' })).body;
    const r = await get(kit.viewer, id);
    expect(r.status).toBe(200);
    expect(r.headers).toMatchObject({ 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-cache', 'content-disposition': 'inline', 'content-length': String(picture.length) });
    const etag = String(r.headers.etag);
    expect((await get(kit.viewer, id, { 'if-none-match': `"other", W/${etag}` })).status).toBe(304);
    expect((await get(kit.viewer, id, { 'if-none-match': '"other"' })).status).toBe(200);
    expect(said(await get(kit.stranger(), id))).toEqual([401, 'signed-out']);
    const other = await addSite(kit, 'Another');
    expect((await kit.viewer.send('GET', special.photo(other.id, id))).status).toBe(404);
  });

  it('takes the picture and its details in either order', async () => {
    expect((await send(kit.editor, PNG, META, { last: true })).status).toBe(200);
  });

  it('says what was wrong, and leaves nothing behind', async () => {
    expect((await send(kit.editor, null)).body.message).toBe('Choose a photo to add.');
    expect((await send(kit.editor, Buffer.alloc(0))).body.message).toBe('Choose a photo to add.');
    expect((await send(kit.editor, Buffer.from('<script>alert(1)</script>'.padEnd(80)))).body.message).toBe('That file isn’t a photo Farend can use. Choose a JPEG, PNG or WebP.');
    expect((await send(kit.editor, JPG, null)).status).toBe(400);
    expect((await send(kit.editor, JPG, '{"on":')).body.message).toBe('The details sent with that photo were damaged. Try again.');
    expect((await send(kit.editor, JPG, { ...META, caption: 'x'.repeat(161) })).body.message).toBe('The caption is too long. The most is 160 characters.');
    expect(said(await send(kit.editor, JPG, { ...META, on: { type: 'device', deviceId: 'd_gone' } }))).toEqual([409, 'missing']);
    expect((await kit.editor.send('POST', special.addPhoto(site.id), { body: META })).body.message).toBe('Choose a photo to add.');
    expect(said(await send(kit.viewer, JPG))).toEqual([403, 'not-allowed']);
    expect(files()).toEqual([]);
    expect((await read(kit.viewer, site.id)).site.version).toBe(1);
  });

  it('leaves no half a photo behind on a full disk, where it would take the last of the room', async () => {
    disk.isFull = true;
    expect(said(await send(kit.editor, JPG))).toEqual([507, 'disk-full']);
    expect(files()).toEqual([]);
    disk.isFull = false;
    expect((await send(kit.editor, JPG)).status).toBe(200);
  });

  it('stops at 15 MB', async () => {
    const big = (extra: number): Buffer => Buffer.concat([JPG, Buffer.alloc(15 * 1024 * 1024 - JPG.length + extra)]);
    expect((await send(kit.editor, big(0))).status).toBe(200);
    const r = await send(kit.editor, big(1));
    expect([...said(r), r.body.message]).toEqual([413, 'too-big', 'That is too big to send. The most Farend takes here is 15 MB.']);
  });
});

describe('taking a photo away', () => {
  const remove = (id: string): Promise<Answer> => change(kit.editor, site.id, [{ op: 'photo.remove', id }]);

  it('can be undone for a week, then the file goes for good', async () => {
    const [kept, dropped] = [(await send(kit.editor, JPG)).body, (await send(kit.editor, PNG)).body];
    await remove(dropped.id);
    expect((await get(kit.viewer, dropped.id)).status).toBe(404);
    kit.clock.pass(6 * DAY);
    await kit.restart(); // clears up as it starts
    expect((await change(kit.editor, site.id, [{ op: 'photo.add', photo: dropped }])).status).toBe(200);
    expect((await get(kit.viewer, dropped.id)).status).toBe(200);

    await remove(dropped.id);
    kit.clock.pass(8 * DAY);
    await kit.restart();
    expect(files()).toEqual([`${kept.id}.jpg`]);
    const late = await change(kit.editor, site.id, [{ op: 'photo.add', photo: dropped }]);
    expect(late.body.message).toBe('Farend no longer has the picture for that photo, so it can’t be put back.');
    expect((await get(kit.viewer, kept.id)).status).toBe(200);
  });

  it('goes with the device it was of, and comes back with it', async () => {
    const office = await addSite(kit, 'Office', 'office');
    site = office;
    const device = office.devices[0];
    const photo = (await send(kit.editor, JPG, { ...META, on: { type: 'device', deviceId: device.id } })).body;
    await change(kit.editor, site.id, [{ op: 'device.remove', id: device.id }]);
    expect((await get(kit.viewer, photo.id)).status).toBe(404);
    await change(kit.editor, site.id, [{ op: 'device.add', device }, { op: 'photo.add', photo }]);
    expect((await get(kit.viewer, photo.id)).status).toBe(200);
  });

  it('happens to all of them when the site is removed', async () => {
    await send(kit.editor, JPG);
    await kit.admin.call('removeSite', { id: site.id });
    expect(existsSync(folder())).toBe(false);
  });
});

describe('clearing up', () => {
  const saved = (name: string): string => join(kit.dir, name);
  /** Farend clears up as it starts, and once a day after that. */
  const run = async (days: number): Promise<void> => { for (let n = 0; n < days; n++) { kit.clock.pass(DAY); await kit.restart(); } };
  /** Stops Farend and keeps its database under another name. */
  const keepAs = async (name: string): Promise<void> => { await kit.app.close(); copyFileSync(saved('farend.db'), saved(name)); kit.clock.pass(1000); await kit.restart(); };
  /** Starts Farend with another database in the place of its own, or with none. */
  const startWith = async (name: string | null): Promise<void> => {
    await kit.app.close();
    rmSync(saved('farend.db'));
    if (name) copyFileSync(saved(name), saved('farend.db'));
    kit.clock.pass(1000);
    await kit.restart();
  };

  it('keeps every photo for a week when an older database is put in, even one removed at the time', async () => {
    const back = (await send(kit.editor, JPG)).body;
    await change(kit.editor, site.id, [{ op: 'photo.remove', id: back.id }]);
    await keepAs('older.db');
    await change(kit.editor, site.id, [{ op: 'photo.add', photo: back }]);
    const later = (await send(kit.editor, PNG)).body;
    const both = [`${back.id}.jpg`, `${later.id}.png`].sort();
    kit.clock.pass(20 * DAY);
    await keepAs('right.db');

    await startWith('older.db');
    await run(6);
    expect(files()).toEqual(both);
    await startWith('right.db');
    await run(9);
    expect(files()).toEqual(both);
    for (const p of [back, later]) expect((await get(await kit.signIn('vera@example.com'), p.id)).status).toBe(200);

    // The week starts when nobody needs them, and doesn't go on from last time.
    await startWith('older.db');
    await run(6);
    expect(files()).toEqual(both);
    await run(2);
    expect(files()).toEqual([]);
    expect(kit.logs).toEqual(['Cleared away 2 photos nobody had needed for a week.']);
  });

  it('keeps them for as long as the database is an empty one, until somebody starts again with it', async () => {
    await send(kit.editor, JPG);
    kit.clock.pass(20 * DAY);
    await startWith(null);
    await run(10);
    expect(files()).toHaveLength(1);
    await kit.stranger().call('setup', {}, { body: { name: 'Ada Admin', email: 'ada@example.com', password: PASSWORD, code: kit.app.farend.setupCode() } });
    await run(7);
    expect(files()).toHaveLength(1);
    await run(2);
    expect(files()).toEqual([]);
  });

  it('sweeps away what a power cut left half done after a week, and nothing else', async () => {
    const { id } = (await send(kit.editor, JPG)).body;
    const old = new Date(Date.now() - 8 * DAY);
    const put = (path: string): string => { const f = join(kit.dir, 'photos', path); mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, 'x'); utimesSync(f, old, old); utimesSync(join(f, '..'), old, old); return f; };
    const gone = [put(`${site.id}/p_half.jpg.part`), put(`${site.id}/p_unknown.jpg`), put('import-w1/p_one.png')];
    const kept = [put('@eaDir/thumbnail.jpg@x'), put(`${site.id}/notes.txt`), join(folder(), `${id}.jpg`)];
    await run(1); // sees them for the first time
    await run(7);
    expect([...gone, ...kept].filter((f) => !existsSync(f))).toEqual([]);
    await run(1);
    expect(gone.filter((f) => existsSync(f))).toEqual([]);
    expect(kept.filter((f) => !existsSync(f))).toEqual([]);
    expect(kit.logs).toEqual(['Cleared away 3 photos nobody had needed for a week.']);
  });

  it('isn’t hurried by a clock that jumps ahead, as on a small computer that has just been started', async () => {
    const spare = join(folder(), 'p_spare.jpg');
    mkdirSync(folder(), { recursive: true });
    writeFileSync(spare, 'x');
    await run(1);
    kit.clock.pass(300 * DAY);
    await run(5);
    expect(existsSync(spare)).toBe(true);
    await run(3);
    expect(existsSync(spare)).toBe(false);
  });

  describe('while a copy of the database lists a photo', () => {
    const copy = (): string => saved('copies/farend-2026-12-20.db');
    beforeEach(() => mkdirSync(saved('copies')));

    it('keeps it, whether the photo or its whole site was removed, and lets it go with the copy', async () => {
      const { id } = (await send(kit.editor, JPG)).body;
      await keepAs('copies/farend-2026-12-20.db');
      await change(kit.editor, site.id, [{ op: 'photo.remove', id }]);
      await run(10);
      expect(files()).toEqual([`${id}.jpg`]);
      await kit.admin.call('removeSite', { id: site.id });
      await run(10);
      expect(files()).toEqual([`${id}.jpg`]);
      expect(kit.logs).toEqual([]);
      rmSync(copy());
      await run(1);
      expect(files()).toEqual([]);
    });

    it('keeps it when that site comes back from a file without it', async () => {
      const { id } = (await send(kit.editor, JPG)).body;
      await keepAs('copies/farend-2026-12-20.db');
      await change(kit.editor, site.id, [{ op: 'photo.remove', id }]);
      const other = (await send(kit.editor, PNG)).body;
      const file = (await kit.viewer.send('GET', special.exportSite(site.id))).body;
      await kit.admin.call('removeSite', { id: site.id });
      expect((await kit.admin.call('importSite', {}, { body: file })).body.id).toBe(site.id);
      expect(files()).toEqual([`${id}.jpg`, `${other.id}.png`].sort());
      expect((await get(kit.viewer, other.id)).status).toBe(200);
    });

    it('isn’t put off by a damaged copy, and clears nothing away while there is one it can’t read', async () => {
      await send(kit.editor, JPG);
      writeFileSync(copy(), 'not a database, or not any more'.repeat(50));
      await kit.admin.call('removeSite', { id: site.id });
      expect(existsSync(folder())).toBe(false);
      const spare = join(kit.dir, 'photos', 'import-w1', 'p_spare.jpg');
      mkdirSync(join(spare, '..'));
      writeFileSync(spare, 'x');
      rmSync(copy());
      mkdirSync(copy());
      await run(10);
      expect(existsSync(spare)).toBe(true);
      expect(kit.logs.at(-1)).toContain('Old photos could not be cleared away');
    });
  });

  it('says a photo isn’t there when its file has been lost', async () => {
    const { id } = (await send(kit.editor, JPG)).body;
    rmSync(join(folder(), `${id}.jpg`));
    expect(said(await get(kit.viewer, id))).toEqual([404, 'not-found']);
  });
});
