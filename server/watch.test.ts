import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Host, ScanReport, Site } from '../shared/schema.ts';
import { openDb } from './db.ts';
import { ASK, addSite, host, listen, read, report, startKit, until, type Answer, type Kit } from './testkit.ts';

let kit: Kit;
const MINUTE = 60_000;
beforeEach(async () => { kit = await startKit({ watchMs: 5 }); });
afterEach(() => kit.close());

const watch = (site: Site, w: object): Promise<Answer> => kit.editor.call('setWatch', { id: site.id }, { body: { on: true, every: 15, request: ASK, ...w } });
const looks = (): number => kit.scanner.runs.length;
/** Long enough for the watch to have started something if it was going to. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 60));
const quick = (): void => { kit.scanner.answer = () => report({ hosts: [host(1)] }); };
const login = async (name: string, siteId: string | null = null): Promise<string> => (await kit.admin.call('addCredential', {}, { body: { type: 'snmp-community', name, siteId, community: `${name}-secret` } })).body.id;
const loginsOf = async (site: Site): Promise<string[]> => (await read(kit.viewer, site.id)).live.watch.request.credentialIds;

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
    const [gone, kept] = [await login('gone'), await login('kept')];
    const site = await addSite(kit);
    await kit.admin.call('removeCredential', { id: gone });
    const byHand = await kit.editor.call('startScan', { id: site.id }, { body: { ...ASK, credentialIds: [gone, kept] } });
    expect([byHand.status, byHand.body.message]).toEqual([404, 'That saved login isn’t here any more. Choose another one.']);
    await watch(site, { request: { ...ASK, credentialIds: [gone, kept] } });
    expect(await loginsOf(site)).toEqual([kept]);
    await until(() => looks() === 1);
    expect(kit.scanner.runs[0].options.credentials.map((c) => c.name)).toEqual(['kept']);
  });

  it('looks even when a saved login it should use has gone missing', async () => {
    quick();
    const [gone, kept] = [await login('gone'), await login('kept')];
    await watch(await addSite(kit), { request: { ...ASK, credentialIds: [gone, kept] } });
    await until(() => looks() === 1);
    await kit.app.close();
    const db = openDb(kit.dir);
    db.run('DELETE FROM credentials WHERE id = ?', gone);
    db.close();
    kit.clock.pass(15 * MINUTE);
    await kit.restart();
    await until(() => looks() === 2);
    expect(kit.scanner.runs.map((r) => r.options.credentials.map((c) => c.name))).toEqual([['gone', 'kept'], ['kept']]);
  });

  it('never uses a saved login that belongs to another site, however it got there', async () => {
    quick();
    const [one, two] = [await addSite(kit, 'One'), await addSite(kit, 'Two')];
    const [theirs, ours, shared] = [await login('theirs', one.id), await login('ours', two.id), await login('shared')];
    await watch(two, { request: { ...ASK, credentialIds: [theirs, ours, shared] } });
    expect(await loginsOf(two)).toEqual([ours, shared]);
    await until(() => looks() === 1);
    await kit.app.close();
    const db = openDb(kit.dir);
    db.run(`UPDATE live SET doc = json_insert(doc, '$.watch.request.credentialIds[#]', ?) WHERE site_id = ?`, theirs, two.id);
    db.close();
    kit.clock.pass(15 * MINUTE);
    await kit.restart();
    expect(await loginsOf(two)).toEqual([ours, shared, theirs]);
    await until(() => looks() === 2);
    expect(kit.scanner.runs.map((r) => r.options.credentials.map((c) => c.name))).toEqual([['ours', 'shared'], ['ours', 'shared']]);
  });

  it('forgets a saved login on every site as soon as it is removed, and tells the open pages', async () => {
    quick();
    const [gone, kept] = [await login('gone'), await login('kept')];
    const [one, two, three] = [await addSite(kit, 'One'), await addSite(kit, 'Two'), await addSite(kit, 'Three')];
    await watch(one, { request: { ...ASK, credentialIds: [gone, kept] } });
    await watch(two, { on: false, request: { ...ASK, credentialIds: [gone] } });
    await watch(three, { on: false, request: { ...ASK, credentialIds: [kept] } });
    await until(async () => (await read(kit.viewer, one.id)).live.lastScan);
    const before = await read(kit.viewer, one.id);
    const pages = [await listen(kit, kit.viewer, one.id), await listen(kit, kit.viewer, two.id)];
    expect((await kit.admin.call('removeCredential', { id: gone })).body).toEqual({ ok: true });
    for (const [i, logins] of [[kept], []].entries()) await until(() => pages[i].events.some((e) => e.type === 'live' && e.live.watch.request?.credentialIds.join() === logins.join()));
    expect([await loginsOf(one), await loginsOf(two), await loginsOf(three)]).toEqual([[kept], [], [kept]]);
    await kit.restart();
    const { live } = await read(kit.viewer, one.id);
    expect(live).toEqual({ ...before.live, watch: { on: true, every: 15, request: { ...ASK, credentialIds: [kept] } } });
    kit.clock.pass(15 * MINUTE);
    await until(() => looks() === 2);
    expect(kit.scanner.runs[1].options.credentials.map((c) => c.name)).toEqual(['kept']);
    for (const p of pages) p.close();
  });

  it('doesn’t bring a removed login back when a scan that used it ends', async () => {
    const [gone, kept] = [await login('gone'), await login('kept')];
    const site = await addSite(kit);
    await kit.editor.call('startScan', { id: site.id }, { body: { ...ASK, credentialIds: [gone, kept] } });
    await kit.admin.call('removeCredential', { id: gone });
    kit.scanner.runs[0].finish();
    await until(async () => (await read(kit.viewer, site.id)).live.lastScan);
    expect(await loginsOf(site)).toEqual([kept]);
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

  it('leaves another network alone, says so once, and carries on when it is back', async () => {
    quick();
    const site = await addSite(kit);
    await watch(site, { every: 1440 });
    await until(() => looks() === 1);
    kit.scanner.place = () => 'elsewhere';
    kit.clock.pass(1440 * MINUTE);
    for (let i = 0; i < 4; i++) { await settle(); kit.clock.pass(15 * MINUTE); } // it doesn't wait another day before it checks again
    expect([looks(), kit.scanner.glances.length]).toEqual([1, 4]);
    expect(kit.logs).toEqual(['A watched site could not be looked at: This computer isn’t on the site’s network. Farend looks again once it is back. If you moved it on purpose, scan the site once yourself.']);
    kit.scanner.place = () => 'same';
    kit.clock.pass(15 * MINUTE);
    await until(() => looks() === 2);
  });

  it('keeps nothing when it only turns out afterwards to have been another network, unless someone asked', async () => {
    const at = (hosts: number[]): Partial<ScanReport> => ({ vantage: { machine: 'laptop', networks: [{ adapter: 'eth0', ip: '10.20.0.50', cidr: '10.20.0.0/24', gateway: '10.20.0.1' }], targets: ['10.20.0.0/24'] }, hosts: hosts.map((n) => host(n, { ips: [`10.20.0.${n % 100}`] })) });
    const online = async (): Promise<number[]> => (await read(kit.viewer, site.id)).live.hosts.filter((h: Host) => h.online).map((h: Host) => parseInt(h.mac.slice(-2), 16));
    const site = await addSite(kit);
    kit.scanner.answer = () => report(at([1, 20, 30, 31]));
    await watch(site, {});
    await until(async () => (await online()).length === 4);
    kit.scanner.answer = () => report(at([101, 120, 122, 123, 124]));
    kit.clock.pass(15 * MINUTE);
    await until(() => kit.logs.length === 1);
    expect([looks(), await online()]).toEqual([2, [1, 20, 30, 31]]);
    expect(kit.logs[0]).toMatch(/^A scan failed: This computer isn’t on the site’s network\./);
    kit.scanner.place = (last) => (last.hosts.some((h) => h.mac === host(124).mac) ? 'same' : 'unsure');
    kit.clock.pass(15 * MINUTE);
    await until(() => kit.logs.length === 2);
    expect(looks()).toBe(2); // one look at somebody else's network is enough
    kit.scanner.answer = () => report(at([101, 120]));
    await kit.editor.call('startScan', { id: site.id }, { body: ASK });
    await until(async () => (await online()).join() === '101,120');
    kit.clock.pass(15 * MINUTE);
    await until(() => looks() === 4); // whoever asked has said that this is the place
  });

  it('says once for each site what is wrong, however well the others are doing', async () => {
    kit.scanner.answer = ({ targets: [net] }) => report({ hosts: [host(net === ASK.targets[0] ? 1 : 2, { ips: [net.replace('0/24', '7')] })] });
    kit.scanner.place = (last) => (last.hosts[0].mac === host(2).mac ? 'elsewhere' : 'same');
    await watch(await addSite(kit, 'Shop'), {});
    await watch(await addSite(kit, 'Shed'), { request: { ...ASK, targets: ['10.60.0.0/24'] } });
    await until(() => looks() === 2);
    for (let i = 0; i < 3; i++) { await settle(); kit.clock.pass(15 * MINUTE); }
    await settle();
    expect([looks(), kit.logs.length]).toEqual([5, 1]);
  });

  it('goes by its own networks, not by those of a helper at the same site', async () => {
    quick();
    const site = await addSite(kit);
    await watch(site, {});
    await until(async () => (await read(kit.viewer, site.id)).live.hosts.length === 1);
    const { token } = (await kit.admin.call('addProbe', { id: site.id }, { body: { name: 'Shed' } })).body;
    const shed = report({ vantage: { machine: 'pi', networks: [{ adapter: 'eth0', ip: '10.60.0.9', cidr: '10.60.0.0/24', gateway: '10.60.0.1' }], targets: ['10.60.0.0/24'] }, hosts: [host(7, { ips: ['10.60.0.1'] })] });
    expect((await kit.stranger().call('probeReport', {}, { body: shed, headers: { authorization: `Bearer ${token}` } })).status).toBe(200);
    kit.clock.pass(15 * MINUTE);
    await until(() => looks() === 2);
    expect(kit.scanner.glances.map((l) => [l.vantage, l.hosts.map((h) => h.ips)])).toEqual([[report().vantage, [['10.20.0.1']]]]);
  });

  it('steps aside for someone who starts a scan, or turns the watch off, while it is still glancing round', async () => {
    let answer: (p: 'same') => void = () => {};
    await kit.close();
    kit = await startKit({ watchMs: 5, scanner: { runScan: (o) => kit.scanner.answer!(o) as Promise<ScanReport>, listNetworks: async () => [], testCredential: async () => ({ ok: true, message: '' }), placeNow: () => new Promise((ok) => { answer = ok; }) } });
    let scans = 0;
    kit.scanner.answer = async () => { scans++; return report(); };
    const site = await addSite(kit);
    await watch(site, {});
    await settle();
    await watch(site, { on: false });
    answer('same');
    await settle();
    expect([scans, kit.logs]).toEqual([0, []]);
    await watch(site, {});
    await settle();
    await kit.admin.call('removeSite', { id: site.id });
    answer('same');
    await settle();
    expect([scans, kit.logs]).toEqual([0, []]);
  });

  it('refuses waits that are too short or too long', async () => {
    const site = await addSite(kit);
    expect((await watch(site, { every: 1 })).body.message).toBe('The time between looks has to be 5 or more.');
    expect((await watch(site, { every: 2000 })).body.message).toBe('The time between looks has to be 1,440 or less.');
  });
});
