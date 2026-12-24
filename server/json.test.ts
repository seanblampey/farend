import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { demoSite } from '../shared/demo/site.ts';
import { makePhoto } from '../shared/make.ts';
import { routes, special } from '../shared/routes.ts';
import { liftPhotos, putBack } from './json.ts';
import { JPG } from './test-pictures.ts';
import { addSite, startKit, type Answer, type Client, type Kit } from './testkit.ts';

/** A real picture that takes up about this many letters in a file. */
const picture = (letters: number): Buffer => Buffer.concat([JPG.subarray(0, -2), Buffer.alloc(Math.floor(letters * 0.75) - JPG.length, 0x55), JPG.subarray(-2)]);
const urlOf = (bytes: Buffer): string => `data:image/jpeg;base64,${bytes.toString('base64')}`;
const [BIG, OTHER, SMALL] = [30_000, 40_000, 2000].map((letters) => urlOf(picture(letters)));

describe('taking the photos out of a file before it is read', () => {
  const read = (text: string): { rest: any; photos: string[]; whole: (url: string) => string } => {
    const { rest, photos } = liftPhotos(Buffer.from(text));
    return { rest: JSON.parse(rest.toString()), photos: photos.map(String), whole: (url) => putBack(url, photos) };
  };

  it('leaves everything else as it was, and each photo can be found again', () => {
    const file = { photos: { a: BIG, b: SMALL, c: OTHER }, site: { name: 'Café “Saltbush” 醸造所', notes: 'He said "data:image/" to me' } };
    for (const text of [JSON.stringify(file), JSON.stringify(file, null, 2)]) {
      const { rest, photos, whole } = read(text);
      expect(photos).toEqual([BIG, OTHER]);
      expect(rest).toEqual({ ...file, photos: { a: expect.stringMatching(/^data:image\/.{1,20}$/), b: SMALL, c: expect.stringMatching(/^data:image\/.{1,20}$/) } });
      expect(Object.values(rest.photos).map((url) => whole(url as string))).toEqual([BIG, SMALL, OTHER]);
    }
  });

  it('leaves alone what isn’t plainly a photo', () => {
    const slashes = JSON.stringify({ a: BIG }).replaceAll('/', '\\/').replace('data:image\\/', 'data:image/'); // how some programs write it
    expect(slashes).toContain('\\/');
    const quoted = JSON.stringify({ notes: `They sent me ${JSON.stringify(BIG)}` });
    for (const text of [slashes, quoted, JSON.stringify({ a: `see ${BIG}` }), '{}', '']) expect(liftPhotos(Buffer.from(text))).toEqual({ rest: Buffer.from(text), photos: [] });
    expect(liftPhotos(Buffer.from(JSON.stringify({ a: BIG }).slice(0, -5))).photos).toEqual([]); // cut short
  });

  it('never takes something for a photo that a site may hold', () => {
    const note = `data:image/${'醸'.repeat(3989)}`;
    expect(note).toHaveLength(4000);
    expect(liftPhotos(Buffer.from(JSON.stringify({ notes: note }))).photos).toEqual([]);
  });

  it('finds nothing at all behind a number that isn’t there', () => {
    const { rest, photos } = liftPhotos(Buffer.from(JSON.stringify({ a: BIG })));
    const { a } = JSON.parse(rest.toString());
    expect(putBack(a.replace('0', '7'), photos)).toBe('');
    expect(putBack(a, [])).toBe('');
    expect(putBack(SMALL, photos)).toBe(SMALL);
  });
});

describe('sending Farend something', () => {
  let kit: Kit;
  beforeEach(async () => { kit = await startKit(); });
  afterEach(() => kit.close());
  const send = (who: Client, method: string, path: string, body: string | Buffer, headers: Record<string, string> = {}): Promise<Answer> => who.send(method, path, { body: Buffer.from(body), headers: { 'content-type': 'application/json', ...headers } });

  it('is refused when it is far bigger to open than it was to send', async () => {
    const { id } = await addSite(kit);
    const { token } = (await kit.admin.call('addProbe', { id }, { body: { name: 'Pi in the cellar' } })).body;
    const crumbs = `{"farend":1,"ops":[${'{},'.repeat(2_600_000)}0]}`;
    for (const [who, path, headers] of [[kit.editor, routes.importSite.path, {}], [kit.editor, `/api/sites/${id}/changes`, {}], [kit.stranger(), routes.probeReport.path, { authorization: `Bearer ${token}` }]] as const) {
      const r = await send(who, 'POST', path, crumbs, headers);
      expect([path, r.status, r.body]).toEqual([path, 413, { error: 'too-big', message: 'There is more in that than Farend can take in at once.' }]);
    }
    expect(kit.logs).toEqual([]);
  });

  it('is only read when it is JSON, and nothing at all is fine too', async () => {
    const { id } = await addSite(kit);
    expect((await send(kit.editor, 'DELETE', `/api/sites/${id}/scan`, '')).status).toBe(200);
    expect((await send(kit.editor, 'POST', '/api/sites', '{"name":')).body.message).toBe('That request arrived damaged. Try again.');
    expect((await send(kit.editor, 'POST', '/api/sites', '{"name":"x","__proto__":{"a":1}}')).status).toBe(400);
    expect((await send(kit.editor, 'POST', '/api/sites', 'name=x', { 'content-type': 'text/plain' })).status).toBe(415);
    const site = { name: 'Café “Saltbush”', code: '', address: '', starter: 'blank' };
    expect((await send(kit.editor, 'POST', '/api/sites', `﻿${JSON.stringify(site)}`)).body.name).toBe(site.name);
  });

  it('brings big photos in whole, however the file was written', async () => {
    const pictures = [picture(30_000), picture(2_000_000), picture(900)];
    const site = { ...demoSite(), name: 'Café “Saltbush” 醸造所', photos: pictures.map((_, i) => makePhoto({ id: `p${i}`, on: { type: 'site' }, width: 5, height: 5 })) };
    const file = { farend: 1, exportedAt: new Date().toISOString(), site, photos: Object.fromEntries(pictures.map((p, i) => [`p${i}`, urlOf(p)])) };
    const plain = JSON.stringify(file);
    for (const text of [plain, JSON.stringify(file, null, 2), plain.replaceAll('/', '\\/')]) {
      const made = await send(kit.editor, 'POST', routes.importSite.path, text);
      expect([made.status, made.body.name]).toEqual([200, site.name]);
      for (const [i, p] of (made.body.photos as { id: string }[]).entries()) {
        const { rawPayload } = await kit.app.inject({ url: special.photo(made.body.id, p.id), headers: { cookie: kit.viewer.cookie } });
        expect(rawPayload.equals(pictures[i])).toBe(true);
      }
    }
  });

  it('says so when a photo in a file is too big, or isn’t there', async () => {
    const site = { ...demoSite(), photos: [makePhoto({ id: 'p0', on: { type: 'site' }, width: 5, height: 5 })] };
    const bring = (p0: string): Promise<Answer> => send(kit.editor, 'POST', routes.importSite.path, JSON.stringify({ farend: 1, exportedAt: new Date().toISOString(), site, photos: { p0 } }));
    expect((await bring(urlOf(picture(21_000_000)))).body.message).toBe('One of the photos in this file is bigger than 15 MB. Make it smaller, then save the file again.');
    const { rest } = liftPhotos(Buffer.from(JSON.stringify({ a: BIG })));
    expect((await bring(JSON.parse(rest.toString()).a)).body.message).toBe('This file lists a photo that isn’t inside it, so it may be damaged. Try another copy of the file.');
  });
});
