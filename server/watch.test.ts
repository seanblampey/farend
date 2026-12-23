import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Site } from '../shared/schema.ts';
import { ASK, addSite, host, read, report, startKit, until, type Answer, type Kit } from './testkit.ts';

let kit: Kit;
const MINUTE = 60_000;
beforeEach(async () => { kit = await startKit({ watchMs: 5 }); });
afterEach(() => kit.close());

const watch = (site: Site, w: object): Promise<Answer> => kit.editor.call('setWatch', { id: site.id }, { body: { on: true, every: 15, request: ASK, ...w } });
const looks = (): number => kit.scanner.runs.length;
/** Long enough for the watch to have started something if it was going to. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 60));
const quick = (): void => { kit.scanner.answer = () => report({ hosts: [host(1)] }); };

describe('watching a site', () => {
  it('looks straight away, then again after each wait', async () => {
    quick();
    const site = await addSite(kit);
    expect((await watch(site, { every: 15 })).body).toEqual({ ok: true });
    await until(() => looks() === 1);
    await until(async () => (await read(kit.viewer, site.id)).live.hosts.length === 1);
    await settle();
    expect(looks()).toBe(1);
    kit.clock.pass(14 * MINUTE);
    await settle();
    expect(looks()).toBe(1);
    kit.clock.pass(MINUTE);
    await until(() => looks() === 2);
    expect(kit.scanner.runs[1].options.targets).toEqual(ASK.targets);
    await watch(site, { on: false });
    kit.clock.pass(60 * MINUTE);
    await settle();
    expect(looks()).toBe(2);
  });

  it('repeats the last scan someone made, unless it is told what to look at', async () => {
    quick();
    const site = await addSite(kit);
    const refused = await watch(site, { request: null });
    expect([refused.status, refused.body.message]).toEqual([400, 'Scan this network once first, so Farend knows where to look.']);
    await kit.editor.call('startScan', { id: site.id }, { body: { ...ASK, targets: ['10.20.9.0/28'] } });
    await until(async () => (await read(kit.viewer, site.id)).live.watch.request);
    expect((await watch(site, { request: null })).status).toBe(200);
    expect((await read(kit.viewer, site.id)).live.watch).toEqual({ on: true, every: 15, request: { ...ASK, targets: ['10.20.9.0/28'] } });
    await settle();
    expect(looks()).toBe(1); // that scan counts as a look
    kit.clock.pass(15 * MINUTE);
    await until(() => looks() === 2);
    expect(kit.scanner.runs[1].options.targets).toEqual(['10.20.9.0/28']);
    // Someone checking a single address by hand doesn't narrow what is watched.
    await until(async () => (await kit.editor.call('startScan', { id: site.id }, { body: { ...ASK, targets: ['10.20.9.1'] } })).status === 200);
    await settle();
    expect((await read(kit.viewer, site.id)).live.watch.request?.targets).toEqual(['10.20.9.0/28']);
  });

  it('never looks twice at once, however late it is', async () => {
    const site = await addSite(kit);
    await watch(site, { every: 5 });
    await until(() => looks() === 1);
    kit.clock.pass(60 * MINUTE);
    await settle();
    expect(looks()).toBe(1);
    kit.scanner.runs[0].finish();
    await settle();
    expect(looks()).toBe(1); // the wait starts when a look ends, so there is always a rest in between
    kit.clock.pass(5 * MINUTE);
    await until(() => looks() === 2);
  });

  it('takes sites in turn and leaves room for people', async () => {
    const sites = [await addSite(kit, 'One'), await addSite(kit, 'Two'), await addSite(kit, 'Three')];
    for (const s of sites) await watch(s, {});
    await until(() => looks() === 1);
    await settle();
    expect(looks()).toBe(1);
    const free = await addSite(kit, 'Someone is here');
    expect((await kit.editor.call('startScan', { id: free.id }, { body: ASK })).status).toBe(200);
    for (let n = 1; n <= 3; n++) {
      const watched = kit.scanner.runs.filter((_, i) => i !== 1);
      watched[n - 1].finish();
      if (n < 3) await until(() => kit.scanner.runs.length === n + 2);
    }
    await settle();
    expect(looks()).toBe(4); // each site once, and the one someone asked for
  });

  it('carries on after a restart, without looking early or twice', async () => {
    quick();
    const site = await addSite(kit);
    await watch(site, { every: 30 });
    await until(async () => (await read(kit.viewer, site.id)).live.hosts.length === 1);
    kit.clock.pass(20 * MINUTE);
    await kit.restart();
    await settle();
    expect(looks()).toBe(1);
    kit.clock.pass(10 * MINUTE);
    await until(() => looks() === 2);
  });

  it('copes with a clock that was wrong', async () => {
    quick();
    const site = await addSite(kit);
    await watch(site, {});
    await until(async () => (await read(kit.viewer, site.id)).live.hosts.length === 1);
    await settle();
    kit.clock.pass(-365 * 24 * 60 * MINUTE); // a Raspberry Pi has no clock battery
    await until(() => looks() === 2);
  });

  it('looks without a saved login that has been removed', async () => {
    quick();
    const login = async (name: string): Promise<string> => (await kit.admin.call('addCredential', {}, { body: { type: 'snmp-community', name, community: `${name}-secret` } })).body.id;
    const [gone, kept] = [await login('gone'), await login('kept')];
    const site = await addSite(kit);
    await kit.admin.call('removeCredential', { id: gone });
    const byHand = await kit.editor.call('startScan', { id: site.id }, { body: { ...ASK, credentialIds: [gone, kept] } });
    expect([byHand.status, byHand.body.message]).toEqual([404, 'That saved login isn’t here any more. Choose another one.']);
    await watch(site, { request: { ...ASK, credentialIds: [gone, kept] } });
    await until(() => looks() === 1);
    expect(kit.scanner.runs[0].options.credentials.map((c) => c.name)).toEqual(['kept']);
  });

  it('keeps trying after a look goes wrong', async () => {
    kit.scanner.answer = async () => { throw new Error('no route to host'); };
    const site = await addSite(kit);
    await watch(site, { every: 5 });
    await until(() => kit.logs.length === 1);
    quick();
    kit.clock.pass(5 * MINUTE);
    await until(async () => (await read(kit.viewer, site.id)).live.hosts.length === 1);
  });

  it('refuses waits that are too short or too long', async () => {
    const site = await addSite(kit);
    expect((await watch(site, { every: 1 })).body.message).toBe('The time between looks has to be 5 or more.');
    expect((await watch(site, { every: 2000 })).body.message).toBe('The time between looks has to be 1,440 or less.');
  });
});
