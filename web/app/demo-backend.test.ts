import { resolveObjectURL } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_SITE_ID, demoSite } from '../../shared/demo/site.ts';
import { emptyLive, makeCable, makeDevice, makeRack, portEnd } from '../../shared/make.ts';
import { applyOps } from '../../shared/ops.ts';
import { SiteBundle, SiteFile, routes } from '../../shared/routes.ts';
import { AppState, SiteEvent, type NewCredential, type Op, type ScanRequest, type Site, type Template } from '../../shared/schema.ts';
import type { Backend, NewPhoto } from './backend.ts';
import { createDemoBackend } from './demo-backend.ts';

const id = DEMO_SITE_ID;
const request: ScanRequest = { targets: ['10.20.0.0/24'], speed: 'normal', services: true, credentialIds: [] };
const start = () => createDemoBackend({ reducedMotion: true }); // plays its scans at once
const refused = async (work: Promise<unknown>) => { try { await work; } catch (e) { return e; } throw new Error('That should have been refused'); };
const newPhoto = (p: Partial<NewPhoto> = {}): NewPhoto => ({ on: { type: 'device', deviceId: 'core' }, caption: 'Front', width: 40, height: 30, file: new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/jpeg' }), ...p });
/** The sample's record is as old as its history, which is counted back from today. */
const undated = ({ createdAt: _c, updatedAt: _u, version: _v, ...rest }: Site) => rest;
const rename = (name: string): Op[] => [{ op: 'device.update', id: 'till-1', patch: { name } }];
const nameOf = async (b: Backend, deviceId = 'till-1') => (await b.site(id)).site.devices.find((d) => d.id === deviceId)?.name;
/** Collects a site's events, and waits for one of a given type. */
function hear(b: Backend, siteId = id) {
  const events: SiteEvent[] = [];
  const links: boolean[] = [];
  const stop = b.listen(siteId, (e) => { events.push(e); }, (up) => { links.push(up); });
  return { events, links, stop, types: () => events.map((e) => e.type), until: (type: SiteEvent['type']) => vi.waitFor(() => { const e = events.find((x) => x.type === type); if (!e) throw new Error(`No ${type} yet`); return e; }, { timeout: 5000 }) };
}

describe('the sample, as it opens', () => {
  it('is the brewery, with its network, and you are signed in', async () => {
    const b = start();
    expect(b.mode).toBe('sample');
    const app = AppState.parse(await b.state());
    expect(app).toMatchObject({ setupNeeded: false, setupCodeNeeded: false, user: { name: 'You', role: 'admin' } });
    const bundle = SiteBundle.parse(await b.site(id));
    expect(undated(bundle.site)).toEqual(undated(demoSite()));
    expect(bundle.live.siteId).toBe(id);
    expect(bundle.live.hosts.length).toBeGreaterThan(20);
    expect(bundle.share).toEqual({ on: false, made: false, url: '', details: false, views: 0 });
    const [card, ...others] = await b.sites();
    expect(others).toEqual([]);
    expect(card).toMatchObject({ id, name: 'Saltbush Brewing', racks: 2, devices: bundle.site.devices.length, cables: bundle.site.cables.length, lastScanAt: bundle.live.lastScan!.finishedAt });
    expect((await b.activity(id)).length).toBeGreaterThan(0);
  });
  it('answers everything in the shapes the server uses', async () => {
    const b = start();
    const fits = async (name: keyof typeof routes, work: Promise<unknown>) => { const got = await work; expect(routes[name].reply.parse(got), name).toEqual(got); };
    await fits('state', b.state());
    await fits('people', b.people());
    await fits('addPerson', b.addPerson({ name: 'Robin', email: 'robin@example.com', password: 'long enough', role: 'viewer' }));
    await fits('sites', b.sites());
    await fits('addSite', b.addSite({ name: 'Shop', code: '', address: '', starter: 'home' }));
    await fits('site', b.site(id));
    await fits('changeSite', b.change(id, rename('Till one')));
    await fits('activity', b.activity(id));
    await fits('networks', b.networks());
    await fits('setShare', b.setShare(id, { on: true, details: true, fresh: false }));
    await fits('credentials', b.credentials());
    await fits('addCredential', b.addCredential({ type: 'snmp-community', name: 'Switches', community: 'example' }));
    await fits('addProbe', b.addProbe(id, 'Shed'));
    await fits('probes', b.probes(id));
    await fits('equipment', b.equipment());
    await fits('search', b.search('till'));
    await fits('saveSettings', b.saveSettings({ publicUrl: 'https://farend.example' }));
    expect((await b.state()).settings).toEqual({ publicUrl: 'https://farend.example' });
    expect(SiteFile.parse(await b.exportSite(id)).site.id).toBe(id);
  });
  it('starts again from the beginning each time', async () => {
    const [one, two] = [start(), start()];
    await one.change(id, rename('Changed'));
    expect([await nameOf(one), await nameOf(two)]).toEqual(['Changed', 'Till 1']);
  });
  it('has nobody to sign in and no password to change', async () => {
    const b = start();
    expect(await b.signIn('anyone@example.com', 'anything')).toMatchObject({ name: 'You' });
    await b.signOut();
    expect((await b.state()).user).toMatchObject({ name: 'You' });
    expect(await refused(b.setup({ name: 'A', email: 'a@example.com', password: 'long enough', code: '' }))).toMatchObject({ name: 'BackendError', kind: 'already-set-up' });
    expect(await refused(b.changePassword('a', 'long enough'))).toMatchObject({ kind: 'not-allowed', message: 'The sample has no passwords, so there is nothing to change.' });
  });
});

describe('changing the record', () => {
  it('makes the change, tells every open page and writes it in the history', async () => {
    const b = start();
    const page = hear(b);
    const before = (await b.site(id)).site;
    const ops: Op[] = [{ op: 'cable.add', cable: makeCable({ id: 'new', a: portEnd('core', 'lan-30'), b: portEnd('storage', 'lan-2') }) }];
    expect(await b.change(id, ops, 'c_mine')).toEqual({ version: before.version + 1 });
    const after = (await b.site(id)).site;
    expect(after).toEqual({ ...applyOps(before, ops).site, updatedAt: after.updatedAt });
    expect(page.events).toEqual([{ type: 'ops', ops, version: after.version, who: 'You', from: 'c_mine' }]);
    expect(page.links).toEqual([true]);
    expect((await b.activity(id))[0]).toMatchObject({ siteId: id, who: 'You', text: 'Connected Core switch port 30 to Backup storage port LAN 2', version: after.version, at: after.updatedAt });
    page.stop();
    await b.change(id, rename('Quietly'));
    expect(page.events.length).toBe(1);
  });
  it('can be undone, step by step, back to where it was', async () => {
    const b = start();
    const first = (await b.site(id)).site;
    const steps: Op[][] = [rename('A'), [{ op: 'device.remove', id: 'ap-taproom' }], [{ op: 'rack.remove', id: 'rack-pack' }]];
    const undo: Op[][] = [];
    let local = first;
    for (const ops of steps) { const done = applyOps(local, ops); local = done.site; undo.unshift(done.undo); await b.change(id, ops); }
    for (const ops of undo) await b.change(id, ops);
    const { site } = await b.site(id);
    const byId = (s: Site) => ({ ...s, version: 0, updatedAt: '', devices: [...s.devices].sort((x, y) => x.id.localeCompare(y.id)), cables: [...s.cables].sort((x, y) => x.id.localeCompare(y.id)), racks: [...s.racks].sort((x, y) => x.id.localeCompare(y.id)) });
    expect(byId(site)).toEqual(byId(first));
    expect(site.version).toBe(first.version + 6);
  });
  it('keeps what it takes to go back on every change, the made-up ones too', async () => {
    const b = start();
    const old = await b.activity(id);
    expect(old.filter((a) => !a.canUndo).map((a) => a.text)).toEqual(['Started this site']);
    await b.change(id, [{ op: 'device.remove', id: 'ap-taproom' }]);
    const [removed] = await b.activity(id);
    const { undo, left, lost } = await b.pastChange(id, removed.id);
    expect(removed.canUndo).toBe(true);
    expect(undo.map((op) => op.op)).toEqual(['device.add', 'cable.add']);
    expect([left.devices, lost]).toEqual([[], 0]);
    expect((await b.pastChange(id, old[0].id)).left.devices.map((d) => d.id)).toEqual(['core']);
    expect(await refused(b.pastChange(id, 1))).toMatchObject({ kind: 'not-found', message: 'That change was too long ago. Farend no longer has what it takes to undo it.' });
  });
  it('refuses all of a change when any part can’t be done, and says which', async () => {
    const b = start();
    const page = hear(b);
    const before = await b.site(id);
    const busy: Op[] = [...rename('Nope'), { op: 'cable.add', cable: makeCable({ a: portEnd('core', 'lan-1'), b: portEnd('storage', 'lan-2') }) }];
    expect(await refused(b.change(id, busy))).toMatchObject({ name: 'BackendError', kind: 'port-busy', index: 1, message: 'Core switch port 1 already has a cable in it.' });
    expect(await b.site(id)).toEqual(before);
    expect(page.events).toEqual([]);
    expect(await refused(b.change('elsewhere', rename('x')))).toMatchObject({ kind: 'not-found' });
  });
  it('turns away values that are filled in wrongly, in plain words', async () => {
    const b = start();
    const update = (patch: object) => refused(b.change(id, [...rename('Fine'), { op: 'device.update', id: 'core', patch } as Op]));
    expect(await update({ name: '  ' })).toMatchObject({ kind: 'bad-request', index: 1, message: 'Give it a name.' });
    expect(await update({ mac: 'zz' })).toMatchObject({ message: expect.stringMatching(/^Use a hardware address like \S+\.$/) });
    // Says which box is wrong, in the words a server uses.
    for (const [patch, message] of [
      [{ ip: '10.20.0' }, 'The IP address isn’t written the right way.'],
      [{ link: 'nowhere' }, 'The web address isn’t written the right way.'],
      [{ serial: 'x'.repeat(200) }, 'The serial number is too long. The most is 160 characters.'],
      [{ notes: 'x'.repeat(5000) }, 'The note is too long. The most is 4,000 characters.'],
      [{ place: { type: 'rack', rackId: 'rack-pack', u: 0, side: 'front', offset: 0 } }, 'The rack unit has to be 1 or more.'],
      [{ colour: 'red' }, 'Farend doesn’t know what “colour” means here.'],
    ] as [object, string][]) expect(await update(patch), message).toMatchObject({ kind: 'bad-request', index: 1, message });
    expect(await refused(b.addCredential({ type: 'snmp-community', name: 'Switches', community: '' }))).toMatchObject({ message: 'The community is missing.' });
    expect(await refused(b.saveSettings({ publicUrl: 'nonsense' }))).toMatchObject({ message: 'The web address isn’t written the right way.' });
    expect(await nameOf(b)).toBe('Till 1');
  });
  it('stops at what a site can hold, as the server does', async () => {
    const b = start();
    const racks = (n: number): Op[] => Array.from({ length: n }, () => ({ op: 'rack.add', rack: makeRack({ name: 'One more' }) }));
    await b.change(id, racks(198)); // with the two it has, that is every one a site can hold
    expect(await refused(b.change(id, racks(1)))).toMatchObject({ kind: 'too-many', message: 'A site can hold 200 racks at most. Split it into two sites.' });
    expect((await b.site(id)).site.racks).toHaveLength(200);
  });
  it('keeps the history in pages of fifty, newest first', async () => {
    const b = start();
    for (let i = 1; i <= 60; i++) await b.change(id, rename(`Till ${i} again`));
    const one = await b.activity(id);
    const two = await b.activity(id, one.at(-1)!.id);
    expect([one.length, one[0].text, one[49].text]).toEqual([50, 'Renamed Till 59 again to Till 60 again', 'Renamed Till 10 again to Till 11 again']);
    expect(two[0].text).toBe('Renamed Till 9 again to Till 10 again');
    expect(two.length).toBeGreaterThanOrEqual(10);
    expect(await b.activity(id, two.at(-1)!.id)).toEqual([]);
  });
});

describe('keeping what is stored safe', () => {
  /** Writes over everything inside something, however deep. */
  const wreck = (x: unknown): void => {
    if (!x || typeof x !== 'object' || x instanceof Blob) return;
    for (const v of Object.values(x)) wreck(v);
    if (Array.isArray(x)) x.length = 0; else for (const k of Object.keys(x)) (x as Record<string, unknown>)[k] = 'wrecked';
  };
  const everything = async (b: Backend) => structuredClone([await b.state(), await b.people(), await b.sites(), await b.site(id), await b.activity(id), await b.networks(), await b.credentials(), await b.probes(id), await b.equipment(), await b.search('till')]);

  it('only ever hands out copies, and keeps copies of what it is given', async () => {
    const b = start();
    const template: Template = { ...(await b.site(id)).site.templates['gen-till'], id: 'mine', model: 'My till' };
    const given: unknown[] = [];
    const give = <T>(x: T): T => { given.push(x); return x; };
    const pages = [hear(b), hear(b)];
    const got: unknown[] = [
      await b.change(id, give<Op[]>([{ op: 'template.put', template: { ...template } }, { op: 'device.add', device: makeDevice({ id: 'mine', name: 'Mine', kind: 'till', templateId: 'mine', place: { type: 'room', roomId: null, spot: 'Here' } }) }])),
      await b.addPerson(give({ name: 'Robin', email: 'robin@example.com', password: 'long enough', role: 'viewer' })),
      await b.addCredential(give<NewCredential>({ type: 'snmp-v3', name: 'Monitor', user: 'monitor', authProtocol: 'sha', authKey: 'example-key', privProtocol: 'none', privKey: '' })),
      await b.addProbe(id, 'Shed'), await b.saveEquipment(give(template)), await b.saveSettings(give({ publicUrl: 'https://farend.example' })),
      await b.addPhoto(id, give(newPhoto())), await b.addSite(give({ name: 'Shop', code: 'S', address: '', starter: 'sample' })), await b.exportSite(id),
    ];
    await b.hideHost(id, (await b.site(id)).live.hosts[0].key, true);
    const before = await everything(b);
    expect(pages[0].events).toEqual(pages[1].events);
    wreck(pages[0].events);
    expect(pages[1].events[0]).toMatchObject({ type: 'ops' }); // one page's copy is not another's
    [...given, ...got, pages[1].events].forEach(wreck);
    wreck([await b.state(), await b.people(), await b.sites(), await b.site(id), await b.activity(id), await b.networks(), await b.credentials(), await b.probes(id), await b.equipment(), await b.search('till')]);
    expect(await everything(b)).toEqual(before);
    expect(undated((await start().site(id)).site)).toEqual(undated(demoSite())); // nor is the original recipe
  });
  it('never tells anyone a secret it was given', async () => {
    const b = start();
    await b.addCredential({ type: 'snmp-community', name: 'Switches', community: 'secret-one' });
    await b.addCredential({ type: 'snmp-v3', name: 'Monitor', user: 'monitor', authProtocol: 'sha', authKey: 'secret-two', privProtocol: 'aes', privKey: 'secret-three' });
    await b.addCredential({ type: 'unifi', name: 'Console', address: 'admin:secret-four@10.20.0.1', apiKey: 'secret-five', allowSelfSigned: true });
    await b.addPerson({ name: 'Robin', email: 'robin@example.com', password: 'secret-six-long', role: 'viewer' });
    expect(JSON.stringify(await everything(b))).not.toMatch(/secret/);
    expect((await b.credentials()).map((c) => [c.name, c.hint])).toEqual([['Console', '10.20.0.1'], ['Monitor', 'user monitor'], ['Switches', '']]);
  });
});

describe('scanning', () => {
  it('plays a scan from start to finish and keeps what it found', async () => {
    const b = start();
    const page = hear(b);
    const { scanId } = await b.startScan(id, request);
    const ended = await page.until('scan-ended');
    expect(ended).toMatchObject({ scanId, ok: true, message: expect.stringMatching(/^Found \d+ devices(, including \d+ new ones?)?\.$/) });
    expect(page.types().slice(-2)).toEqual(['live', 'scan-ended']);
    expect(new Set(page.types().slice(0, -2))).toEqual(new Set(['scan']));
    for (const e of page.events) expect(SiteEvent.parse(e)).toEqual(e);
    const last = page.events.filter((e) => e.type === 'scan').at(-1)!;
    expect(last.scanId).toBe(scanId);
    expect(last.stages.length).toBe(8);
    expect(last.found).toBeGreaterThan(20);
    expect(last.recent.length).toBe(8);
    const { live } = await b.site(id);
    expect(page.events.find((e) => e.type === 'live')).toEqual({ type: 'live', live });
    expect(live.lastScan).toMatchObject({ id: scanId });
    expect(live.watch).toMatchObject({ on: false, request }); // so that it can be repeated
    expect((await b.sites())[0].lastScanAt).toBe(live.lastScan!.finishedAt);
  });
  it('fills in a page that opens halfway through, and refuses to run two at once', async () => {
    const b = createDemoBackend(); // at the usual pace
    const page = hear(b);
    const { scanId } = await b.startScan(id, request);
    await page.until('scan');
    expect(await refused(b.startScan(id, request))).toMatchObject({ kind: 'already-scanning' });
    const late = hear(b);
    expect(await late.until('scan')).toMatchObject({ scanId, stages: expect.any(Array) });
    const before = (await b.site(id)).live;
    await b.stopScan(id);
    expect(page.events.at(-1)).toEqual({ type: 'scan-ended', scanId, ok: false, message: 'The scan was stopped. Nothing from it was saved.' });
    expect((await b.site(id)).live).toEqual(before);
    expect(page.types()).not.toContain('live');
    await b.stopScan(id); // nothing to stop is fine
    expect(page.events.filter((e) => e.type === 'scan-ended').length).toBe(1);
  });
  it('only pretends to scan its own made-up network', async () => {
    const b = start();
    const [network] = await b.networks();
    expect(network).toMatchObject({ cidr: '10.20.0.0/24', suggested: true });
    expect((await b.site(id)).live.lastScan!.vantage.networks[0]).toMatchObject({ cidr: network.cidr, gateway: network.gateway });
    for (const target of ['192.0.2.0/24', '198.51.100.0/24', '10.20.0.0/16', 'printer']) {
      expect(await refused(b.startScan(id, { ...request, targets: ['10.20.0.5', target] })), target).toMatchObject({ kind: 'bad-request', message: expect.stringContaining('10.20.0.0/24') });
    }
    expect(await refused(b.startScan(id, { ...request, targets: [] }))).toMatchObject({ kind: 'bad-request' });
  });
  it('fills in a new, empty site too', async () => {
    const b = start();
    const shop = await b.addSite({ name: 'Shop', code: '', address: '', starter: 'blank' });
    expect((await b.site(shop.id)).live).toEqual(emptyLive(shop.id));
    const page = hear(b, shop.id);
    await b.startScan(shop.id, request);
    expect(await page.until('scan-ended')).toMatchObject({ ok: true, message: expect.stringMatching(/^Found \d+ devices\.$/) });
    const { live } = await b.site(shop.id);
    expect(live).toMatchObject({ siteId: shop.id });
    expect(live.hosts.length).toBeGreaterThan(20);
  });
  it('hides, forgets and dismisses, and tells every open page', async () => {
    const b = start();
    const page = hear(b);
    const [one, two] = (await b.site(id)).live.hosts;
    const live = async () => (await b.site(id)).live;
    await b.hideHost(id, one.key, true);
    expect((await live()).hidden).toEqual([one.key]);
    await b.hideHost(id, one.key, false);
    expect((await live()).hidden).toEqual([]);
    await b.hideHost(id, two.key, true);
    await b.forgetHost(id, two.key);
    expect((await live()).hosts.map((h) => h.key)).not.toContain(two.key);
    expect((await live()).hidden).toEqual([]);
    expect((await live()).links.filter((l) => l.hostKey === two.key || l.switchKey === two.key)).toEqual([]);
    expect(await refused(b.forgetHost(id, two.key))).toMatchObject({ kind: 'not-found' });
    expect(await refused(b.hideHost(id, 'nobody', true))).toMatchObject({ kind: 'not-found' });
    const had = (await live()).dismissed;
    await b.dismiss(id, 'quiet-till-9', true);
    expect((await live()).dismissed).toEqual([...had, 'quiet-till-9']);
    await b.dismiss(id, 'quiet-till-9', false);
    expect((await live()).dismissed).toEqual(had);
    expect(page.types()).toEqual(Array(6).fill('live'));
    expect(page.events.at(-1)).toEqual({ type: 'live', live: await live() });
  });
});

describe('keeping watch', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('looks again by itself while it is on, and stops when it is turned off', async () => {
    const b = start();
    const shop = await b.addSite({ name: 'Shop', code: '', address: '', starter: 'blank' });
    expect(await refused(b.setWatch(shop.id, { on: true, every: 5, request: null }))).toMatchObject({ kind: 'bad-request', message: 'Scan this network once first, so Farend knows where to look.' });
    const page = hear(b, shop.id);
    const looks = () => page.events.filter((e) => e.type === 'scan-ended').length;
    await b.setWatch(shop.id, { on: true, every: 5, request });
    expect((await b.site(shop.id)).live.watch).toEqual({ on: true, every: 5, request });
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(looks()).toBe(0);
    await vi.advanceTimersByTimeAsync(7 * 60_000);
    expect(looks()).toBe(2);
    await b.setWatch(shop.id, { on: false, every: 5, request: null });
    expect((await b.site(shop.id)).live.watch).toEqual({ on: false, every: 5, request });
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(looks()).toBe(2);
  });
});

describe('photos', () => {
  const stored = async (url: string) => { const file = resolveObjectURL(url); return file ? [...new Uint8Array(await file.arrayBuffer())] : null; };
  it('keeps a photo, shows it, lets go of it when removed and brings it back on undo', async () => {
    const b = start();
    const page = hear(b);
    const photo = await b.addPhoto(id, newPhoto({ caption: ' Front, before the tidy up ' }));
    expect(photo).toMatchObject({ on: { type: 'device', deviceId: 'core' }, caption: 'Front, before the tidy up', width: 40, height: 30, by: 'You' });
    expect(page.events[0]).toMatchObject({ type: 'ops', ops: [{ op: 'photo.add', photo }] });
    expect((await b.site(id)).site.photos).toEqual([photo]);
    const url = b.photoUrl(id, photo.id);
    expect(url).toMatch(/^blob:/);
    expect(b.photoUrl(id, photo.id)).toBe(url); // the same one each time, so the page doesn't load it again
    expect(await stored(url)).toEqual([1, 2, 3, 250]);

    const { undo } = applyOps((await b.site(id)).site, [{ op: 'photo.remove', id: photo.id }]);
    await b.change(id, [{ op: 'photo.remove', id: photo.id }]);
    expect(await stored(url)).toBeNull();
    expect(b.photoUrl(id, photo.id)).toBe('');
    await b.change(id, undo);
    expect(await stored(b.photoUrl(id, photo.id))).toEqual([1, 2, 3, 250]);
  });
  it('lets go of photos that go along with something else', async () => {
    const b = start();
    const urls = [];
    for (const on of [{ type: 'device', deviceId: 'till-1' }, { type: 'rack', rackId: 'rack-pack' }, { type: 'site' }] as const) urls.push(b.photoUrl(id, (await b.addPhoto(id, newPhoto({ on }))).id));
    await b.change(id, [{ op: 'device.remove', id: 'till-1' }, { op: 'rack.remove', id: 'rack-pack' }]);
    expect((await Promise.all(urls.map(stored))).map(Boolean)).toEqual([false, false, true]);
    await b.removeSite(id);
    expect(await stored(urls[2])).toBeNull();
    expect(await refused(b.site(id))).toMatchObject({ kind: 'not-found' });
    expect(b.photoUrl(id, 'anything')).toBe('');
  });
  it('turns away files that are not photos, and photos it has never seen', async () => {
    const b = start();
    expect(await refused(b.addPhoto(id, newPhoto({ file: new Blob(['hello'], { type: 'text/plain' }) })))).toMatchObject({ kind: 'bad-request', message: 'That file isn’t a photo Farend can use. Choose a JPEG, PNG or WebP.' });
    expect(await refused(b.addPhoto(id, newPhoto({ file: new Blob([], { type: 'image/jpeg' }) })))).toMatchObject({ kind: 'bad-request', message: 'Choose a photo to add.' });
    expect(await refused(b.addPhoto(id, newPhoto({ file: new Blob([new Uint8Array(15 * 1024 * 1024 + 1)], { type: 'image/png' }) })))).toMatchObject({ kind: 'too-big' });
    expect(await refused(b.addPhoto(id, newPhoto({ width: 0 })))).toMatchObject({ kind: 'bad-request' });
    const photo = { id: 'p1', on: { type: 'site' as const }, caption: '', width: 1, height: 1, takenAt: '2026-12-01T00:00:00.000Z', by: '' };
    expect(await refused(b.change(id, [{ op: 'photo.add', photo }]))).toMatchObject({ kind: 'missing', index: -1 });
    expect((await b.site(id)).site.photos).toEqual([]);
  });
});

describe('sites', () => {
  it('adds sites from each starting point and lists them by name', async () => {
    const b = start();
    for (const [name, starter] of [['Zoo 10', 'blank'], ['Zoo 9', 'home'], ['Annex', 'office'], ['Copy', 'sample']] as const) {
      const site = await b.addSite({ name, code: 'X', address: 'Example Road', starter });
      expect(site).toMatchObject({ name, code: 'X', address: 'Example Road', version: 1 });
      expect((await b.site(site.id)).site).toEqual(site);
      expect(await b.activity(site.id)).toEqual([expect.objectContaining({ who: 'You', text: 'Started this site', siteId: site.id })]);
    }
    expect((await b.sites()).map((s) => s.name)).toEqual(['Annex', 'Copy', 'Saltbush Brewing', 'Zoo 9', 'Zoo 10']);
    expect(await refused(b.addSite({ name: ' ', code: '', address: '', starter: 'blank' }))).toMatchObject({ kind: 'bad-request', message: 'Give it a name.' });
  });
  it('saves a site to a file and opens it again, photos and all', async () => {
    const b = start();
    const photo = await b.addPhoto(id, newPhoto());
    await b.change(id, rename('Till one'));
    const file = { ...SiteFile.parse(await b.exportSite(id)), exportedAt: new Date(2026, 11, 24, 7, 30).toISOString() }; // still the day before in London
    expect(file.photos).toEqual({ [photo.id]: 'data:image/jpeg;base64,AQID+g==' });
    const copy = await b.importSite(file); // the original is still here, so this one needs an id of its own
    expect(copy.id).not.toBe(id);
    expect(copy).toEqual({ ...file.site, id: copy.id, version: 1, updatedAt: copy.updatedAt });
    expect(await stored(b, copy)).toEqual([1, 2, 3, 250]);
    expect((await b.activity(copy.id))[0].text).toBe('Brought in from a file saved on 2026-12-24');
    await b.removeSite(id);
    expect((await b.importSite(file)).id).toBe(id);
    async function stored(from: Backend, s: Site) { const f = resolveObjectURL(from.photoUrl(s.id, s.photos[0].id)); return f && [...new Uint8Array(await f.arrayBuffer())]; }
  });
  it('turns away files that don’t add up', async () => {
    const b = start();
    const photo = await b.addPhoto(id, newPhoto());
    const file = await b.exportSite(id);
    const broken: [string, SiteFile, RegExp][] = [
      ['no picture', { ...file, photos: {} }, /lists a photo that isn’t inside it/],
      ['bad picture', { ...file, photos: { [photo.id]: 'data:image/png;base64,***' } }, /photos in this file is damaged/],
      ['two in one unit', { ...file, site: { ...file.site, devices: file.site.devices.map((d) => (d.id === 'tidy-1' && d.place.type === 'rack' ? { ...d, place: { ...d.place, u: 22 } } : d)) } }, /doesn’t add up, so it wasn’t used\. .*already in unit 22/],
      ['not a site', { hello: true } as unknown as SiteFile, /./],
    ];
    for (const [what, bad, words] of broken) expect(await refused(b.importSite(bad)), what).toMatchObject({ kind: 'bad-request', message: expect.stringMatching(words) });
    expect((await b.sites()).length).toBe(1);
  });
  it('finds things across every site', async () => {
    const b = start();
    const home = await b.addSite({ name: 'My place', code: '', address: '', starter: 'home' });
    expect((await b.search('lounge tv'))[0]).toMatchObject({ siteId: home.id, siteName: 'My place', type: 'device', title: 'Lounge TV' });
    expect((await b.search('core 17'))[0]).toMatchObject({ siteId: id, type: 'port', id: 'core', portId: 'lan-17' });
    expect(new Set((await b.search('switch')).map((h) => h.siteId))).toEqual(new Set([id, home.id]));
    expect(await b.search('  ')).toEqual([]);
  });
  it('turns sharing on and off, with an address nobody could mistake for a real one', async () => {
    const b = start();
    const on = await b.setShare(id, { on: true, details: false, fresh: false });
    expect(on).toMatchObject({ on: true, details: false, views: 0 });
    expect(new URL(on.url).hostname).toBe('farend.example'); // .example can never be a real address
    expect((await b.site(id)).share).toEqual(on);
    expect(await b.setShare(id, { on: false, details: false, fresh: false })).toMatchObject({ on: false, made: true, url: '' });
    expect(await b.setShare(id, { on: true, details: true, fresh: false })).toEqual({ ...on, details: true });
    expect((await b.setShare(id, { on: true, details: true, fresh: true })).url).not.toBe(on.url);
  });
});

describe('people, logins, helpers and equipment', () => {
  it('keeps a list of people, and always you', async () => {
    const b = start();
    const robin = await b.addPerson({ name: 'Robin', email: 'Robin@Example.com', password: 'long enough', role: 'viewer' });
    expect(robin).toMatchObject({ name: 'Robin', email: 'robin@example.com', role: 'viewer', lastSeenAt: null });
    expect(await refused(b.addPerson({ name: 'Other', email: 'robin@example.com', password: 'long enough', role: 'viewer' }))).toMatchObject({ kind: 'exists' });
    expect(await refused(b.addPerson({ name: 'Other', email: 'other@example.com', password: 'short', role: 'viewer' }))).toMatchObject({ kind: 'bad-request', message: 'Use at least 10 characters.' });
    expect(await b.updatePerson(robin.id, { role: 'editor', password: 'another long one' })).toEqual({ ...robin, role: 'editor' });
    expect((await b.people()).map((p) => p.name)).toEqual(['Jo Quist', 'Marco Lund', 'Robin', 'Tess Albury', 'You']);
    const you = (await b.state()).user!;
    for (const work of [b.removePerson(you.id), b.updatePerson(you.id, { role: 'viewer' })]) expect(await refused(work)).toMatchObject({ kind: 'last-admin' });
    expect(await b.updatePerson(you.id, { name: 'Me' })).toMatchObject({ name: 'Me', role: 'admin' });
    expect((await b.state()).user).toMatchObject({ name: 'Me' });
    await b.change(id, rename('Till one'));
    expect((await b.activity(id))[0].who).toBe('Me');
    for (const p of await b.people()) if (p.id !== you.id) await b.removePerson(p.id);
    expect((await b.people()).length).toBe(1);
    expect(await refused(b.removePerson(robin.id))).toMatchObject({ kind: 'not-found' });
  });
  it('is honest that there is nothing to try a login on', async () => {
    const b = start();
    const login = await b.addCredential({ type: 'unifi', name: 'Console', address: '10.20.0.1', apiKey: 'example-key', allowSelfSigned: true });
    expect(await b.testCredential(login.id, '')).toEqual({ ok: false, message: expect.stringMatching(/sample.*no real network/) });
    expect(await b.credentials()).toEqual([login]);
    await b.removeCredential(login.id);
    expect(await b.credentials()).toEqual([]);
    for (const work of [b.removeCredential(login.id), b.testCredential(login.id, '10.20.0.1')]) expect(await refused(work)).toMatchObject({ kind: 'not-found' });
  });
  const login = (name: string, siteId?: string): NewCredential => ({ type: 'snmp-community', name, siteId, community: 'example' });
  const watchesWith = async (b: Backend) => (await b.site(id)).live.watch.request?.credentialIds;
  it('keeps a login for one site to that site', async () => {
    const b = start();
    const shop = await b.addSite({ name: 'Shop', code: '', address: '', starter: 'blank' });
    const [theirs, ours, shared] = [await b.addCredential(login('Theirs', shop.id)), await b.addCredential(login('Ours', id)), await b.addCredential(login('Shared'))];
    expect([theirs, ours, shared].map((c) => c.siteId)).toEqual([shop.id, id, null]);
    const all = { ...request, credentialIds: [shared.id, ours.id, theirs.id] };
    expect(await refused(b.startScan(id, all))).toMatchObject({ kind: 'bad-request', message: 'The saved login “Theirs” belongs to another site, so it can’t be used here. Choose another one.' });
    await b.setWatch(id, { on: false, every: 15, request: all });
    expect(await watchesWith(b)).toEqual([shared.id, ours.id]);
    expect(await refused(b.addCredential(login('Lost', 'nowhere')))).toMatchObject({ kind: 'not-found' });
    await b.removeSite(shop.id);
    expect(await b.credentials()).toEqual([ours, shared]);
  });
  it('takes a removed login out of the watch, and doesn’t put it back when a scan that used it ends', async () => {
    const b = start();
    const [gone, kept] = [await b.addCredential(login('Gone')), await b.addCredential(login('Kept'))];
    const both = { ...request, credentialIds: [gone.id, kept.id] };
    await b.setWatch(id, { on: false, every: 15, request: both });
    const page = hear(b);
    await Promise.all([b.startScan(id, both), b.removeCredential(gone.id)]); // it is gone before the scan can end
    expect(await page.until('live')).toMatchObject({ live: { watch: { request: { credentialIds: [kept.id] } } } });
    await page.until('scan-ended');
    expect(await watchesWith(b)).toEqual([kept.id]);
    expect(await refused(b.startScan(id, both))).toMatchObject({ kind: 'not-found', message: 'That saved login isn’t here any more. Choose another one.' });
  });
  it('adds and removes on-site helpers, with a token that is clearly for show', async () => {
    const b = start();
    const { probe, token } = await b.addProbe(id, ' Shed ');
    expect(probe).toMatchObject({ name: 'Shed', siteId: id, lastReportAt: null, machine: '' });
    expect(token).toMatch(/^sample-only-/);
    await b.addProbe(id, 'Annex');
    expect((await b.probes(id)).map((p) => p.name)).toEqual(['Annex', 'Shed']);
    await b.removeProbe(id, probe.id);
    expect((await b.probes(id)).map((p) => p.name)).toEqual(['Annex']);
    expect(await refused(b.removeProbe(id, probe.id))).toMatchObject({ kind: 'not-found' });
  });
  it('keeps equipment people describe themselves, apart from the library', async () => {
    const b = start();
    const till = (await b.site(id)).site.templates['gen-till'];
    expect(await b.equipment()).toEqual([]);
    const mine = await b.saveEquipment({ ...till, id: 'my-till', model: 'My till' });
    expect(mine).toEqual({ ...till, id: 'my-till', model: 'My till', custom: true });
    await b.saveEquipment({ ...mine, model: 'My better till' });
    expect((await b.equipment()).map((t) => t.model)).toEqual(['My better till']);
    expect(await refused(b.saveEquipment(till))).toMatchObject({ kind: 'exists' });
    await b.removeEquipment('my-till');
    expect(await b.equipment()).toEqual([]);
    expect(await refused(b.removeEquipment('my-till'))).toMatchObject({ kind: 'not-found' });
  });
});

it('never asks the network for anything', async () => {
  const asked: string[] = [];
  const spy = (what: string) => class { constructor() { asked.push(what); } };
  vi.stubGlobal('fetch', (...a: unknown[]) => { asked.push(`fetch ${String(a[0])}`); return Promise.reject(new Error('No network here')); });
  for (const what of ['EventSource', 'WebSocket', 'XMLHttpRequest']) vi.stubGlobal(what, spy(what));
  try {
    const b = start();
    const page = hear(b);
    const photo = await b.addPhoto(id, newPhoto());
    b.photoUrl(id, photo.id);
    await b.importSite(await b.exportSite(id));
    await b.startScan(id, request);
    await page.until('scan-ended');
    const login = await b.addCredential({ type: 'snmp-community', name: 'Switches', community: 'example' });
    await b.testCredential(login.id, '10.20.0.2');
    await b.setShare(id, { on: true, details: true, fresh: true });
    await b.search('till');
    expect(asked).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
  }
});
