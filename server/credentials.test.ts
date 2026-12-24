import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScanError } from '../discovery/index.ts';
import type { UnifiLogin } from '../discovery/unifi/index.ts';
import { special } from '../shared/routes.ts';
import type { Credential, NewCredential, Site } from '../shared/schema.ts';
import { ASK, addSite, host, listen, report, stages, startKit, until, type Answer, type Kit } from './testkit.ts';

let kit: Kit;
beforeEach(async () => { kit = await startKit(); });
afterEach(async () => { vi.useRealTimers(); await kit.close(); });

const SECRETS = ['c0mmunity-hush', 'auth-k3y-hush', 'priv-k3y-hush', 'un1fi "key"/hush+=='];
const LOGINS: NewCredential[] = [
  { type: 'snmp-community', name: 'All switches', community: SECRETS[0] },
  { type: 'snmp-v3', name: 'Core switch', user: 'monitor', authProtocol: 'sha256', authKey: SECRETS[1], privProtocol: 'aes', privKey: SECRETS[2] },
  { type: 'unifi', name: 'Console', address: 'https://someone:else@10.20.0.1', apiKey: SECRETS[3], allowSelfSigned: true },
];
const add = async (c: NewCredential): Promise<{ id: string }> => (await kit.admin.call('addCredential', {}, { body: c })).body;
const tryIt = (id: string, address = '10.20.0.2'): Promise<Answer> => kit.admin.call('testCredential', { id }, { body: { address } });
/** Every way a secret might be written: as it is, inside JSON, or inside an address. */
const spellings = SECRETS.flatMap((s) => [s, JSON.stringify(s).slice(1, -1), encodeURIComponent(s), Buffer.from(s).toString('base64'), Buffer.from(s).toString('hex')]);
const leaks = (text: string): string[] => spellings.filter((s) => text.includes(s));

describe('saved logins', () => {
  it('go in, and only a harmless hint comes back', async () => {
    for (const c of LOGINS) await add(c);
    const list = (await kit.editor.call('credentials')).body;
    expect(list.map((c: { name: string; type: string; hint: string }) => [c.name, c.type, c.hint])).toEqual([['All switches', 'snmp-community', ''], ['Console', 'unifi', '10.20.0.1'], ['Core switch', 'snmp-v3', 'user monitor']]);
    expect(Object.keys(list[0]).sort()).toEqual(['createdAt', 'hint', 'id', 'lastUsedAt', 'name', 'siteId', 'type']);
  });

  it('reach the scanner exactly as they were typed, even after a restart', async () => {
    const ids = [];
    for (const c of LOGINS) ids.push((await add(c)).id);
    await kit.restart();
    const site = await addSite(kit);
    await kit.editor.call('startScan', { id: site.id }, { body: { ...ASK, credentialIds: ids } });
    expect(kit.scanner.runs[0].options.credentials).toMatchObject(LOGINS);
    expect((await kit.editor.call('credentials')).body.every((c: { lastUsedAt: string | null }) => c.lastUsedAt)).toBe(true);
  });

  it('can’t be read from the disk without the key', async () => {
    for (const c of LOGINS) await add(c);
    await kit.app.close();
    const files = readdirSync(kit.dir).filter((f) => f !== 'secret.key').map((f) => readFileSync(join(kit.dir, f), 'latin1')).join('');
    expect(files).toContain('All switches');
    expect(leaks(files)).toEqual([]);
    writeFileSync(join(kit.dir, 'secret.key'), Buffer.alloc(32, 7)); // a key from some other backup
    await kit.restart();
    const [first] = (await kit.editor.call('credentials')).body;
    const r = await tryIt(first.id);
    expect([r.status, r.body.message]).toEqual([409, 'Farend can’t read the saved login “All switches” any more, because its key file has changed. Remove it and add it again.']);
  });

  it('are gone once removed', async () => {
    const { id } = await add(LOGINS[0]);
    expect((await kit.admin.call('removeCredential', { id })).body).toEqual({ ok: true });
    expect((await kit.admin.call('removeCredential', { id })).status).toBe(404);
    expect((await tryIt(id)).status).toBe(404);
  });
});

describe('a saved login for one site', () => {
  let [harbour, brewery]: Site[] = [];
  beforeEach(async () => { [harbour, brewery] = [await addSite(kit, 'Harbour Office'), await addSite(kit)]; });
  const scan = (site: Site, ...ids: string[]): Promise<Answer> => kit.editor.call('startScan', { id: site.id }, { body: { ...ASK, credentialIds: ids } });
  const list = async (): Promise<Credential[]> => (await kit.editor.call('credentials')).body;

  it('is refused at any other site, and one for every site is not', async () => {
    const [theirs, shared] = [await add({ ...LOGINS[0], siteId: harbour.id }), await add({ ...LOGINS[1], siteId: null })];
    const no = await scan(brewery, shared.id, theirs.id);
    expect([no.status, no.body.message]).toEqual([400, 'The saved login “All switches” belongs to another site, so it can’t be used here. Choose another one.']);
    expect(kit.scanner.runs).toEqual([]);
    expect((await list()).map((c) => [c.siteId, c.lastUsedAt])).toEqual([[harbour.id, null], [null, null]]);
    for (const r of [await scan(harbour, shared.id, theirs.id), await scan(brewery, shared.id)]) expect(r.status).toBe(200);
    expect(kit.scanner.runs.map((r) => r.options.credentials)).toEqual([[LOGINS[1], LOGINS[0]], [LOGINS[1]]]);
  });

  it('is for every site when nobody says which', async () => {
    const { id } = await add(LOGINS[0]);
    expect((await list())[0].siteId).toBeNull();
    for (const site of [harbour, brewery]) expect((await scan(site, id)).status).toBe(200);
  });

  it('goes when its site does, and doesn’t come back with the site', async () => {
    const [theirs, ours, shared] = [await add({ ...LOGINS[0], siteId: harbour.id }), await add({ ...LOGINS[1], siteId: brewery.id }), await add(LOGINS[2])];
    const { body: file } = await kit.viewer.send('GET', special.exportSite(harbour.id));
    await kit.admin.call('removeSite', { id: harbour.id });
    expect((await kit.editor.call('importSite', {}, { body: file })).body.id).toBe(harbour.id);
    expect((await list()).map((c) => c.id).sort()).toEqual([ours.id, shared.id].sort());
    expect((await scan(harbour, theirs.id)).status).toBe(404);
  });

  it('can only be added for a site that is here', async () => {
    const r = await kit.admin.call('addCredential', {}, { body: { ...LOGINS[0], siteId: 'nowhere' } });
    expect([r.status, r.body.message]).toEqual([404, 'That site isn’t here. It may have been removed.']);
    expect(await list()).toEqual([]);
  });

  it('can still be tried', async () => {
    expect((await tryIt((await add({ ...LOGINS[0], siteId: harbour.id })).id)).body.ok).toBe(true);
    expect(kit.scanner.tried[0].credential).toEqual(LOGINS[0]);
  });
});

describe('trying a saved login', () => {
  it('uses the address typed for SNMP, and the console’s own for UniFi', async () => {
    const [snmp, , unifi] = [await add(LOGINS[0]), null, await add({ ...LOGINS[2], address: '10.20.0.1' } as NewCredential)];
    expect((await tryIt(snmp.id, ' 10.20.0.2 ')).body).toEqual({ ok: true, message: 'It answered.' });
    await tryIt(unifi.id, '');
    expect(kit.scanner.tried.map((t) => t.address)).toEqual(['10.20.0.2', '10.20.0.1']);
    expect((await tryIt(snmp.id, '')).body.message).toBe('Type the address of a switch to try this login on.');
  });

  it('never sends one out to the internet unless Farend was told it may', async () => {
    const snmp = await add(LOGINS[0]);
    const unifi = await add({ ...LOGINS[2], address: '203.0.113.9' } as NewCredential);
    for (const r of [await tryIt(snmp.id, '198.51.100.7'), await tryIt(unifi.id, '10.20.0.1')]) expect([r.status, r.body.message]).toEqual([400, expect.stringContaining('out on the internet')]);
    expect(kit.scanner.tried).toEqual([]);
    const open = await startKit({ allowPublic: true });
    const { id } = (await open.admin.call('addCredential', {}, { body: LOGINS[0] })).body;
    expect((await open.admin.call('testCredential', { id }, { body: { address: '198.51.100.7' } })).body.ok).toBe(true);
    await open.close();
  });

  it.each([
    '198.51.100.7:161', '2001:db8::7', '[2001:db8::7]', '[2001:db8::7]:161', '::ffff:198.51.100.7', '3325256711', '0xc6336407', '0306.51.0144.7:161', '198.51.25607',
    'https://198.51.100.7/login?x=1', 'snmp://198.51.100.7', '//198.51.100.7', 'me:pass@198.51.100.7', '10.20.0.2@198.51.100.7:161', '198.51.100.7#@10.20.0.2', '１９８。51.100.7',
  ])('knows an address on the internet when it is written as %s', async (address) => {
    const r = await tryIt((await add(LOGINS[0])).id, address);
    expect([r.status, r.body.message]).toEqual([400, expect.stringContaining('out on the internet')]);
    expect(kit.scanner.tried).toEqual([]);
  });

  it('leaves every other address as it was typed', async () => {
    const { id } = await add(LOGINS[0]);
    const near = ['10.20.0.2:161', '[fd00::9]:161', 'fe80::9%eth0', '0x0a140002', 'https://10.20.0.1/login', 'switch.example', 'switch.example:161', 'https://unifi.example:8443/login', 'not an address'];
    for (const address of near) expect((await tryIt(id, address)).status).toBe(200);
    expect(kit.scanner.tried.map((t) => t.address)).toEqual(near);
  });

  it('gives up after half a minute', async () => {
    const { id } = await add(LOGINS[0]);
    kit.scanner.test = () => new Promise(() => {});
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const asked = tryIt(id);
    while (!kit.scanner.tried.length) await new Promise((r) => setImmediate(r));
    vi.advanceTimersByTime(30_000);
    expect((await asked).body).toEqual({ ok: false, message: 'Nothing answered in time. Check the address, and that this login is turned on there.' });
    expect(kit.scanner.tried[0].signal?.aborted).toBe(true); // nothing goes on asking when nobody is waiting
  });

  it('tries only a few at once, because each is a program of its own', async () => {
    const { id } = await add(LOGINS[0]);
    const done: (() => void)[] = [];
    kit.scanner.test = () => new Promise((resolve) => { done.push(() => resolve({ ok: true, message: 'It answered.' })); });
    const first = [1, 2, 3].map(() => tryIt(id));
    await until(() => done.length === 3);
    const r = await tryIt(id);
    expect([r.status, r.body]).toEqual([409, { error: 'busy', message: 'Farend is trying 3 logins already. Wait until one of them is done, then try again.' }]);
    done[0]();
    await first[0];
    const next = tryIt(id);
    await until(() => done.length === 4);
    for (const finish of done) finish();
    expect((await Promise.all([...first, next])).map((x) => x.body.ok)).toEqual([true, true, true, true]);
  });
});

describe('the certificate of a console', () => {
  const A = '443 aaaa', B = '443 bbbb';
  let id = '';
  let site: Site;
  beforeEach(async () => { ({ id } = await add(LOGINS[2])); site = await addSite(kit); });
  /** What the scanner was told the certificate is, by the newest scan or test. */
  const asked = async (by: 'scan' | 'test', afresh?: boolean): Promise<UnifiLogin> => {
    if (by === 'test') { await kit.admin.call('testCredential', { id }, { body: { address: '', afresh } }); return kit.scanner.tried.at(-1)!.credential as UnifiLogin; }
    await until(async () => (await kit.editor.call('startScan', { id: site.id }, { body: { ...ASK, credentialIds: [id] } })).status === 200);
    const run = kit.scanner.runs.at(-1)!;
    run.finish({ hosts: [host(1)] });
    return run.options.credentials[0] as UnifiLogin;
  };

  it('is remembered from the first time its login works, whoever tried it, and after a restart', async () => {
    const first = await asked('scan');
    expect(first.certificate).toBe('');
    first.onCertificate?.(A);
    expect((await asked('test')).certificate).toBe(A);
    await kit.restart();
    expect((await asked('scan')).certificate).toBe(A);
  });

  it('can be replaced by an admin, once the login works with the new one', async () => {
    (await asked('test')).onCertificate?.(A);
    kit.scanner.test = async () => ({ ok: false, changed: true, message: 'Another certificate.' });
    expect((await kit.admin.call('testCredential', { id }, { body: { address: '' } })).body).toEqual({ ok: false, changed: true, message: 'Another certificate.' });
    const again = await asked('test', true);
    expect(again.certificate).toBe('');
    expect((await asked('test')).certificate).toBe(A); // accepting it changes nothing until it has worked
    again.onCertificate?.(B);
    expect((await asked('scan')).certificate).toBe(B);
    expect((await kit.editor.call('testCredential', { id }, { body: { address: '', afresh: true } })).status).toBe(403);
  });

  it('is never told to anybody', async () => {
    (await asked('test')).onCertificate?.(A);
    expect((await kit.admin.call('credentials')).text).not.toContain('aaaa');
  });
});

describe('secrets', () => {
  it('never appear in a reply, a live update or a log, whatever goes wrong', async () => {
    const ids: string[] = [];
    for (const c of LOGINS) ids.push((await add(c)).id);
    const site: Site = await addSite(kit);
    const page = await listen(kit, kit.viewer, site.id);
    const all = SECRETS.join(' and ');

    // Switches and libraries repeat what they were sent, so every message from them is suspect.
    const sent = (c: unknown): string => Object.values(c as object).join(' and ');
    kit.scanner.test = async (c) => ({ ok: true, message: `Welcome, ${sent(c)}` });
    for (const id of ids) await tryIt(id);
    kit.scanner.test = async (c) => { throw new Error(`Refused: ${sent(c)}`); };
    for (const id of ids) await tryIt(id);

    const scan = (): Promise<Answer> => kit.editor.call('startScan', { id: site.id }, { body: { ...ASK, credentialIds: ids } });
    const again = (): Promise<void> => until(async () => (await scan()).status === 200);
    await scan();
    kit.scanner.runs[0].options.onStages?.(stages('running').map((s) => ({ ...s, note: `Asked with ${all}`.slice(0, 200) })));
    kit.scanner.runs[0].options.onFound?.({ key: host(1).key, label: `sw ${all}`, total: 1 });
    kit.scanner.runs[0].options.onProblem?.('switches', new Error(`Didn’t like ${all}`));
    kit.scanner.runs[0].finish({ hosts: [host(1)], stages: stages().map((s) => ({ ...s, note: all })), advice: [{ id: 'a1', tone: 'tip', title: all, text: all }] });
    await until(() => page.events.some((e) => e.type === 'scan-ended'));
    await again();
    kit.scanner.runs.at(-1)?.fail(new Error(`Timed out sending ${all}`));
    kit.scanner.answer = async () => { throw new ScanError(`Could not use ${all}`); };
    await until(async () => (await scan()).status === 400);

    // Mistakes made while typing one in.
    await kit.admin.call('addCredential', {}, { body: { ...LOGINS[1], authProtocol: SECRETS[1], privKey: SECRETS[2].repeat(100) } });
    await kit.admin.call('addCredential', {}, { body: { ...LOGINS[0], community: [SECRETS[0]], [SECRETS[0]]: 1 } });
    await kit.admin.send('POST', '/api/credentials', { body: `{"community":"${SECRETS[0]}"`, headers: { 'content-type': 'application/json' } });
    for (const name of ['credentials', 'state', 'sites'] as const) await kit.admin.call(name);
    for (const name of ['site', 'activity', 'probes'] as const) await kit.admin.call(name, { id: site.id });
    await kit.viewer.send('GET', special.exportSite(site.id));
    const { url } = (await kit.editor.call('setShare', { id: site.id }, { body: { on: true, details: true, fresh: false } })).body;
    await kit.stranger().call('shared', { token: url.split('/s/')[1] });
    for (const id of ids) await kit.admin.call('removeCredential', { id });

    expect(leaks(kit.said.join('\n'))).toEqual([]);
    expect(leaks(JSON.stringify(page.events))).toEqual([]);
    expect(leaks(kit.logs.join('\n'))).toEqual([]);
    expect(kit.logs.join('\n')).toContain('[hidden]'); // they were there to be found
    expect(kit.said.join('\n')).toContain('[hidden]');
    expect(kit.said.length).toBeGreaterThan(30);
    page.close();
  });
});
