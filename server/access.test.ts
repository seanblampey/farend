// Who may do what, and what every reply carries. The list of addresses comes from shared/routes.ts, so a new one is covered the day it is added.
import Fastify from 'fastify';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pathTo, routes, special, type Access, type RouteName } from '../shared/routes.ts';
import { onlyThroughDoors } from './http.ts';
import { matcher } from './ip.ts';
import { ASK, HERE, addSite, startKit, type Answer, type Kit } from './testkit.ts';

type Entry = { name: string; method: string; url: string; access: Access };
/** Adding an address to `special` without saying here who may use it stops the type check. */
const SPECIAL: Record<Exclude<keyof typeof special, 'probeScript'>, Omit<Entry, 'name'>> = {
  events: { method: 'GET', url: special.events('x'), access: 'viewer' },
  exportSite: { method: 'GET', url: special.exportSite('x'), access: 'viewer' },
  addPhoto: { method: 'POST', url: special.addPhoto('x'), access: 'editor' },
  photo: { method: 'GET', url: special.photo('x', 'y'), access: 'viewer' },
  sharedPhoto: { method: 'GET', url: special.sharedPhoto('x', 'y'), access: 'anyone' },
};
const PARAMS = { id: 'x', key: 'x', token: 'x', probeId: 'x', entry: 'x' };
const ALL: Entry[] = [
  ...(Object.keys(routes) as RouteName[]).map((name) => ({ name, method: routes[name].method, url: pathTo(routes[name], PARAMS), access: routes[name].access })),
  ...Object.entries(SPECIAL).map(([name, x]) => ({ name, ...x })),
];
const LOWER: Record<Access, ('viewer' | 'editor')[]> = { anyone: [], viewer: [], editor: ['viewer'], admin: ['viewer', 'editor'] };

let kit: Kit;
beforeAll(async () => { kit = await startKit(); });
afterAll(() => kit.close());

describe('who may use each address', () => {
  it('knows about every address', () => {
    expect(ALL.length).toBeGreaterThan(35);
    expect(ALL.filter((x) => x.access === 'anyone').map((x) => x.name).sort()).toEqual(['probeReport', 'setup', 'shared', 'sharedPhoto', 'signIn', 'signOut', 'state']);
  });

  it.each(ALL.filter((x) => x.access !== 'anyone'))('$method $url turns away anyone not signed in', async ({ method, url }) => {
    const r = await kit.stranger().send(method, url, { body: method === 'GET' ? undefined : {} });
    expect([r.status, r.body.error]).toEqual([401, 'signed-out']);
    const forged = await kit.stranger().send(method, url, { headers: { cookie: 'farend_session=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }, body: method === 'GET' ? undefined : {} });
    expect([forged.status, forged.body.error]).toEqual([401, 'signed-out']);
  });

  it.each(ALL.flatMap((x) => LOWER[x.access].map((role) => ({ ...x, role }))))('$method $url turns away a $role', async ({ method, url, role }) => {
    const r = await kit[role].send(method, url, { body: method === 'GET' ? undefined : {} });
    expect([r.status, r.body.error]).toEqual([403, 'not-allowed']);
  });

  it.each(ALL.filter((x) => x.access !== 'anyone'))('$method $url lets in the lowest role it is meant for', async ({ method, url, access }) => {
    const r = await kit[access as 'viewer'].send(method, url, { body: method === 'GET' ? undefined : {} });
    expect([401, 403]).not.toContain(r.status);
  });

  it('goes by the role someone has now, not the one they had when they signed in', async () => {
    const { id } = (await kit.admin.call('addPerson', {}, { body: { name: 'Temp', email: 'temp@example.com', password: 'a long enough one', role: 'editor' } })).body;
    const temp = await kit.signIn('temp@example.com', 'a long enough one');
    expect((await temp.call('networks')).status).toBe(200);
    await kit.admin.call('updatePerson', { id }, { body: { role: 'viewer' } });
    expect((await temp.call('networks')).status).toBe(403);
    await kit.admin.call('removePerson', { id });
    expect((await temp.call('sites')).status).toBe(401);
  });

  it('won’t start if someone adds an address that skips the check', () => {
    const app = Fastify();
    onlyThroughDoors(app);
    expect(() => app.get('/api/secret', () => 'hello')).toThrow(/addDoor/);
    expect(() => app.get('/hello', () => 'hello')).not.toThrow();
  });
});

describe('requests made by another website', () => {
  const changes = ALL.filter((x) => x.method !== 'GET' && x.name !== 'probeReport');

  it.each(changes)('$method $url is ignored without our header, or from another page', async ({ method, url }) => {
    const refused = async (headers: Record<string, string | undefined>): Promise<void> => {
      const r = await kit.admin.send(method, url, { headers, body: {} });
      expect([headers, r.status, r.body.error]).toEqual([headers, 403, 'not-from-here']);
    };
    await refused({ 'x-farend': undefined });
    await refused({ origin: 'https://example.com' });
    await refused({ origin: 'http://localhost:4871' }); // the same computer, but some other program
    await refused({ origin: 'null' });
  });

  it('is fine from our own page', async () => {
    const ok = async (host: string, origin: string): Promise<number> => (await kit.stranger().call('signOut', {}, { headers: { host, origin } })).status;
    expect(await ok('localhost:4870', 'http://localhost:4870')).toBe(200);
    expect(await ok('nas.example', 'https://nas.example')).toBe(200);
    expect(await ok('nas.example:443', 'https://nas.example')).toBe(200);
    expect(await ok('[::1]:4870', 'http://[::1]:4870')).toBe(200);
  });

  it('gets no permission to read our replies', async () => {
    const asked = await kit.stranger().send('OPTIONS', '/api/sites', { headers: { origin: 'https://example.com', 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-farend' } });
    expect(asked.status).toBeGreaterThanOrEqual(400);
    const got = await kit.stranger().send('GET', '/api/state', { headers: { origin: 'https://example.com' } });
    for (const r of [asked, got]) expect(Object.keys(r.headers).filter((h) => h.startsWith('access-control'))).toEqual([]);
  });
});

describe('what every reply carries', () => {
  const check = (r: Answer): void => {
    const policy = String(r.headers['content-security-policy']);
    for (const part of ["default-src 'self'", "script-src 'self'", "style-src 'self'", "connect-src 'self'", "img-src 'self' blob: data:", "worker-src 'self' blob:", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'"]) expect(policy.split('; ')).toContain(part);
    expect(policy).not.toContain('unsafe');
    expect(r.headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' });
    expect(r.headers['permissions-policy']).toContain('camera=()');
  };

  it('has the same safety headers whatever happens', async () => {
    const who = kit.admin;
    const replies: [number, Promise<Answer>][] = [
      [200, who.call('state')], [401, kit.stranger().call('sites')], [403, kit.viewer.call('people')], [404, who.call('site', { id: 'nope' })],
      [404, who.send('GET', '/api/nope')], [404, who.send('GET', '/missing.js')], [503, who.send('GET', '/sites')], [404, who.send('GET', '/probe.mjs')],
      [400, who.send('GET', '/%zz')], [400, who.call('addSite', {}, { body: {} })], [403, who.call('signOut', {}, { headers: { 'x-farend': undefined } })],
    ];
    for (const [status, asked] of replies) {
      const r = await asked;
      expect(r.status).toBe(status);
      check(r);
    }
  });

  it('asks to be kept apart from other windows only where browsers will do it', async () => {
    const asked = async (headers: Record<string, string>): Promise<unknown> => (await kit.stranger().call('state', {}, { headers })).headers['cross-origin-opener-policy'];
    expect(await asked({ host: 'localhost:4870' })).toBe('same-origin');
    // Over plain HTTP from another device they ignore it, and log an error on every page.
    expect(await asked({ host: '10.20.0.5:4870' })).toBeUndefined();
  });

  it('only insists on HTTPS when that is how someone got here', async () => {
    const secure = { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'farend.example' };
    // Nobody said to trust a proxy, so anyone could have written these headers.
    expect((await kit.stranger().call('state', {}, { headers: secure })).headers['strict-transport-security']).toBeUndefined();

    const proxied = await startKit({ trustProxy: matcher(['10.0.0.5']), people: false });
    const ask = async (from: string, headers: Record<string, string>): Promise<unknown> => (await proxied.stranger().call('state', {}, { headers, from })).headers['strict-transport-security'];
    expect(await ask('10.0.0.5', secure)).toMatch(/^max-age=\d+/);
    expect(await ask('10.0.0.5', { ...secure, 'x-forwarded-proto': 'http' })).toBeUndefined();
    expect(await ask('10.0.0.6', secure)).toBeUndefined();
    // Browsers stretch this over every port of the name, and whatever else is there may only speak HTTP.
    expect(await ask('10.0.0.5', { ...secure, 'x-forwarded-host': 'nas.example:8443' })).toBeUndefined();
    expect(await ask('10.0.0.5', { ...secure, 'x-forwarded-host': 'farend.example:443' })).toMatch(/^max-age=\d+/);
    await proxied.close();
  });

  it('is squashed when it is big and the browser can open it, because the Wi-Fi beside a rack is often weak', async () => {
    const { id } = await addSite(kit, 'Saltbush Brewing', 'sample');
    const ask = (url: string, headers = {}) => kit.app.inject({ url, headers: { host: HERE, cookie: kit.viewer.cookie, ...headers } });
    const whole = await ask(`/api/sites/${id}`);
    const small = await ask(`/api/sites/${id}`, { 'accept-encoding': 'gzip, deflate, br' });
    expect(whole.headers['content-encoding']).toBeUndefined();
    expect(small.headers).toMatchObject({ 'content-encoding': 'gzip', 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    expect(small.rawPayload.length).toBeLessThan(whole.rawPayload.length / 5);
    expect(JSON.parse(gunzipSync(small.rawPayload).toString())).toEqual(whole.json());
    // A few words are quicker sent as they are.
    expect((await ask('/api/state', { 'accept-encoding': 'gzip' })).headers['content-encoding']).toBeUndefined();
  });

  it('never lets a browser keep a copy of private answers', async () => {
    for (const r of [await kit.admin.call('people'), await kit.admin.call('state'), await kit.stranger().call('sites')]) expect(r.headers['cache-control']).toBe('no-store');
  });
});

describe('requests that make no sense', () => {
  const post = (body: unknown, headers: Record<string, string> = {}): Promise<Answer> => kit.editor.send('POST', '/api/sites', { body, headers });
  const JSON_TYPE = { 'content-type': 'application/json' };

  it('says what is wrong in plain words', async () => {
    const wrong = async (body: unknown, headers?: Record<string, string>): Promise<[number, string, string]> => { const r = await post(body, headers); return [r.status, r.body.error, r.body.message]; };
    expect(await wrong({ name: '', code: '', address: '', starter: 'blank' })).toEqual([400, 'bad-request', 'Give it a name.']);
    expect(await wrong({ name: 'A', code: 'much too long a code', address: '', starter: 'blank' })).toEqual([400, 'bad-request', 'The code is too long. The most is 12 characters.']);
    expect(await wrong({ name: 'A', code: '', address: '' })).toEqual([400, 'bad-request', '“starter” isn’t one of the choices.']);
    expect(await wrong('{"name":', JSON_TYPE)).toEqual([400, 'bad-request', 'That request arrived damaged. Try again.']);
    expect(await wrong('', JSON_TYPE)).toEqual([400, 'bad-request', 'That is missing.']);
    expect(await wrong('name=A', { 'content-type': 'application/x-www-form-urlencoded' })).toEqual([415, 'wrong-type', 'Farend can’t read that kind of request.']);
    expect(await wrong('{}', { 'content-type': 'text/plain' })).toEqual([415, 'wrong-type', 'Farend can’t read that kind of request.']);
    expect((await wrong('{"__proto__":{"role":"admin"},"name":"A"}', JSON_TYPE)).slice(0, 2)).toEqual([400, 'bad-request']);
  });

  it('stops reading when there is too much', async () => {
    const r = await post({ name: 'x'.repeat(1024 * 1024), code: '', address: '', starter: 'blank' });
    expect([r.status, r.body.error, r.body.message]).toEqual([413, 'too-big', 'That is too big to send. The most Farend takes here is 1 MB.']);
  });

  it('takes no more from someone who isn’t signed in than the longest form they could fill in', async () => {
    const theirs = ALL.filter((x) => x.access === 'anyone' && x.method !== 'GET' && x.name !== 'probeReport'); // helpers prove who they are first
    for (const { method, url } of [...theirs, { method: 'POST', url: '/api/nope' }, { method: 'PUT', url: '/anywhere/else' }]) {
      const r = await kit.stranger().send(method, url, { body: { email: 'x'.repeat(5000) } });
      expect([url, r.status, r.body.error]).toEqual([url, 413, 'too-big']);
    }
    const long = (n: number): string => '\u0001'.repeat(n); // six characters each by the time it is sent
    const said = async (name: RouteName, body: object, who = kit.stranger()): Promise<string> => (await who.call(name, {}, { body })).body.error;
    expect(await said('signIn', { email: long(200), password: long(200) })).toBe('wrong-password');
    expect(await said('changePassword', { current: long(200), next: long(200) }, kit.viewer)).toBe('wrong-password');
    expect(await said('setup', { name: 'é'.repeat(120), email: `${'a'.repeat(60)}@${'b.'.repeat(90)}example.com`, password: long(200), code: long(40) })).toBe('already-set-up');
  });

  it('keeps its own faults to itself, but writes them down', async () => {
    kit.scanner.networks = null as never;
    const r = await kit.editor.call('networks');
    kit.scanner.networks = [];
    expect([r.status, r.body.error]).toEqual([500, 'server-fault']);
    expect(r.text).not.toMatch(/expected|zod|\.ts/i);
    expect(kit.logs.at(-1)).toMatch(/^GET \/api\/networks failed: /);
  });

  it('treats every id as a name, never as a path', async () => {
    for (const id of ['..', '../..', '..\\..', 'a/b', 'a.b', '%00', 'a b', 'x'.repeat(81), '__proto__%20']) {
      const r = await kit.admin.send('GET', `/api/sites/${encodeURIComponent(id)}`);
      expect([id, r.status]).toEqual([id, 404]);
    }
  });

  it('tells people who can help when they aren’t allowed', async () => {
    expect((await kit.viewer.call('startScan', { id: 'x' }, { body: ASK })).body.message).toBe('Your account can look but not change things. An admin can make you an editor.');
    expect((await kit.editor.call('people')).body.message).toBe('Only an admin can do that.');
    expect((await kit.stranger().call('sites')).body.message).toBe('Sign in to do that.');
  });
});
