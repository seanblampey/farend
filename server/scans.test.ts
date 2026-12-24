import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScanError } from '../discovery/plan.ts';
import type { NewCredential, Site, SiteEvent, SiteLive } from '../shared/schema.ts';
import { scannerApart } from './apart.ts';
import { ASK, HOUR, addSite, host, listen, read, report, stages, startKit, until, type Answer, type Kit, type Listener } from './testkit.ts';

/** Changes that match it no longer fit on the disk. The database then turns them away like this. */
const disk = vi.hoisted(() => ({ full: null as RegExp | null }));
vi.mock('./db.ts', async (original) => {
  const { openDb, ...rest } = await original<typeof import('./db.ts')>();
  const makeRoom = (sql: string): void => { if (disk.full?.test(sql)) throw Object.assign(new Error('database or disk is full'), { errcode: 13 }); };
  return {
    ...rest,
    openDb: (...a: Parameters<typeof openDb>) => {
      const db = openDb(...a);
      return { ...db, run: (...x: Parameters<typeof db.run>) => { makeRoom(x[0]); return db.run(...x); }, all: (...x: Parameters<typeof db.all>) => { if (!x[0].startsWith('SELECT')) makeRoom(x[0]); return db.all(...x); } };
    },
  };
});

let kit: Kit;
let site: Site;
const open = async (options: Parameters<typeof startKit>[0] = {}): Promise<void> => { kit = await startKit(options); site = await addSite(kit); };
beforeEach(() => open());
afterEach(() => kit.close());

const scan = (ask: object = {}, id = site.id): Promise<Answer> => kit.editor.call('startScan', { id }, { body: { ...ASK, ...ask } });
const live = async (id = site.id): Promise<SiteLive> => (await read(kit.viewer, id)).live;
const ended = async (on: Listener): Promise<SiteEvent> => { await until(() => on.events.some((e) => e.type === 'scan-ended')); return on.events.find((e) => e.type === 'scan-ended') as SiteEvent; };
const runs = () => kit.scanner.runs;

describe('scanning', () => {
  it('asks the scanner for what was asked, and keeps what it found', async () => {
    const login: NewCredential = { type: 'snmp-community', name: 'Switches', community: 'hush-hush' };
    const saved = (await kit.admin.call('addCredential', {}, { body: login })).body;
    const page = await listen(kit, kit.viewer, site.id);
    const { scanId } = (await scan({ targets: [' 10.20.0.0/24 '], speed: 'gentle', services: false, credentialIds: [saved.id] })).body;
    expect(runs()[0].options).toMatchObject({ targets: ['10.20.0.0/24'], speed: 'gentle', services: false, credentials: [login], allowPublic: false });
    runs()[0].finish({ hosts: [host(1), host(2), host(3, { online: false })] });
    expect(await ended(page)).toEqual({ type: 'scan-ended', scanId, ok: true, message: 'Found 2 devices.' });
    const now = await live();
    expect(now.hosts.map((h) => h.key)).toEqual([1, 2, 3].map((n) => host(n).key));
    expect(now.lastScan).toMatchObject({ id: scanId, vantage: { machine: 'office-pc' } });
    expect(page.events.some((e) => e.type === 'live' && e.live.hosts.length === 3)).toBe(true);
    expect((await kit.viewer.call('sites')).body[0].lastScanAt).toBe(now.lastScan?.finishedAt);
    await kit.restart();
    expect(await live()).toEqual(now);
    page.close();
  });

  it('never looks inside the computer it runs on, whoever asks, because only people at that computer should see what is there', async () => {
    await kit.close();
    await open({ scanner: scannerApart() }); // the real one, which turns it down before it does anything
    for (const who of [kit.editor, kit.admin]) {
      const r = await who.call('startScan', { id: site.id }, { body: { ...ASK, targets: ['127.0.0.1'] } });
      expect([r.status, r.body.message]).toEqual([400, '127.0.0.1 is inside the computer Farend runs on, not on your network. Use something like 10.0.0.0/24, 10.0.0.10-50 or 10.0.0.5.']);
    }
    expect((await live()).lastScan).toBeNull();
  });

  it('says so when there was more on the network than fits in memory, and carries on', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'farend-greedy-'));
    const file = join(folder, 'greedy.mjs');
    writeFileSync(file, `process.once('message', () => { const kept = []; for (;;) kept.push(Array.from({ length: 1000 }, (_, i) => i + 0.5)); });`);
    await kit.close();
    await open({ scanner: scannerApart({ file, memory: 40 }) });
    const page = await listen(kit, kit.viewer, site.id);
    const { scanId } = (await scan()).body;
    const message = 'There was more on that network than fits in this computer’s memory, so the scan was stopped. Nothing from it was saved. Try fewer addresses at a time.';
    expect(await ended(page)).toEqual({ type: 'scan-ended', scanId, ok: false, message });
    expect(kit.logs).toEqual([`A scan failed: ${message}`]);
    expect((await live()).lastScan).toBeNull();
    page.close();
    rmSync(folder, { recursive: true });
  });

  it('says how many devices are new the next time', async () => {
    kit.scanner.answer = () => report({ hosts: [host(1)] });
    await scan();
    await until(async () => (await live()).hosts.length === 1);
    const page = await listen(kit, kit.viewer, site.id);
    kit.scanner.answer = () => report({ hosts: [host(1), host(2)] });
    await scan();
    expect(await ended(page)).toMatchObject({ message: 'Found 2 devices, including 1 new one.' });
    page.close();
  });

  it('runs one at a time for a site and two altogether', async () => {
    const [second, third] = [await addSite(kit, 'Second'), await addSite(kit, 'Third')];
    const twice = await Promise.all([scan(), scan()]);
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(twice.find((r) => r.status === 409)?.body).toMatchObject({ error: 'already-scanning' });
    expect((await scan({}, second.id)).status).toBe(200);
    expect((await scan({}, third.id)).body).toMatchObject({ error: 'busy', message: '2 other sites are being scanned right now. Wait for one to finish, then try again.' });
    runs()[0].finish();
    await until(async () => (await live()).lastScan);
    expect((await scan({}, third.id)).status).toBe(200);
  });

  it('tells whoever typed it when a range is written wrongly', async () => {
    kit.scanner.answer = async () => { throw new ScanError('“10.20.0.0/99” isn’t a network. Try 10.20.0.0/24.'); };
    const r = await scan();
    expect([r.status, r.body]).toEqual([400, { error: 'bad-request', message: '“10.20.0.0/99” isn’t a network. Try 10.20.0.0/24.' }]);
    kit.scanner.answer = () => report();
    expect((await scan()).status).toBe(200);
    expect((await scan({ targets: [] })).body.message).toBe('Choose a network to scan.');
  });

  it('can be stopped, and keeps nothing from it', async () => {
    const page = await listen(kit, kit.viewer, site.id);
    const { scanId } = (await scan()).body;
    expect((await kit.editor.call('stopScan', { id: site.id })).body).toEqual({ ok: true });
    expect(runs()[0].options.signal?.aborted).toBe(true);
    expect(await ended(page)).toEqual({ type: 'scan-ended', scanId, ok: false, message: 'The scan was stopped. Nothing from it was saved.' });
    expect((await live()).lastScan).toBeNull();
    expect((await scan()).status).toBe(200);
    page.close();
  });

  it('has nothing to say about stopping when nothing is running', async () => {
    expect((await kit.editor.call('stopScan', { id: site.id })).body).toEqual({ ok: true });
    expect((await kit.editor.call('stopScan', { id: 's_nope' })).status).toBe(404);
  });

  it('gives up on a scan that takes too long', async () => {
    await kit.close();
    await open({ scanLimitMs: 40 });
    const page = await listen(kit, kit.viewer, site.id);
    await scan();
    expect(await ended(page)).toMatchObject({ ok: false, message: expect.stringMatching(/^The scan was still going after .*, so it was stopped\. Try fewer addresses at a time\.$/) });
    page.close();
  });

  it('gives a scan with a lot to do longer than a small one', async () => {
    await kit.close();
    await open({ scanLimitMs: undefined });
    const second = await addSite(kit, 'Second');
    kit.scanner.answer = (o) => { o.onStages?.(stages('running')); return new Promise(() => {}); };
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await scan();
    await scan({ targets: ['10.20.0.0/16'], speed: 'gentle' }, second.id);
    vi.advanceTimersByTime(HOUR);
    vi.useRealTimers();
    expect(runs().map((r) => r.options.signal?.aborted)).toEqual([true, false]);
  });

  it('lets go of a scan that won’t stop when it is told to', async () => {
    const page = await listen(kit, kit.viewer, site.id);
    kit.scanner.deaf = true;
    await scan();
    await kit.editor.call('stopScan', { id: site.id }); // waits a few seconds before giving up on it
    expect(await ended(page)).toMatchObject({ ok: false, message: 'The scan was stopped. Nothing from it was saved.' });
    runs()[0].finish({ hosts: [host(1)] }); // too late to count
    expect((await scan()).status).toBe(200);
    expect((await live()).hosts).toEqual([]);
    kit.scanner.deaf = false;
    page.close();
  });

  it('can be stopped just as its site is removed', async () => {
    kit.scanner.deaf = true;
    await scan();
    const stop = kit.editor.call('stopScan', { id: site.id });
    await until(() => runs()[0].options.signal?.aborted);
    const remove = kit.admin.call('removeSite', { id: site.id });
    await until(async () => (await kit.viewer.call('site', { id: site.id })).status === 404);
    runs()[0].finish({ hosts: [host(1)] });
    expect([(await stop).body, (await remove).body, kit.logs]).toEqual([{ ok: true }, { ok: true }, []]);
  });

  it('explains when the scanner itself breaks, and carries on', async () => {
    const page = await listen(kit, kit.viewer, site.id);
    await scan();
    runs()[0].fail(new Error('socket hang up'));
    expect(await ended(page)).toMatchObject({ ok: false, message: 'The scan stopped because something went wrong inside Farend. Nothing from it was saved.' });
    expect(kit.logs.join('\n')).toContain('socket hang up');
    await until(async () => (await scan()).status === 200);
    runs()[1].finish({ hosts: [{ ...host(1), key: 'not a key!' }] });
    await until(() => kit.logs.some((l) => l.includes('doesn’t fit the contract at hosts.0.key')));
    expect((await live()).hosts).toEqual([]);
    page.close();
  });

  it('notes the parts that went wrong, but doesn’t let a strange network fill the log', async () => {
    kit.scanner.answer = (o) => {
      for (let i = 0; i < 500; i++) o.onProblem?.('switches', new Error(`odd reply ${i}`));
      return report({ hosts: [host(1)] });
    };
    await scan();
    await until(async () => (await live()).hosts.length === 1);
    expect(kit.logs).toHaveLength(20);
    expect(kit.logs[0]).toMatch(/^Part of a scan went wrong, at “switches”: Error: odd reply 0\n/);
  });

  it('stops cleanly when Farend is closed', async () => {
    await scan();
    await kit.restart();
    expect(runs()[0].options.signal?.aborted).toBe(true);
    expect(kit.logs).toEqual([]);
    expect((await live()).lastScan).toBeNull();
  });
});

describe('scanning when the disk is full', () => {
  afterEach(() => { disk.full = null; });
  const FULL = 'The disk is full, so that could not be saved. Free up some space where Farend is running, then try again.';

  it('doesn’t start, and leaves nothing in the way of the next one', async () => {
    const second = await addSite(kit, 'Second');
    disk.full = /./;
    for (const id of [site.id, second.id, site.id]) expect((await scan({}, id)).body).toEqual({ error: 'disk-full', message: FULL });
    expect(runs()).toEqual([]);
    disk.full = null;
    for (const id of [site.id, second.id]) expect((await scan({}, id)).status).toBe(200);
  });

  it('says so when it fills up on the way, and then can be done again', async () => {
    const page = await listen(kit, kit.viewer, site.id);
    kit.scanner.answer = () => { disk.full = /./; return report({ hosts: [host(1)] }); };
    const { scanId } = (await scan()).body;
    expect(await ended(page)).toEqual({ type: 'scan-ended', scanId, ok: false, message: FULL });
    disk.full = null;
    kit.scanner.answer = null;
    expect((await scan()).status).toBe(200);
    page.close();
  });

  it('goes on watching by itself once there is room again, and only mentions it once', async () => {
    await kit.close();
    await open({ watchMs: 5 });
    kit.scanner.answer = () => report({ hosts: [host(1)] });
    await kit.editor.call('setWatch', { id: site.id }, { body: { on: true, every: 15, request: ASK } });
    await until(async () => (await live()).lastScan);
    for (let looks = 1; looks < 3; looks++) {
      disk.full = /./;
      kit.clock.pass(HOUR);
      await until(() => kit.logs.length === looks);
      await new Promise((r) => setTimeout(r, 60));
      expect([runs().length, kit.logs]).toEqual([looks, Array(looks).fill(`A watched site could not be looked at: ${FULL}`)]);
      disk.full = null;
      await until(() => runs().length === looks + 1);
    }
  });

  it('waits rather than watch without its saved logins', async () => {
    await kit.close();
    await open({ watchMs: 5 });
    const login = (await kit.admin.call('addCredential', {}, { body: { type: 'snmp-community', name: 'Switches', community: 'hush-hush' } })).body;
    disk.full = /credentials/;
    await kit.editor.call('setWatch', { id: site.id }, { body: { on: true, every: 15, request: { ...ASK, credentialIds: [login.id] } } });
    await until(() => kit.logs.length);
    disk.full = null;
    await until(() => runs().length);
    expect(runs()[0].options.credentials).toHaveLength(1);
  });

  it('keeps a saved login that can’t be taken out of every watch', async () => {
    const { id } = (await kit.admin.call('addCredential', {}, { body: { type: 'snmp-community', name: 'Switches', community: 'hush-hush' } })).body;
    await kit.editor.call('setWatch', { id: site.id }, { body: { on: false, every: 15, request: { ...ASK, credentialIds: [id] } } });
    disk.full = /UPDATE live/;
    expect((await kit.admin.call('removeCredential', { id })).body).toEqual({ error: 'disk-full', message: FULL });
    disk.full = null;
    expect([(await kit.editor.call('credentials')).body.length, (await live()).watch.request?.credentialIds]).toEqual([1, [id]]);
    expect((await kit.admin.call('removeCredential', { id })).status).toBe(200);
    expect((await live()).watch.request?.credentialIds).toEqual([]);
  });
});

describe('showing how a scan is going', () => {
  it('sends a few updates a second, and always the last one', async () => {
    const page = await listen(kit, kit.viewer, site.id);
    const { scanId } = (await scan()).body;
    const { onStages, onFound } = runs()[0].options;
    const from = Date.now();
    for (let n = 1; Date.now() - from < 700; n++) {
      onStages?.(stages('running'));
      onFound?.({ key: host(n % 100).key, label: `thing ${n}`, total: n });
      await new Promise((r) => setTimeout(r, 2));
    }
    onFound?.({ key: host(200).key, label: 'The last one', total: 999 });
    const progress = () => page.events.filter((e) => e.type === 'scan');
    await until(() => progress().at(-1)?.found === 999);
    expect(progress().length).toBeLessThanOrEqual(6);
    expect(progress().at(-1)).toMatchObject({ scanId, found: 999 });
    expect(progress().at(-1)?.recent).toHaveLength(8);
    expect(progress().at(-1)?.recent).toContain('The last one');
    page.close();
  });

  it('shows a better name in place of the first guess', async () => {
    const page = await listen(kit, kit.viewer, site.id);
    await scan();
    const { onFound } = runs()[0].options;
    onFound?.({ key: host(1).key, label: '10.20.0.1', total: 1 });
    onFound?.({ key: host(1).key, label: 'Bar printer', total: 1 });
    await until(() => page.events.some((e) => e.type === 'scan' && e.recent.includes('Bar printer')));
    expect(page.events.filter((e) => e.type === 'scan').at(-1)).toMatchObject({ recent: ['Bar printer'], found: 1 });
    page.close();
  });

  it('catches up a page opened halfway through', async () => {
    const { scanId } = (await scan()).body;
    runs()[0].options.onStages?.(stages('running'));
    const page = await listen(kit, kit.viewer, site.id);
    await until(() => page.events.length);
    expect(page.events[0]).toMatchObject({ type: 'scan', scanId, targets: ['10.20.0.0/24'], stages: stages('running') });
    page.close();
  });
});
