import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScanError } from '../discovery/index.ts';
import type { NewCredential, Site, SiteEvent, SiteLive } from '../shared/schema.ts';
import { ASK, addSite, host, listen, read, report, stages, startKit, until, type Answer, type Kit, type Listener } from './testkit.ts';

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
