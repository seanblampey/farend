import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Site } from '../shared/schema.ts';
import { DAY, addSite, host, listen, read, report, startKit, until, type Answer, type Kit } from './testkit.ts';

let kit: Kit;
let site: Site;
beforeEach(async () => { kit = await startKit(); site = await addSite(kit); });
afterEach(() => kit.close());

const add = async (name = 'Pi in the cellar', id = site.id): Promise<{ probe: { id: string }; token: string }> => (await kit.admin.call('addProbe', { id }, { body: { name } })).body;
/** A helper has no cookie and no header of ours, only its token. */
const send = (token: string | null, body: unknown = report({ hosts: [host(1)] }), from = '203.0.113.20'): Promise<Answer> =>
  kit.stranger().call('probeReport', {}, { body, from, headers: { 'x-farend': undefined, ...(token === null ? {} : { authorization: `Bearer ${token}` }) } });

describe('on-site helpers', () => {
  it('report for their own site and nobody else’s', async () => {
    const other = await addSite(kit, 'Another');
    const { probe, token } = await add();
    expect(token).toMatch(/^far_[\w-]{43}$/); // 256 bits
    const page = await listen(kit, kit.viewer, site.id);
    expect((await send(token)).body).toEqual({ ok: true });
    await until(() => page.events.some((e) => e.type === 'live' && e.live.hosts.length === 1));
    expect((await read(kit.viewer, site.id)).live.lastScan.vantage.machine).toBe('office-pc');
    expect((await read(kit.viewer, other.id)).live.hosts).toEqual([]);
    const [listed] = (await kit.editor.call('probes', { id: site.id })).body;
    expect(listed).toEqual({ ...probe, machine: 'office-pc', lastReportAt: new Date(kit.clock.now).toISOString() });
    page.close();
  });

  it('keep working after a restart, and stop when removed', async () => {
    const { probe, token } = await add();
    await kit.restart();
    expect((await send(token)).status).toBe(200);
    expect((await kit.admin.call('removeProbe', { id: site.id, probeId: probe.id })).body).toEqual({ ok: true });
    expect((await kit.admin.call('removeProbe', { id: site.id, probeId: probe.id })).status).toBe(404);
    const r = await send(token);
    expect([r.status, r.body.message]).toEqual([401, 'Farend doesn’t know this helper. Its token may be mistyped, or the helper may have been removed. Add it again to get a new token.']);
  });

  it('show their token once, and it is never kept', async () => {
    const { token } = await add();
    for (const name of ['probes', 'site'] as const) expect((await kit.admin.call(name, { id: site.id })).text).not.toContain(token);
    await kit.app.close();
    const files = readdirSync(kit.dir).map((f) => readFileSync(join(kit.dir, f), 'latin1')).join('');
    expect(files).not.toContain(token);
    await kit.restart();
  });

  it('are refused without the right token, before anything they send is read', async () => {
    const { token } = await add();
    for (const wrong of [null, '', 'far_wrong', token.slice(0, -1), `${token}x`]) expect([wrong, (await send(wrong, { nonsense: true })).status]).toEqual([wrong, 401]);
    // Being signed in is no substitute.
    expect((await kit.admin.call('probeReport', {}, { body: report() })).status).toBe(401);
    // Far too much, from someone we don't know: told no at the door instead of 'too big'.
    expect((await send('far_wrong', 'x'.repeat(51 * 1024 * 1024))).status).toBe(401);
  });

  it('can’t send too much, or something that isn’t a report', async () => {
    const { token } = await add();
    const big = await send(token, { ...report(), advice: 'x'.repeat(50 * 1024 * 1024) });
    expect([big.status, big.body.message]).toEqual([413, 'That is too big to send. The most Farend takes here is 50 MB.']);
    for (const bad of [{}, { ...report(), hosts: [{ key: '../../etc' }] }, { ...report(), hosts: 'none' }, []]) expect((await send(token, bad)).status).toBe(400);
    expect((await read(kit.viewer, site.id)).live.lastScan).toBeNull();
  });

  it('are slowed down when they report far too often, and so is anyone guessing tokens', async () => {
    const { token } = await add();
    for (let i = 0; i < 20; i++) expect((await send(token)).status).toBe(200);
    expect((await send(token)).body.message).toBe('This helper is reporting too often. Wait 10 minutes, then try again.');
    const { token: second } = await add('Another');
    expect((await send(second)).status).toBe(200);
    for (let i = 0; i < 20; i++) expect((await send(`far_guess${i}`)).status).toBe(401);
    expect((await send(second)).body.message).toBe('Too many tokens that don’t work. Wait 15 minutes, then try again.');
    expect((await send(second, report(), '203.0.113.21')).status).toBe(200);
    kit.clock.pass(DAY);
    expect((await send(token)).status).toBe(200);
  });
});
