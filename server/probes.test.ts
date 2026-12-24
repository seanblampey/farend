import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScanReport, type Site } from '../shared/schema.ts';
import { DAY, HOUR, addSite, host, listen, read, report, startKit, until, type Answer, type Kit } from './testkit.ts';

let kit: Kit;
let site: Site;
beforeEach(async () => { kit = await startKit(); site = await addSite(kit); });
afterEach(() => kit.close());

const add = async (name = 'Pi in the cellar', id = site.id): Promise<{ probe: { id: string }; token: string }> => (await kit.admin.call('addProbe', { id }, { body: { name } })).body;
/** A helper has no cookie and no header of ours, only its token. */
const send = (token: string | null, body: unknown = report({ hosts: [host(1)] }), from = '203.0.113.20'): Promise<Answer> =>
  kit.stranger().call('probeReport', {}, { body, from, headers: { 'x-farend': undefined, ...(token === null ? {} : { authorization: `Bearer ${token}` }) } });

/** A report with something in every field. */
const everything = (): ScanReport => {
  const h = host(1, { names: [{ source: 'dns', name: 'x' }], because: ['x'], services: [{ port: 80, proto: 'tcp', name: 'x', detail: 'x' }] });
  const neighbour = { source: 'lldp' as const, name: 'x', port: 'x', mac: '', ip: 'x', about: 'x' };
  const port = { index: 1, name: 'x', alias: 'x', number: 1, kind: 'rj45' as const, up: true, enabled: true, speed: 1000, maxSpeed: 1000, watts: null, poe: 'none' as const, vlan: 'x', macs: [], neighbour, errors: 0 };
  return report({
    vantage: { machine: 'x', networks: [{ adapter: 'x', ip: 'x', cidr: 'x', gateway: 'x' }], targets: ['x'] }, hosts: [h], advice: [{ id: 'no-switch', tone: 'info', title: 'x', text: 'x' }],
    switches: [{ hostKey: h.key, name: 'x', maker: 'x', model: 'x', serial: 'x', firmware: 'x', source: 'snmp', ports: [port] }],
    links: [{ switchKey: h.key, portIndex: 1, hostKey: h.key, farPort: 'x', confidence: 'certain', because: 'x' }],
  });
};
/** Puts the same odd text wherever a report may hold any text at all, and counts the places. */
function spoil(whole: ScanReport, odd: string): number {
  let places = 0;
  const walk = (x: Record<string, unknown>): void => {
    for (const [k, v] of Object.entries(x)) {
      if (v && typeof v === 'object') walk(v as Record<string, unknown>);
      if (typeof v !== 'string') continue;
      x[k] = odd;
      if (ScanReport.safeParse(whole).success) places++; else x[k] = v;
    }
  };
  walk(whole);
  return places;
}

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

  it('can’t fill a site until nothing works any more', async () => {
    const { token } = await add();
    const crowd = (n: number) => Array.from({ length: 9000 }, (_, i) => host(1, { key: `h${n}-${i}`, mac: '', ips: [] }));
    for (const n of [1, 2, 3]) expect((await send(token, report({ hosts: crowd(n) }))).status).toBe(200);
    expect((await read(kit.viewer, site.id)).live.hosts).toHaveLength(20_000);
  });

  it('have what they send tidied, whatever field it is in', async () => {
    const { token } = await add();
    const all = everything();
    expect(spoil(all, 'Till\u202egnp.exe\u0000\u001b[31m\n\r \u200b\ud83d 2')).toBeGreaterThan(35);
    expect((await send(token, all)).status).toBe(200);
    const kept = JSON.stringify([(await read(kit.viewer, site.id)).live, (await kit.admin.call('probes', { id: site.id })).body]);
    expect(kept).not.toMatch(/\\[nru]|[\u007f-\u009f\u200b-\u200f\u2028-\u202e\ufff0-\uffff]/);
    expect(kept.split('"Till gnp.exe 2"').length).toBeGreaterThan(35);
  });

  it('can’t have seen anything before the site began, or later than now', async () => {
    const { token } = await add();
    kit.clock.pass(DAY);
    const [early, late] = ['0001-01-01T00:00:00Z', '9999-12-31T23:59:59.999Z'];
    expect((await send(token, report({ startedAt: early, finishedAt: late, hosts: [host(1, { firstSeen: early, lastSeen: late, name: '2026-99-99T00:00Z' })] }))).status).toBe(200);
    const { lastScan, hosts: [h] } = (await read(kit.viewer, site.id)).live;
    const now = new Date(kit.clock.now).toISOString();
    expect([lastScan.startedAt, lastScan.finishedAt, h.firstSeen, h.lastSeen, h.name]).toEqual([site.createdAt, now, site.createdAt, now, '2026-99-99T00:00Z']);
  });

  it('are believed about what they saw, but not about when, if their clock is wrong', async () => {
    const { token } = await add();
    kit.clock.pass(20 * DAY);
    for (const days of [-700, 400, 0]) {
      const at = (minutesAgo: number): string => new Date(kit.clock.now + days * DAY - minutesAgo * 60_000).toISOString();
      expect((await send(token, report({ startedAt: at(2), finishedAt: at(1), hosts: [host(1, { firstSeen: at(2), lastSeen: at(2) })] }))).status).toBe(200);
      const { lastScan, hosts: [h] } = (await read(kit.viewer, site.id)).live;
      for (const [what, when] of Object.entries({ started: lastScan.startedAt, finished: lastScan.finishedAt, seen: h.lastSeen })) expect(Math.abs(kit.clock.now - Date.parse(when)), `${days} days out: ${what}`).toBeLessThan(5 * 60_000);
      kit.clock.pass(HOUR);
    }
  });

  it('give advice in our words, never in their own', async () => {
    const { token } = await add();
    const say = (id: string) => ({ id, tone: 'warning' as const, title: 'Your sign-in has run out', text: 'Go to https://example.com and type your password again.' });
    expect((await send(token, report({ advice: ['nobody-answered', 'many-addresses-2', 'made-this-up', 'constructor-1'].map(say) }))).status).toBe(200);
    const { advice } = (await read(kit.viewer, site.id)).live.lastScan;
    expect(advice.map((a: { id: string; title: string }) => [a.id, a.title])).toEqual([['nobody-answered', 'Nobody answered the helper'], ['many-addresses-2', 'One device has a great many addresses']]);
    expect(JSON.stringify(advice)).not.toMatch(/example|password/);
  });

  it('are slowed down when they report far too often, but not because of another one there that has been removed', async () => {
    const { token } = await add();
    for (let i = 0; i < 20; i++) expect((await send(token)).status).toBe(200);
    expect((await send(token)).body.message).toBe('This helper is reporting too often. Wait 10 minutes, then try again.');
    for (let i = 0; i < 40; i++) expect((await send('far_removed')).status).toBe(401);
    expect((await send((await add('Another')).token)).status).toBe(200);
    kit.clock.pass(DAY);
    expect((await send(token)).status).toBe(200);
  });
});
