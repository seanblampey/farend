import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeCable, makeDevice, makeGroup, makeRack, makeRoom, makeTemplate, placeEnd, portEnd } from '../shared/make.ts';
import type { Op, Site } from '../shared/schema.ts';
import { ASK, addSite, change, host, read, report, startKit, until, type Answer, type Kit } from './testkit.ts';

let kit: Kit;
beforeEach(async () => { kit = await startKit(); });
afterEach(() => kit.close());
const said = (r: Answer): [number, string] => [r.status, r.body.error];

const switchType = makeTemplate({ id: 'switch-8', maker: 'Generic', model: '8 port switch', kind: 'switch', groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 8 })] });
const rack = makeRack({ id: 'k1', name: 'Rack A', units: 10 });
const sw = (id: string, name: string, u: number) => makeDevice({ id, name, templateId: 'switch-8', kind: 'switch', place: { type: 'rack', rackId: 'k1', u, offset: 0, side: 'front' } });
const START: Op[] = [
  { op: 'room.add', room: makeRoom('Comms cupboard', 'r1') }, { op: 'rack.add', rack }, { op: 'template.put', template: switchType },
  { op: 'device.add', device: sw('d1', 'Core switch', 1) }, { op: 'device.add', device: sw('d2', 'Bar switch', 2) },
  { op: 'cable.add', cable: makeCable({ id: 'c1', a: portEnd('d1', 'lan-1'), b: portEnd('d2', 'lan-1'), label: 'A-01' }) },
];
const rename = (id: string, name: string): Op => ({ op: 'device.update', id, patch: { name } });

describe('the life of a site', () => {
  it('starts, changes, is found, and goes', async () => {
    const site = await addSite(kit);
    expect(site).toMatchObject({ name: 'Saltbush Brewing', code: 'SBC', address: '1 Example Street', version: 1 });
    expect((await change(kit.editor, site.id, START)).body).toEqual({ version: 2 });

    const { site: now, live, share } = await read(kit.viewer, site.id);
    expect([now.version, now.devices.length, now.cables.length, now.racks.length]).toEqual([2, 2, 1, site.racks.length + 1]);
    expect(live).toMatchObject({ siteId: site.id, hosts: [], watch: { on: false } });
    expect(share).toEqual({ on: false, made: false, url: '', details: false, views: 0 });

    const [card] = (await kit.viewer.call('sites')).body;
    expect(card).toMatchObject({ id: site.id, devices: 2, cables: 1, toCheck: 0, quiet: 0, lastScanAt: null });
    const hits = (await kit.viewer.call('search', {}, { query: { q: 'core switch' } })).body;
    expect(hits[0]).toMatchObject({ siteId: site.id, type: 'device', id: 'd1' });

    expect((await kit.admin.call('removeSite', { id: site.id })).body).toEqual({ ok: true });
    for (const name of ['site', 'activity'] as const) expect(said(await kit.viewer.call(name, { id: site.id }))).toEqual([404, 'not-found']);
    expect(said(await change(kit.editor, site.id, [rename('d1', 'Too late')]))).toEqual([404, 'not-found']);
    expect((await kit.viewer.call('sites')).body).toEqual([]);
    expect((await kit.viewer.call('search', {}, { query: { q: 'core switch' } })).body).toEqual([]);
  });

  it.each(['blank', 'home', 'office', 'sample'])('can start as "%s"', async (starter) => {
    const site = await addSite(kit, 'New place', starter);
    expect(site).toMatchObject({ name: 'New place', version: 1, photos: [] });
    expect((await read(kit.viewer, site.id)).site).toEqual(site);
    if (starter === 'sample') expect(site.devices.length).toBeGreaterThan(20);
  });

  it('writes down who did what, newest first', async () => {
    const site = await addSite(kit);
    await change(kit.editor, site.id, START);
    await change(kit.admin, site.id, [rename('d1', 'Cellar switch')]);
    const list = (await kit.viewer.call('activity', { id: site.id })).body;
    expect(list.map((a: { who: string; version: number }) => [a.who, a.version])).toEqual([['Ada Admin', 3], ['Eddie Editor', 2], ['Eddie Editor', 1]]);
    expect(list[0].text).toMatch(/Core switch|Cellar switch/);
    expect(list.at(-1).text).toBe('Started this site');
  });

  it('gives its history a page at a time', async () => {
    const site = await addSite(kit);
    await change(kit.editor, site.id, START);
    for (let i = 0; i < 60; i++) await change(kit.editor, site.id, [rename('d1', `Switch ${i}`)]);
    const seen: number[] = [];
    for (let before: string | undefined; ;) {
      const page = (await kit.viewer.call('activity', { id: site.id }, { query: before ? { before } : {} })).body;
      if (!page.length) break;
      expect(page.length).toBeLessThanOrEqual(50);
      seen.push(...page.map((a: { version: number }) => a.version));
      before = String(page.at(-1).id);
    }
    expect(seen).toEqual(Array.from({ length: 62 }, (_, i) => 62 - i));
    expect((await kit.viewer.call('activity', { id: site.id }, { query: { before: 'soon' } })).status).toBe(400);
  });

  it('is all still there after a restart', async () => {
    const site = await addSite(kit);
    await change(kit.editor, site.id, START);
    const before = await read(kit.viewer, site.id);
    await kit.restart();
    expect(await read(kit.viewer, site.id)).toEqual(before);
    expect((await change(kit.editor, site.id, [rename('d1', 'After')])).body).toEqual({ version: 3 });
  });

  it('takes everything of its own away with it', async () => {
    const [site, other] = [await addSite(kit), await addSite(kit, 'Another')];
    const token = (await kit.admin.call('addProbe', { id: site.id }, { body: { name: 'Pi in the cellar' } })).body.token;
    const share = (await kit.editor.call('setShare', { id: site.id }, { body: { on: true, details: false, fresh: false } })).body;
    await kit.editor.call('startScan', { id: site.id }, { body: ASK });
    kit.scanner.runs[0].options.onStages?.([]);
    await kit.admin.call('removeSite', { id: site.id });
    expect(kit.scanner.runs[0].options.signal?.aborted).toBe(true);
    expect(existsSync(join(kit.dir, 'photos', site.id))).toBe(false);
    expect((await kit.stranger().call('shared', { token: share.url.split('/s/')[1] })).status).toBe(404);
    expect((await kit.stranger().call('probeReport', {}, { headers: { authorization: `Bearer ${token}` }, body: {} })).status).toBe(401);
    expect((await kit.viewer.call('sites')).body.map((s: { id: string }) => s.id)).toEqual([other.id]);
  });
});

describe('changes to a site', () => {
  let site: Site;
  beforeEach(async () => { site = await addSite(kit); await change(kit.editor, site.id, START); });

  it('happen completely or not at all, and say which one was wrong', async () => {
    const before = await read(kit.viewer, site.id);
    const r = await change(kit.editor, site.id, [rename('d1', 'New name'), { op: 'cable.add', cable: makeCable({ a: portEnd('d1', 'lan-1'), b: placeEnd('Wall jack') }) }]);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ error: 'port-busy', index: 1 });
    expect(r.body.message).toMatch(/already has a cable in it/);
    expect(await read(kit.viewer, site.id)).toEqual(before);
  });

  it('that no longer fit what someone else did are refused in plain words', async () => {
    await change(kit.admin, site.id, [{ op: 'device.remove', id: 'd2' }]);
    const r = await change(kit.editor, site.id, [rename('d2', 'Bar')]);
    expect(r.body).toEqual({ error: 'missing', message: 'That device is no longer there. Someone may have removed it.', index: 0 });
  });

  it('made at the same moment all count, one after the other', async () => {
    const all = await Promise.all(Array.from({ length: 40 }, (_, i) => change(i % 2 ? kit.editor : kit.admin, site.id, [{ op: 'room.add', room: makeRoom(`Room ${i}`, `room${i}`) }])));
    expect(all.map((r) => r.body.version).sort((a, b) => a - b)).toEqual(Array.from({ length: 40 }, (_, i) => i + 3));
    const { site: now } = await read(kit.viewer, site.id);
    expect(now.rooms.filter((r: { id: string }) => r.id.startsWith('room'))).toHaveLength(40);
    const plugs = await Promise.all([1, 2, 3].map((n) => change(kit.editor, site.id, [{ op: 'cable.add', cable: makeCable({ a: portEnd('d1', 'lan-5'), b: placeEnd(`Desk ${n}`) }) }])));
    expect(plugs.map((r) => r.status).sort()).toEqual([200, 409, 409]); // one jack, one winner
  });

  it('are checked before they are looked at', async () => {
    const wrong = async (ops: unknown): Promise<unknown[]> => { const r = await kit.editor.call('changeSite', { id: site.id }, { body: { ops, from: 'x' } }); return [r.status, r.body.message, r.body.index]; };
    expect(await wrong([])).toEqual([400, expect.stringMatching(/./), undefined]);
    expect(await wrong([rename('d1', 'Fine'), rename('d1', '  ')])).toEqual([400, 'Give it a name.', 1]);
    expect(await wrong([{ op: 'device.update', id: 'd1', patch: { id: 'd9' } }])).toEqual([400, 'Farend doesn’t know what “id” means here.', 0]);
    expect(await wrong([{ op: 'device.update', id: 'd1', patch: { link: 'javascript:alert(1)' } }])).toEqual([400, expect.stringContaining('web address'), 0]);
    expect(await wrong([{ op: 'device.update', id: 'd1', patch: { mac: 'zz' } }])).toEqual([400, 'Use a hardware address like 00:00:5e:00:53:1b.', 0]);
    expect(await wrong([{ op: 'site.delete' }])).toEqual([400, expect.stringMatching(/./), 0]);
  });

  it('can’t reach into JavaScript through a type of equipment', async () => {
    for (const templateId of ['constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
      const r = await change(kit.editor, site.id, [{ op: 'device.add', device: { ...sw('d9', 'Odd', 5), templateId } }]);
      expect([templateId, ...said(r)]).toEqual([templateId, 400, 'bad-request']);
    }
  });

  it('stop at what a site can hold', async () => {
    const racks = (from: number, n: number): Op[] => Array.from({ length: n }, (_, i) => ({ op: 'rack.add', rack: makeRack({ id: `x${from + i}`, name: `Rack ${from + i}` }) }));
    const { site: now } = await read(kit.viewer, site.id);
    expect((await change(kit.editor, site.id, racks(0, 200 - now.racks.length))).status).toBe(200);
    const r = await change(kit.editor, site.id, racks(900, 1));
    expect([...said(r), r.body.message]).toEqual([409, 'too-many', 'A site can hold 200 racks at most. Split it into two sites.']);
    expect((await read(kit.viewer, site.id)).site.racks).toHaveLength(200);
  });

  it('can’t add a photo nobody sent', async () => {
    const r = await change(kit.editor, site.id, [{ op: 'photo.add', photo: { id: 'p1', on: { type: 'site' }, caption: '', width: 1, height: 1, takenAt: new Date().toISOString(), by: '' } }]);
    expect(said(r)).toEqual([409, 'missing']);
  });
});

describe('what the network says about a site', () => {
  it('can be hidden, forgotten and dismissed, and is kept apart from the record', async () => {
    const site = await addSite(kit);
    kit.scanner.answer = () => report({ hosts: [host(1), host(2)] });
    await kit.editor.call('startScan', { id: site.id }, { body: ASK });
    await until(async () => (await read(kit.viewer, site.id)).live.hosts.length === 2);
    const live = async () => (await read(kit.viewer, site.id)).live;
    const key = host(1).key;

    expect((await kit.editor.call('hideHost', { id: site.id, key }, { body: { hidden: true } })).body).toEqual({ ok: true });
    await kit.editor.call('hideHost', { id: site.id, key }, { body: { hidden: true } });
    expect((await live()).hidden).toEqual([key]);
    await kit.editor.call('hideHost', { id: site.id, key }, { body: { hidden: false } });
    expect((await live()).hidden).toEqual([]);
    expect(said(await kit.editor.call('hideHost', { id: site.id, key: 'nobody' }, { body: { hidden: true } }))).toEqual([404, 'not-found']);

    await kit.editor.call('dismiss', { id: site.id }, { body: { id: 'new-device:1', dismissed: true } });
    expect((await live()).dismissed).toEqual(['new-device:1']);
    await kit.editor.call('dismiss', { id: site.id }, { body: { id: 'new-device:1', dismissed: false } });
    expect((await live()).dismissed).toEqual([]);

    await kit.editor.call('forgetHost', { id: site.id, key });
    expect((await live()).hosts.map((h: { key: string }) => h.key)).toEqual([host(2).key]);
    expect(said(await kit.editor.call('forgetHost', { id: site.id, key }))).toEqual([404, 'not-found']);
    expect((await read(kit.viewer, site.id)).site.version).toBe(1);

    await kit.restart();
    expect((await live()).hosts).toHaveLength(1);
  });
});
