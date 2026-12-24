import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeRoom } from '../shared/make.ts';
import { SiteEvent, type Site } from '../shared/schema.ts';
import { ASK, DAY, PASSWORD, addSite, change, host, listen, read, report, startKit, until, type Kit, type Listener } from './testkit.ts';

let kit: Kit;
let site: Site;
const pages: Listener[] = [];
beforeEach(async () => { kit = await startKit({ beatMs: 25 }); site = await addSite(kit); });
afterEach(async () => { for (const p of pages.splice(0)) p.close(); await kit.close(); });
const open = async (who = kit.viewer, id = site.id, headers = {}): Promise<Listener> => { const p = await listen(kit, who, id, headers); pages.push(p); return p; };
const addRoom = (name: string, id = site.id) => change(kit.editor, id, [{ op: 'room.add', room: makeRoom(name) }], 'tab-7');

describe('live updates', () => {
  it('tells every open page about a change, and nobody else', async () => {
    const other = await addSite(kit, 'Another');
    const [one, two, elsewhere] = [await open(), await open(kit.admin), await open(kit.viewer, other.id)];
    const { version } = (await addRoom('Cellar')).body;
    await until(() => one.events.length && two.events.length);
    expect(one.events).toEqual([{ type: 'ops', version, who: 'Eddie Editor', from: 'tab-7', ops: [{ op: 'room.add', room: expect.objectContaining({ name: 'Cellar' }) }] }]);
    expect(SiteEvent.safeParse(one.events[0]).success).toBe(true);
    expect(two.events).toEqual(one.events);
    expect(elsewhere.events).toEqual([]);
  });

  it('says nothing about a change that was refused', async () => {
    const page = await open();
    await change(kit.editor, site.id, [{ op: 'room.add', room: makeRoom('Fine') }, { op: 'room.remove', id: 'r_gone' }]);
    await addRoom('Real');
    await until(() => page.events.length);
    expect(page.events).toHaveLength(1);
  });

  it('tells somebody’s own pages that their account has changed, and nobody else’s', async () => {
    const id = kit.viewer.user?.id ?? '';
    const other = await addSite(kit, 'Another');
    const [here, there, eddies] = [await open(), await open(kit.viewer, other.id), await open(kit.editor)];
    await kit.admin.call('updatePerson', { id }, { body: { role: 'editor' } });
    await until(() => here.events.length && there.events.length);
    expect([here.events, there.events]).toEqual([[{ type: 'you' }], [{ type: 'you' }]]);
    expect(SiteEvent.safeParse(here.events[0]).success).toBe(true);
    expect((await kit.viewer.call('state')).body.user.role).toBe('editor');
    // Nothing is different after these two, so there is nothing to tell.
    await kit.admin.call('updatePerson', { id }, { body: { role: 'editor' } });
    expect((await kit.editor.call('updatePerson', { id }, { body: { role: 'admin' } })).status).toBe(403);
    await kit.admin.call('updatePerson', { id }, { body: { name: 'Vera Voss' } });
    await until(() => here.events.length > 1);
    expect([here.events.length, there.events.length, eddies.events]).toEqual([2, 2, []]);
  });

  it('is set up so nothing in between keeps it back or stores it', async () => {
    const page = await open();
    expect(page.status).toBe(200);
    expect(page.headers).toMatchObject({ 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no', 'x-content-type-options': 'nosniff' });
    expect(page.headers['content-security-policy']).toContain("default-src 'self'");
    await until(() => (page.body().match(/: still here/g) ?? []).length >= 3);
    expect(page.events).toEqual([]);
  });

  it('covers the moment between loading a site and starting to listen', async () => {
    await addRoom('Added just before');
    const { version } = (await addRoom('Added just after the page loaded')).body;
    const page = await open();
    await until(() => page.events.length);
    expect(page.events).toEqual([expect.objectContaining({ type: 'ops', version })]);
    kit.clock.pass(61_000);
    const later = await open();
    await until(() => later.body().includes('still here'));
    expect(later.events).toEqual([]);
  });

  it('covers news from the network in that moment too, such as a scan that has just finished', async () => {
    kit.scanner.answer = () => report({ hosts: [host(1)] });
    await kit.editor.call('startScan', { id: site.id }, { body: ASK });
    await until(async () => (await read(kit.viewer, site.id)).live.hosts.length === 1);
    await addRoom('Cellar');
    const page = await open();
    await until(() => page.events.length === 2);
    const { live, site: { version } } = await read(kit.viewer, site.id);
    expect(page.events).toEqual([{ type: 'live', live }, expect.objectContaining({ type: 'ops', version })]);
  });

  it('is only for people who are signed in, about sites that are there', async () => {
    const out = await open(kit.stranger());
    expect([out.status, out.headers['content-type']]).toEqual([401, 'application/json; charset=utf-8']);
    await until(() => out.body());
    expect(JSON.parse(out.body()).error).toBe('signed-out');
    expect((await open(kit.viewer, 's_nope')).status).toBe(404);
  });

  it('stops the moment someone signs out, and no other page notices', async () => {
    const [mine, other] = [await open(kit.editor), await open()];
    await kit.editor.call('signOut');
    await until(() => !mine.isOpen());
    expect(other.isOpen()).toBe(true);
  });

  it('stops everywhere when a password changes or someone is removed', async () => {
    const elsewhere = await kit.signIn('vera@example.com');
    const [here, there] = [await open(), await open(elsewhere)];
    await kit.viewer.call('changePassword', {}, { body: { current: PASSWORD, next: 'another good phrase' } });
    await until(() => !there.isOpen() && !here.isOpen());
    const again = await open();
    expect(again.status).toBe(200);
    await kit.admin.call('removePerson', { id: kit.viewer.user?.id ?? '' });
    await until(() => !again.isOpen());
  });

  it('stops when a sign-in runs out while a page is only listening', async () => {
    const page = await open();
    kit.clock.pass(31 * DAY);
    await until(() => !page.isOpen());
  });

  it('stops when the site is removed', async () => {
    const page = await open();
    await kit.admin.call('removeSite', { id: site.id });
    await until(() => !page.isOpen());
  });

  it('allows plenty of pages for each person, but not any number', async () => {
    const mine = [await open(), ...await Promise.all(Array.from({ length: 23 }, () => open()))];
    const extra = await open();
    await until(() => extra.body());
    expect([extra.status, JSON.parse(extra.body())]).toEqual([429, { error: 'too-many-pages', message: 'You have Farend open in too many places at once. Close some of them, then reload this page.' }]);
    expect((await open(kit.editor)).status).toBe(200);
    mine[0].close();
    await until(async () => (await open()).status === 200); // closed pages stop counting
  });

  it('lets go of a page that has stopped reading', async () => {
    kit.scanner.answer = () => report({ hosts: Array.from({ length: 9000 }, (_, n) => ({ ...host(1), key: `h${n}`, model: 'x'.repeat(100) })) });
    await kit.editor.call('startScan', { id: site.id }, { body: ASK });
    await until(async () => (await read(kit.viewer, site.id)).live.hosts.length === 9000);
    kit.clock.pass(61_000); // so that neither page starts with a copy of the scan
    const [stalled, fine] = [await open(kit.viewer), await open(kit.admin)];
    stalled.pause();
    const lives = (p: Listener): number => p.events.filter((e) => e.type === 'live').length;
    for (let n = 1; n <= 16; n++) {
      await kit.editor.call('dismiss', { id: site.id }, { body: { id: `s${n}`, dismissed: true } });
      await until(() => lives(fine) === n);
    }
    stalled.resume();
    await until(() => !stalled.isOpen(), 10_000);
    expect(lives(stalled)).toBeLessThan(16);
    expect(fine.isOpen()).toBe(true);
  });

  it('closes every page when Farend stops, so it can stop', async () => {
    const page = await open();
    const from = Date.now();
    await kit.restart();
    expect(Date.now() - from).toBeLessThan(2000);
    await until(() => !page.isOpen());
  });
});
