import { StatementSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { special } from '../shared/routes.ts';
import type { Site } from '../shared/schema.ts';
import { JPG, form } from './test-pictures.ts';
import { DAY, addSite, change, listen, read, startKit, until, type Kit } from './testkit.ts';

let kit: Kit;
let site: Site;
beforeEach(async () => { kit = await startKit(); site = await addSite(kit); });
afterEach(async () => { vi.restoreAllMocks(); await kit.close(); });

/** From here on the database turns every change away, the way SQLite says it. */
const cannotSave = (errcode: number, message: string): void => {
  vi.spyOn(StatementSync.prototype, 'run').mockImplementation(() => { throw Object.assign(new Error(message), { code: 'ERR_SQLITE_ERROR', errcode }); });
};
const notes = (): string[] => kit.logs.filter((line) => line.startsWith('Who was here'));

describe('looking while nothing can be saved', () => {
  it.each([
    ['the disk is full', 13, 'database or disk is full', 507, 'The disk is full, so that could not be saved. Free up some space where Farend is running, then try again.'],
    ['the disk may only be read', 8, 'attempt to write a readonly database', 507, 'Farend isn’t allowed to save anything in its data folder. Its disk may have been locked after a fault. Look into that where Farend is running, then try again.'],
    ['the disk is failing', 778, 'disk I/O error', 507, 'The disk Farend keeps its data on isn’t working properly, so that could not be saved. Save a copy of your sites while you still can, then have that disk looked at.'],
  ])('goes on when %s, and only changes are refused', async (_, errcode, message, refused, why) => {
    const photo = (await kit.editor.send('POST', special.addPhoto(site.id), form([{ name: 'meta', value: JSON.stringify({ on: { type: 'site' }, caption: '', width: 1, height: 1 }) }, { name: 'photo', value: JPG, file: 'a.jpg' }]))).body.id;
    const token = (await kit.editor.call('setShare', { id: site.id }, { body: { on: true, details: true, fresh: false } })).body.url.split('/s/')[1];
    const login = (await kit.admin.call('addCredential', {}, { body: { type: 'snmp-community', name: 'Switches', community: 'example' } })).body.id;
    kit.clock.pass(2 * DAY); // so there is a visit to note, and a sign-in to make last longer
    cannotSave(errcode, message);

    const looks = [
      await kit.viewer.call('state'), await kit.viewer.call('sites'), await kit.viewer.call('site', { id: site.id }), await kit.viewer.call('activity', { id: site.id }),
      await kit.viewer.call('search', {}, { query: { q: 'salt' } }), await kit.viewer.send('GET', special.exportSite(site.id)), await kit.viewer.send('GET', special.photo(site.id, photo)),
      await kit.admin.call('people'), await kit.stranger().call('shared', { token }), await kit.stranger().send('GET', special.sharedPhoto(token, photo)),
      await kit.admin.call('testCredential', { id: login }, { body: { address: '10.20.0.2' } }),
    ];
    expect(looks.map((r) => r.status)).toEqual(looks.map(() => 200));
    expect(looks[5].body.photos[photo]).toMatch(/^data:image\/jpeg;base64,/);
    expect((await change(kit.editor, site.id, [{ op: 'site.update', patch: { name: 'New name' } }])).status).toBe(refused);
    expect((await read(kit.viewer, site.id)).site.name).toBe('Saltbush Brewing');
    expect(notes()).toEqual([`Who was here, or what was used, could not be noted: ${why}`]);
  });

  it('still signs people out of the browser they are using', async () => {
    const page = await listen(kit, kit.viewer, site.id);
    cannotSave(13, 'database or disk is full');
    expect((await kit.viewer.call('signOut')).status).toBe(507); // someone who kept a copy of the cookie could still use it
    expect((await kit.viewer.call('sites')).status).toBe(401);
    await until(() => !page.isOpen());
  });

  it('notes who was here again once it can, and says so again if it stops', async () => {
    const lastHere = async (): Promise<string> => (await kit.admin.call('people')).body[2].lastSeenAt;
    const before = await lastHere();
    kit.clock.pass(DAY);
    cannotSave(13, 'database or disk is full');
    for (let i = 0; i < 3; i++) await kit.viewer.call('sites');
    expect(await lastHere()).toBe(before);
    vi.restoreAllMocks();
    await kit.viewer.call('sites');
    expect(await lastHere()).toBe(new Date(kit.clock.now).toISOString());
    kit.clock.pass(DAY);
    cannotSave(13, 'database or disk is full');
    await kit.viewer.call('sites');
    expect(notes()).toHaveLength(2);
  });
});
