import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { special } from '../shared/routes.ts';
import type { Site } from '../shared/schema.ts';
import { JPG, PNG, PRIVATE, WEBP, form, jpgWithNotes } from './test-pictures.ts';
import { DAY, addSite, change, read, startKit, type Answer, type Client, type Kit } from './testkit.ts';

let kit: Kit;
let site: Site;
beforeEach(async () => { kit = await startKit(); site = await addSite(kit); });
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
  it('sweeps away what a power cut left half done, and nothing else', async () => {
    const { id } = (await send(kit.editor, JPG)).body;
    const old = new Date(Date.now() - 8 * DAY);
    const put = (path: string, when: Date): string => { const f = join(kit.dir, 'photos', path); mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, 'x'); utimesSync(f, when, when); utimesSync(join(f, '..'), when, when); return f; };
    const gone = [put(`${site.id}/p_half.jpg.part`, old), put(`${site.id}/p_unknown.jpg`, old), put('import-w1/p_one.png', old)];
    const kept = [put(`${site.id}/p_new.jpg`, new Date()), put('@eaDir/thumbnail.jpg@x', old), put(`${site.id}/notes.txt`, old), join(folder(), `${id}.jpg`)];
    await kit.restart();
    expect(gone.filter((f) => existsSync(f))).toEqual([]);
    expect(kept.filter((f) => !existsSync(f))).toEqual([]);
    expect(kit.logs).toEqual([]);
  });

  it('says a photo isn’t there when its file has been lost', async () => {
    const { id } = (await send(kit.editor, JPG)).body;
    rmSync(join(folder(), `${id}.jpg`));
    expect(said(await get(kit.viewer, id))).toEqual([404, 'not-found']);
  });
});
