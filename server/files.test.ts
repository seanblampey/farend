import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoSite } from '../shared/demo/site.ts';
import { makePhoto } from '../shared/make.ts';
import { SiteFile, special } from '../shared/routes.ts';
import type { PhotoOn, Site } from '../shared/schema.ts';
import { MOST_PHOTO, checkFits, fileName, writeSiteFile } from './files.ts';
import type { Photos } from './photos.ts';
import { JPG, PNG, PRIVATE, WEBP, form, jpgWithNotes } from './test-pictures.ts';
import { ASK, addSite, change, read, startKit, until, type Answer, type Kit } from './testkit.ts';

/** Something to do first when the next photo is about to be written. */
const disk = vi.hoisted(() => ({ first: null as (() => Promise<unknown>) | null }));
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof import('node:fs/promises')>();
  return { ...fs, open: async (...a: Parameters<typeof fs.open>) => { const { first } = disk; disk.first = null; await first?.(); return fs.open(...a); } };
});

let kit: Kit;
beforeEach(async () => { kit = await startKit(); });
afterEach(() => kit.close());

const addPhoto = async (site: Site, picture: Buffer, on: PhotoOn, caption: string): Promise<string> =>
  (await kit.editor.send('POST', special.addPhoto(site.id), form([{ name: 'meta', value: JSON.stringify({ on, caption, width: 1, height: 1 }) }, { name: 'photo', value: picture, file: 'a.jpg' }]))).body.id;
const save = (id: string): Promise<Answer> => kit.viewer.send('GET', special.exportSite(id));
const bring = (file: unknown, who = kit.editor): Promise<Answer> => who.call('importSite', {}, { body: file });
const picture = async (siteId: string, id: string): Promise<Buffer> => (await kit.app.inject({ url: special.photo(siteId, id), headers: { cookie: kit.viewer.cookie } })).rawPayload;
const folders = (): string[] => { const f = join(kit.dir, 'photos'); return existsSync(f) ? readdirSync(f) : []; };

async function siteWithPhotos(): Promise<Site> {
  const site = await addSite(kit, 'Saltbush Brewing', 'sample');
  await addPhoto(site, jpgWithNotes(6), { type: 'site' }, 'Front door');
  await addPhoto(site, PNG, { type: 'rack', rackId: site.racks[0].id }, 'The rack');
  await addPhoto(site, WEBP, { type: 'device', deviceId: site.devices[0].id }, '');
  return (await read(kit.viewer, site.id)).site;
}

describe('saving a site to a file', () => {
  it('makes one file with everything in it', async () => {
    const site = await siteWithPhotos();
    const r = await save(site.id);
    expect(r.status).toBe(200);
    expect(r.headers).toMatchObject({ 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="saltbush-brewing.farend.json"' });
    const file = SiteFile.parse(r.body);
    expect(file.site).toEqual(site);
    expect(Object.keys(file.photos).sort()).toEqual(site.photos.map((p) => p.id).sort());
    expect(r.text).not.toContain(PRIVATE);
  });

  it('leaves out saved logins, people and what the network said', async () => {
    const site = await addSite(kit);
    await kit.admin.call('addCredential', {}, { body: { type: 'snmp-community', name: 'Switches', community: 'hush-hush' } });
    const { text } = await save(site.id);
    for (const hidden of ['hush-hush', 'Switches', 'ada@example.com', 'vantage']) expect(text).not.toContain(hidden);
  });

  it('gives it a name any computer can save', () => {
    const named = (name: string): string => fileName({ name } as Site);
    expect([named('Café Zoë / Bar #2'), named('../../etc'), named('東京'), named('"; x="'), named('x'.repeat(200))]).toEqual(['cafe-zoe-bar-2.farend.json', 'etc.farend.json', 'site.farend.json', 'x.farend.json', `${'x'.repeat(60)}.farend.json`]);
  });

  it('takes little room at a time, however big the photos are', async () => {
    const picture = Buffer.from(Array.from({ length: MOST_PHOTO - 1 }, (_, i) => i % 251));
    const site = { ...demoSite(), photos: ['p1', 'p2', 'gone'].map((id) => makePhoto({ id, on: { type: 'site' }, width: 5, height: 5 })) };
    const rows = site.photos.map(({ id }) => ({ id, ext: 'png' as const, bytes: picture.length, hash: '' }));
    const photos = { read: async (_: string, { id }: { id: string }) => { if (id === 'gone') throw new Error('No such file'); return picture; } } as unknown as Photos;
    const pieces: string[] = [];
    for await (const piece of writeSiteFile(site, rows, photos, new Date().toISOString())) pieces.push(piece);
    expect(Math.max(...pieces.slice(0, -1).map((p) => p.length))).toBeLessThan(100_000);
    const file = SiteFile.parse(JSON.parse(pieces.join('')));
    expect(file.site.photos.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(Object.entries(file.photos).map(([id, url]) => [id, Buffer.from(url.replace(/^data:image\/png;base64,/, ''), 'base64').equals(picture)])).toEqual([['p1', true], ['p2', true]]);
  });

  it('says so before starting when it could never be opened again', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, ext: 'jpg' as const, bytes: 10 * 1024 * 1024, hash: '' }));
    expect(() => checkFits(demoSite(), rows)).toThrow('too big to fit in one file');
    expect(() => checkFits(demoSite(), rows.slice(0, 10))).not.toThrow();
  });
});

describe('bringing a site in from a file', () => {
  it('gives back exactly what was saved, in another Farend', async () => {
    const site = await siteWithPhotos();
    const file = (await save(site.id)).body;
    const other = await startKit();
    const back = await other.editor.call('importSite', {}, { body: file });
    expect(back.status).toBe(200);
    const same = (s: Site) => ({ ...s, version: 0, updatedAt: '' });
    expect(same(back.body)).toEqual(same(site));
    for (const p of site.photos) {
      const there = (await other.app.inject({ url: special.photo(back.body.id, p.id), headers: { cookie: other.viewer.cookie } })).rawPayload;
      expect(there.equals(await picture(site.id, p.id))).toBe(true);
    }
    const early = { ...file, exportedAt: new Date(2026, 11, 24, 7, 30).toISOString() }; // still the day before in London
    expect((await other.viewer.call('activity', { id: (await other.editor.call('importSite', {}, { body: early })).body.id })).body[0].text).toBe('Brought in from a file saved on 2026-12-24');
    // And a file made from that is the same again.
    const again = (await other.viewer.send('GET', special.exportSite(back.body.id))).body;
    expect({ ...again, exportedAt: '', site: same(again.site) }).toEqual({ ...file, exportedAt: '', site: same(file.site) });
    await other.close();
  });

  it('makes a separate copy when the site is already here', async () => {
    const site = await siteWithPhotos();
    const file = (await save(site.id)).body;
    const copy = (await bring(file)).body;
    expect(copy.id).not.toBe(site.id);
    expect(copy.photos.map((p: { id: string }) => p.id).filter((id: string) => site.photos.some((p) => p.id === id))).toEqual([]);
    expect(copy.photos.map((p: { caption: string }) => p.caption)).toEqual(site.photos.map((p) => p.caption));
    await change(kit.editor, copy.id, [{ op: 'site.update', patch: { name: 'The copy' } }]);
    await kit.admin.call('removeSite', { id: copy.id });
    expect((await read(kit.viewer, site.id)).site).toEqual(site);
    for (const p of site.photos) expect((await picture(site.id, p.id)).length).toBeGreaterThan(50);
  });

  it('keeps its photos when the same site was removed a moment ago and a scan of it is still stopping', async () => {
    const site = await siteWithPhotos();
    const file = (await save(site.id)).body;
    kit.scanner.deaf = true;
    await kit.editor.call('startScan', { id: site.id }, { body: ASK });
    const removing = kit.admin.call('removeSite', { id: site.id });
    await until(async () => (await kit.viewer.call('site', { id: site.id })).status === 404);
    expect((await bring(file)).body.id).toBe(site.id);
    kit.scanner.runs[0].finish({});
    expect((await removing).status).toBe(200);
    expect(existsSync(join(kit.dir, 'photos', site.id)) && readdirSync(join(kit.dir, 'photos', site.id)).length).toBe(3);
    expect(folders()).toEqual([site.id]);
  });

  it('cleans the photos again and measures them', async () => {
    const site = { ...demoSite(), photos: [makePhoto({ id: 'p1', on: { type: 'site' }, width: 5, height: 5 })] };
    const made = await bring({ farend: 1, exportedAt: new Date().toISOString(), site, photos: { p1: `data:image/png;base64,${jpgWithNotes(6).toString('base64')}` } });
    expect(made.body.photos[0]).toMatchObject({ id: 'p1', width: 8, height: 16 });
    const stored = readFileSync(join(kit.dir, 'photos', made.body.id, 'p1.jpg'));
    expect(stored.includes(PRIVATE)).toBe(false);
  });

  it('is all or nothing', async () => {
    const good = { farend: 1, exportedAt: new Date().toISOString(), site: { ...demoSite(), photos: [makePhoto({ id: 'p1', on: { type: 'site' }, width: 5, height: 5 }), makePhoto({ id: 'p2', on: { type: 'site' }, width: 5, height: 5 })] }, photos: { p1: `data:image/jpeg;base64,${JPG.toString('base64')}`, p2: `data:image/png;base64,${PNG.toString('base64')}` } };
    const { site } = good;
    const refused = async (file: object): Promise<string> => {
      const r = await bring(file);
      expect([r.status, r.body.error]).toEqual([400, 'bad-request']);
      expect((await kit.viewer.call('sites')).body).toEqual([]);
      expect(folders()).toEqual([]);
      return r.body.message;
    };
    expect(await refused({ ...good, photos: { p1: good.photos.p1 } })).toMatch(/lists a photo that isn’t inside it/);
    expect(await refused({ ...good, photos: { ...good.photos, p2: 'data:image/png;base64,AAAA' } })).toMatch(/One of the photos in this file is damaged/);
    expect(await refused({ ...good, photos: { ...good.photos, p2: 'data:image/svg+xml,<svg/>' } })).toMatch(/damaged/);
    expect(await refused({ ...good, site: { ...site, devices: [...site.devices, site.devices[0]] } })).toMatch(/^This file doesn’t add up, so it wasn’t used\. That device has already been added\.$/);
    expect(await refused({ ...good, site: { ...site, cables: [...site.cables, { ...site.cables[0], id: 'c_twin' }] } })).toMatch(/already has a cable in it/);
    expect(await refused({ ...good, site: { ...site, photos: site.photos.map((p) => ({ ...p, on: { type: 'rack', rackId: 'k_gone' } })) } })).toMatch(/What that photo is of is no longer there/);
    expect(await refused({ ...good, site: { ...site, photos: [{ ...site.photos[0], id: 'constructor' }] }, photos: { constructor: good.photos.p1 } })).toMatch(/./);
    expect(await refused({ ...good, site: { ...site, schema: 2 } })).toMatch(/./);
    expect(await refused({ ...good, farend: 2 })).toMatch(/./);
    expect(await refused({ hello: 'there' })).toMatch(/./);
    expect((await bring(good)).status).toBe(200);
  });

  it('comes to nothing when whoever brought it is removed before it is done', async () => {
    const file = (await save((await siteWithPhotos()).id)).body;
    const before = [folders(), (await kit.viewer.call('sites')).body.length];
    disk.first = () => kit.admin.call('removePerson', { id: kit.editor.user?.id ?? '' });
    expect((await bring(file)).body).toEqual({ error: 'signed-out', message: 'Sign in to do that.' });
    expect([folders(), (await kit.viewer.call('sites')).body.length]).toEqual(before);
  });

  it('never uses an id from the file to name a file somewhere else', async () => {
    const file = { farend: 1, exportedAt: new Date().toISOString(), site: { ...demoSite(), id: 'CON', photos: [makePhoto({ id: 'NUL', on: { type: 'site' }, width: 5, height: 5 })] }, photos: { NUL: `data:image/jpeg;base64,${JPG.toString('base64')}` } };
    const made = (await bring(file)).body;
    expect(made.id).toMatch(/^s_/);
    expect(made.photos[0].id).toMatch(/^p_/);
    expect(folders()).toEqual([made.id]);
    expect((await bring({ ...file, site: { ...file.site, id: '../../x' } })).status).toBe(400);
  });

  it('works on one file at a time', async () => {
    const site = await siteWithPhotos();
    const file = (await save(site.id)).body;
    const both = await Promise.all([bring(file), bring(file, kit.admin)]);
    expect(both.map((r) => [r.status, r.body.error])).toContainEqual([409, 'busy']);
    expect(both.map((r) => r.status)).toContain(200);
  });
});
