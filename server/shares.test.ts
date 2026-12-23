import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { routes, special } from '../shared/routes.ts';
import type { Share, Site } from '../shared/schema.ts';
import { JPG, form } from './test-pictures.ts';
import { ASK, addSite, change, host, read, report, startKit, until, type Answer, type Kit } from './testkit.ts';

let kit: Kit;
let site: Site;
const MINUTE = 60_000;
beforeEach(async () => { kit = await startKit(); site = await addSite(kit, 'Saltbush Brewing', 'office'); });
afterEach(() => kit.close());

const share = async (p: Partial<{ on: boolean; details: boolean; fresh: boolean }> = {}, headers = {}): Promise<Share> =>
  (await kit.editor.call('setShare', { id: site.id }, { body: { on: true, details: false, fresh: false, ...p }, headers })).body;
const tokenOf = (s: Share): string => s.url.split('/s/')[1];
/** Someone with a phone who isn't signed in. */
const visit = (token: string, from = '10.20.0.77', agent = 'Phone'): Promise<Answer> => kit.stranger().call('shared', { token }, { from, headers: { host: '10.20.0.2:4870', 'user-agent': agent } });

describe('the page behind a QR code', () => {
  it('opens for anyone with the code, once it is turned on', async () => {
    expect((await read(kit.viewer, site.id)).share).toEqual({ on: false, url: '', details: false, views: 0 });
    const s = await share();
    expect(s).toEqual({ on: true, url: expect.stringMatching(/^http:\/\/localhost:4870\/s\/[\w-]{22}$/), details: false, views: 0 }); // 128 bits
    const r = await visit(tokenOf(s));
    expect(r.status).toBe(200);
    expect(routes.shared.reply.parse(r.body)).toEqual(r.body);
    expect(r.body.site).toMatchObject({ name: 'Saltbush Brewing', address: '', notes: '' });
    expect(r.body.site.devices).toHaveLength(site.devices.length);
    await change(kit.editor, site.id, [{ op: 'site.update', patch: { name: 'New name' } }]);
    expect((await visit(tokenOf(s))).body.site.name).toBe('New name');
  });

  it('gives away nothing else', async () => {
    const token = tokenOf(await share({ details: true }));
    for (const url of [`/api/sites/${site.id}`, `/api/sites/${token}`, special.events(site.id), special.exportSite(site.id)]) {
      expect((await kit.stranger().send('GET', url, { headers: { authorization: `Bearer ${token}` } })).status).toBe(401);
    }
  });

  it('looks the same for a code that was turned off and one that never was', async () => {
    const s = await share();
    await share({ on: false });
    const [off, never, odd] = [await visit(tokenOf(s)), await visit('AAAAAAAAAAAAAAAAAAAAAA'), await visit('../../etc/passwd')];
    expect(off.status).toBe(404);
    expect(off.body.message).toBe('This code doesn’t open anything. It may have been turned off or replaced. Ask whoever looks after the network for a new one.');
    for (const r of [never, odd]) { expect(r.text).toBe(off.text); expect({ ...r.headers, date: '' }).toEqual({ ...off.headers, date: '' }); }
  });

  it('keeps the same code when it is turned off and on, and makes a new one when asked', async () => {
    const first = await share();
    await visit(tokenOf(first));
    await share({ on: false });
    expect(await share()).toMatchObject({ url: first.url, views: 1 });
    const second = await share({ fresh: true });
    expect(second.url).not.toBe(first.url);
    expect(second.views).toBe(0);
    expect((await visit(tokenOf(first))).status).toBe(404);
    expect((await visit(tokenOf(second))).status).toBe(200);
    await kit.restart();
    expect((await read(kit.viewer, site.id)).share.url).toBe(second.url);
  });

  it('puts the address people really use in the code', async () => {
    expect((await share({}, { host: 'nas.example:4870' })).url).toMatch(/^http:\/\/nas\.example:4870\/s\//);
    await kit.admin.call('saveSettings', {}, { body: { publicUrl: 'https://farend.example/' } });
    expect((await share()).url).toMatch(/^https:\/\/farend\.example\/s\//);
  });

  it('counts visits rather than every time a page asks for news', async () => {
    const token = tokenOf(await share());
    const views = async (): Promise<number> => (await read(kit.viewer, site.id)).share.views;
    for (let i = 0; i < 5; i++) { await visit(token); kit.clock.pass(MINUTE); }
    expect(await views()).toBe(1);
    await visit(token, '10.20.0.78');
    await visit(token, '10.20.0.77', 'Laptop');
    expect(await views()).toBe(3);
    kit.clock.pass(11 * MINUTE);
    await visit(token);
    expect(await views()).toBe(4);
    expect((await read(kit.viewer, site.id)).site.version).toBe(1); // looking is not a change
  });

  it('stops anyone trying codes, and anyone asking far too often', async () => {
    const token = tokenOf(await share());
    for (let i = 0; i < 20; i++) expect((await visit(`GUESSGUESSGUESSGUESS${i}`)).status).toBe(404);
    const r = await visit(token);
    expect([r.status, r.body.message]).toEqual([429, 'Too many codes that don’t work. Wait 15 minutes, then try again.']);
    expect((await visit(token, '10.20.0.5')).status).toBe(200);
    for (let i = 0; i < 119; i++) await visit(token, '10.20.0.5');
    expect((await visit(token, '10.20.0.5')).body.message).toBe('This page has been opened too many times in a row. Wait 1 minute, then try again.');
    kit.clock.pass(15 * MINUTE);
    expect((await visit(token)).status).toBe(200);
  });

  it('shows photos only when details are on', async () => {
    const add = async (id: string): Promise<string> => (await kit.editor.send('POST', special.addPhoto(id), form([{ name: 'meta', value: JSON.stringify({ on: { type: 'site' }, caption: '', width: 1, height: 1 }) }, { name: 'photo', value: JPG, file: 'a.jpg' }]))).body.id;
    const photo = await add(site.id);
    const elsewhere = await add((await addSite(kit, 'Another')).id);
    const token = tokenOf(await share({ details: true }));
    const see = async (id: string, code = token): Promise<Answer> => kit.stranger().send('GET', special.sharedPhoto(code, id), { from: '10.20.0.77' });
    const r = await see(photo);
    expect([r.status, r.headers['content-type'], r.headers['x-content-type-options']]).toEqual([200, 'image/jpeg', 'nosniff']);
    expect((await visit(token)).body.site.photos.map((p: { id: string }) => p.id)).toEqual([photo]);
    expect((await see(elsewhere)).status).toBe(404);
    expect((await see(photo, 'AAAAAAAAAAAAAAAAAAAAAA')).status).toBe(404);
    await share({ details: false });
    expect((await see(photo)).status).toBe(404);
    expect((await visit(token)).body.site.photos).toEqual([]);
  });

  it('shows what is on the network without saying where', async () => {
    const [device] = site.devices.filter((d) => d.name === 'Main switch');
    await change(kit.editor, site.id, [{ op: 'device.update', id: device.id, patch: { mac: host(1).mac, ip: '10.20.0.1' } }]);
    kit.scanner.answer = () => report({ hosts: [host(1), host(2)] });
    await kit.editor.call('startScan', { id: site.id }, { body: ASK });
    await until(async () => (await read(kit.viewer, site.id)).live.hosts.length === 2);
    const plain = await visit(tokenOf(await share()));
    expect(plain.body.live.hosts.map((h: { key: string; name: string; online: boolean }) => [h.key, h.name, h.online])).toEqual([[device.id, 'Main switch', true]]);
    expect(plain.text).not.toMatch(/10\.20\.0|00:00:5e|00005e|thing-/);
    const full = await visit(tokenOf(await share({ details: true })));
    expect(full.body.live.hosts).toHaveLength(2);
    expect(full.text).toContain('10.20.0.2');
  });
});
