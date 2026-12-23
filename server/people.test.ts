import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { matcher } from './ip.ts';
import { sha256 } from './sessions.ts';
import { DAY, HOUR, PASSWORD, startKit, type Answer, type Kit } from './testkit.ts';

let kit: Kit;
const MINUTE = 60_000;
const FIRST = { name: 'Ada Admin', email: 'ada@example.com', password: PASSWORD, code: '' };
const LAN = { from: '10.20.0.9', headers: { host: '10.20.0.2:4870' } };
const said = (r: Answer): [number, string] => [r.status, r.body.error];
const cookieOf = (r: Answer): string => String([r.headers['set-cookie'] ?? ''].flat()[0]);

describe('setting Farend up the first time', () => {
  beforeEach(async () => { kit = await startKit({ people: false }); });
  afterEach(() => kit.close());
  const code = (): string => kit.app.farend.setupCode() ?? '';

  it('needs no code at the computer it runs on', async () => {
    const who = kit.stranger();
    expect((await who.call('state')).body).toMatchObject({ setupNeeded: true, setupCodeNeeded: false, user: null });
    const r = await who.call('setup', {}, { body: FIRST });
    expect(r.body).toMatchObject({ name: 'Ada Admin', email: 'ada@example.com', role: 'admin' });
    expect((await who.call('state')).body).toMatchObject({ setupNeeded: false, setupCodeNeeded: false, user: { email: 'ada@example.com' } });
    expect(kit.app.farend.setupCode()).toBeNull();
  });

  it.each([
    ['from another device', LAN],
    ['when another website has pointed its name at this computer', { headers: { host: 'evil.example:4870' } }],
    ['through a proxy on this computer', { headers: { 'x-forwarded-for': '203.0.113.9' } }],
    ['through a proxy that hides the address', { headers: { 'x-forwarded-proto': 'https' } }],
  ])('needs the code %s', async (_, how) => {
    const who = kit.stranger();
    expect((await who.call('state', {}, how)).body).toMatchObject({ setupNeeded: true, setupCodeNeeded: true, addresses: [], settings: { publicUrl: '' } });
    expect(said(await who.call('setup', {}, { body: FIRST, ...how }))).toEqual([403, 'setup-code']);
    expect(said(await who.call('setup', {}, { body: { ...FIRST, code: 'AAAA-AAAA-AAAA' }, ...how }))).toEqual([403, 'setup-code']);
    expect(code()).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect((await who.call('setup', {}, { body: { ...FIRST, code: ` ${code().toLowerCase().replaceAll('-', ' ')} ` }, ...how })).status).toBe(200);
  });

  it('always needs the code when there is a proxy in front, because a quiet one makes everyone look local', async () => {
    const proxied = await startKit({ people: false, trustProxy: matcher(['127.0.0.1']) });
    const who = proxied.stranger();
    expect((await who.call('state')).body).toMatchObject({ setupCodeNeeded: true, addresses: [] });
    expect(said(await who.call('setup', {}, { body: FIRST }))).toEqual([403, 'setup-code']);
    expect((await who.call('setup', {}, { body: { ...FIRST, code: proxied.app.farend.setupCode() } })).status).toBe(200);
    await proxied.close();
  });

  it('stops people guessing the code', async () => {
    const who = kit.stranger();
    for (let i = 0; i < 10; i++) expect((await who.call('setup', {}, { body: { ...FIRST, code: `GUESS-${i}` }, ...LAN })).status).toBe(403);
    const r = await who.call('setup', {}, { body: { ...FIRST, code: code() }, ...LAN });
    expect([...said(r), r.body.message, r.headers['retry-after']]).toEqual([429, 'slow-down', 'Too many tries. Wait 15 minutes, then try again.', '900']);
    kit.clock.pass(15 * MINUTE);
    expect((await who.call('setup', {}, { body: { ...FIRST, code: code() }, ...LAN })).status).toBe(200);
  });

  it('happens once, even when several people try at the same moment', async () => {
    const tries = await Promise.all([1, 2, 3, 4, 5].map((n) => kit.stranger().call('setup', {}, { body: { ...FIRST, email: `person${n}@example.com` } })));
    expect(tries.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
    const winner = tries.find((r) => r.status === 200) as Answer;
    const people = await (await kit.signIn(winner.body.email)).call('people');
    expect(people.body).toHaveLength(1);
    expect(said(await kit.stranger().call('setup', {}, { body: FIRST }))).toEqual([409, 'already-set-up']);
  });

  it('uses a new code each time Farend starts', async () => {
    const before = code();
    await kit.restart();
    expect(code()).not.toBe(before);
  });
});

describe('signing in', () => {
  beforeEach(async () => { kit = await startKit(); });
  afterEach(() => kit.close());
  const attempt = (email: string, password: string, from?: string): Promise<Answer> => kit.stranger().call('signIn', {}, { body: { email, password }, from });

  it('gives the browser a cookie that scripts and other websites can’t use', async () => {
    const r = await attempt(' ADA@Example.com ', PASSWORD);
    expect(r.body).toMatchObject({ email: 'ada@example.com', role: 'admin' });
    const [pair, ...flags] = cookieOf(r).split('; ');
    expect(pair).toMatch(/^farend_session=[\w-]{43}$/); // 256 bits
    expect(flags.sort()).toEqual(['HttpOnly', 'Max-Age=2592000', 'Path=/', 'SameSite=Strict']);
  });

  it('keeps that cookie to HTTPS when that is how someone got here', async () => {
    const proxied = await startKit({ trustProxy: matcher(['10.0.0.5']) });
    const over = async (proto: string): Promise<string> => cookieOf(await proxied.stranger().call('signIn', {}, { body: { email: 'ada@example.com', password: PASSWORD }, from: '10.0.0.5', headers: { 'x-forwarded-proto': proto } }));
    expect(await over('https')).toContain('Secure');
    expect(await over('http')).not.toContain('Secure');
    await proxied.close();
  });

  it('keeps only a hash of the cookie and the password on disk', async () => {
    const secret = kit.admin.cookie.split('=')[1];
    await kit.app.close();
    const everything = readdirSync(kit.dir).filter((f) => f.startsWith('farend.db')).map((f) => readFileSync(join(kit.dir, f), 'latin1')).join('');
    expect(everything).toContain(sha256(secret));
    expect(everything).not.toContain(secret);
    expect(everything).not.toContain(PASSWORD);
    await kit.restart();
  });

  it('says the same thing for a wrong password and an unknown person', async () => {
    const [wrong, unknown] = [await attempt('ada@example.com', 'not the password'), await attempt('nobody@example.com', PASSWORD)];
    expect(said(wrong)).toEqual([401, 'wrong-password']);
    expect(unknown.text).toBe(wrong.text);
    expect(cookieOf(wrong)).toBe('');
  });

  it('makes someone wait after ten wrong passwords for one account, wherever they come from', async () => {
    for (let i = 0; i < 10; i++) expect((await attempt('ada@example.com', `guess number ${i}`, `10.20.0.${i}`)).status).toBe(401);
    const r = await attempt('ada@example.com', PASSWORD, '10.20.0.99');
    expect([...said(r), r.body.message]).toEqual([429, 'slow-down', 'Too many tries. Wait 15 minutes, then try again.']);
    expect((await attempt('eddie@example.com', PASSWORD)).status).toBe(200);
    kit.clock.pass(14 * MINUTE + 1000);
    expect((await attempt('ada@example.com', PASSWORD)).body.message).toBe('Too many tries. Wait 59 seconds, then try again.');
    kit.clock.pass(MINUTE);
    expect((await attempt('ada@example.com', PASSWORD)).status).toBe(200);
  });

  it('makes an address wait after thirty wrong tries at different accounts', async () => {
    for (let i = 0; i < 30; i++) expect((await attempt(`person${i}@example.com`, PASSWORD, `2001:db8:1:2::${i}`)).status).toBe(401);
    expect((await attempt('ada@example.com', PASSWORD, '2001:db8:1:2:ffff::1')).status).toBe(429); // the same network
    expect((await attempt('ada@example.com', PASSWORD, '2001:db8:1:3::1')).status).toBe(200);
  });

  it('counts guesses made at the same moment', async () => {
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => attempt('ada@example.com', `guess number ${i}`, `10.20.0.${i}`)));
    expect(all.filter((r) => r.status === 401)).toHaveLength(10);
    expect(all.filter((r) => r.status === 429)).toHaveLength(10);
  });

  it('never slows down someone who gets it right', async () => {
    for (let i = 0; i < 40; i++) expect((await attempt('ada@example.com', PASSWORD)).status).toBe(200);
  });
});

describe('staying signed in', () => {
  beforeEach(async () => { kit = await startKit(); });
  afterEach(() => kit.close());

  it('lasts while someone keeps coming back, and ends thirty days after they stop', async () => {
    for (let i = 0; i < 4; i++) {
      kit.clock.pass(29 * DAY);
      const r = await kit.viewer.call('state');
      expect(r.body.user?.email).toBe('vera@example.com');
      expect(cookieOf(r)).toContain('Max-Age=2592000'); // the browser's own copy is renewed too
    }
    expect(cookieOf(await kit.viewer.call('state'))).toBe(''); // but not on every single request
    kit.clock.pass(30 * DAY + 1000);
    expect((await kit.viewer.call('state')).body.user).toBeNull();
    expect((await kit.viewer.call('sites')).status).toBe(401);
  });

  it('survives Farend being restarted', async () => {
    await kit.restart();
    expect((await kit.editor.call('sites')).status).toBe(200);
  });

  it('ends for good at sign-out, even if someone kept the cookie', async () => {
    const { cookie } = kit.editor;
    const other = await kit.signIn('eddie@example.com');
    const r = await kit.editor.call('signOut');
    expect(cookieOf(r)).toMatch(/^farend_session=; .*(Max-Age=0|Expires=Thu, 01 Jan 1970)/);
    kit.editor.cookie = cookie;
    expect((await kit.editor.call('sites')).status).toBe(401);
    expect((await other.call('sites')).status).toBe(200);
    expect((await kit.stranger().call('signOut')).body).toEqual({ ok: true });
  });

  it('gives a new cookie at each sign-in and forgets the old one', async () => {
    const { cookie: before } = kit.editor;
    await kit.editor.call('signIn', {}, { body: { email: 'eddie@example.com', password: PASSWORD } });
    expect(kit.editor.cookie).not.toBe(before);
    const old = kit.stranger();
    old.cookie = before;
    expect((await old.call('sites')).status).toBe(401);
  });
});

describe('changing a password', () => {
  beforeEach(async () => { kit = await startKit(); });
  afterEach(() => kit.close());
  const NEXT = 'an even better phrase';

  it('signs out everywhere except here', async () => {
    const other = await kit.signIn('eddie@example.com');
    const { cookie: before } = kit.editor;
    expect((await kit.editor.call('changePassword', {}, { body: { current: PASSWORD, next: NEXT } })).body).toEqual({ ok: true });
    expect(kit.editor.cookie).not.toBe(before);
    expect((await kit.editor.call('sites')).status).toBe(200);
    expect((await other.call('sites')).status).toBe(401);
    await expect(kit.signIn('eddie@example.com', PASSWORD)).rejects.toThrow('don’t match');
    await kit.signIn('eddie@example.com', NEXT);
  });

  it('needs the current one, and a good enough new one', async () => {
    expect(said(await kit.editor.call('changePassword', {}, { body: { current: 'wrong', next: NEXT } }))).toEqual([403, 'wrong-password']);
    expect((await kit.editor.call('changePassword', {}, { body: { current: PASSWORD, next: 'short' } })).body.message).toBe('Use at least 10 characters.');
    for (let i = 0; i < 9; i++) await kit.editor.call('changePassword', {}, { body: { current: `guess ${i}`, next: NEXT } });
    expect((await kit.editor.call('changePassword', {}, { body: { current: PASSWORD, next: NEXT } })).status).toBe(429);
  });

  it('signs someone out everywhere when an admin sets it for them', async () => {
    const id = kit.editor.user?.id ?? '';
    await kit.admin.call('updatePerson', { id }, { body: { password: NEXT } });
    expect((await kit.editor.call('sites')).status).toBe(401);
    expect((await kit.signIn('eddie@example.com', NEXT)).user?.id).toBe(id);
  });

  it('keeps an admin signed in when they set their own', async () => {
    const other = await kit.signIn('ada@example.com');
    await kit.admin.call('updatePerson', { id: kit.admin.user?.id ?? '' }, { body: { password: NEXT } });
    expect((await kit.admin.call('people')).status).toBe(200);
    expect((await other.call('people')).status).toBe(401);
  });
});

describe('looking after people', () => {
  beforeEach(async () => { kit = await startKit(); });
  afterEach(() => kit.close());
  const me = (): string => kit.admin.user?.id ?? '';

  it('lists everyone without their passwords', async () => {
    const r = await kit.admin.call('people');
    expect(r.body.map((p: { name: string; role: string }) => [p.name, p.role])).toEqual([['Ada Admin', 'admin'], ['Eddie Editor', 'editor'], ['Vera Viewer', 'viewer']]);
    expect(Object.keys(r.body[0]).sort()).toEqual(['createdAt', 'email', 'id', 'lastSeenAt', 'name', 'role']);
    expect(r.text).not.toContain('scrypt');
  });

  it('allows one account for each email address', async () => {
    const r = await kit.admin.call('addPerson', {}, { body: { name: 'Another Ada', email: ' ADA@example.com', password: PASSWORD, role: 'viewer' } });
    expect(said(r)).toEqual([409, 'exists']);
    const both = await Promise.all([1, 2].map(() => kit.admin.call('addPerson', {}, { body: { name: 'Twin', email: 'twin@example.com', password: PASSWORD, role: 'viewer' } })));
    expect(both.map((x) => x.status).sort()).toEqual([200, 409]);
  });

  it('never loses its last admin', async () => {
    const LAST = [409, 'last-admin'];
    expect(said(await kit.admin.call('updatePerson', { id: me() }, { body: { role: 'editor' } }))).toEqual(LAST);
    expect(said(await kit.admin.call('removePerson', { id: me() }))).toEqual(LAST);
    expect((await kit.admin.call('updatePerson', { id: me() }, { body: { name: 'Ada A', role: 'admin' } })).body.name).toBe('Ada A');

    const second = kit.editor.user?.id ?? '';
    await kit.admin.call('updatePerson', { id: second }, { body: { role: 'admin' } });
    // Two admins each take the other's role away at the same moment.
    const both = await Promise.all([kit.admin.call('updatePerson', { id: second }, { body: { role: 'viewer', password: 'takes a while to hash' } }), kit.editor.call('updatePerson', { id: me() }, { body: { role: 'viewer', password: 'takes a while to hash' } })]);
    expect(both.filter((r) => r.status === 200)).toHaveLength(1);
    expect(both.filter((r) => r.body.error === 'last-admin')).toHaveLength(1);
  });

  it('lets an admin leave once there is another', async () => {
    await kit.admin.call('updatePerson', { id: kit.editor.user?.id ?? '' }, { body: { role: 'admin' } });
    expect((await kit.admin.call('removePerson', { id: me() })).body).toEqual({ ok: true });
    expect((await kit.admin.call('people')).status).toBe(401);
    expect((await kit.editor.call('people')).body).toHaveLength(2);
  });

  it('explains when someone has already gone', async () => {
    const r = await kit.admin.call('removePerson', { id: 'u_nobody' });
    expect([...said(r), r.body.message]).toEqual([404, 'not-found', 'That person isn’t here any more.']);
    expect(said(await kit.admin.call('updatePerson', { id: me() }, { body: { email: 'new@example.com' } }))).toEqual([400, 'bad-request']);
  });

  it('notes when people were last here, without writing on every request', async () => {
    const seen = async (): Promise<string> => (await kit.admin.call('people')).body[2].lastSeenAt;
    await kit.viewer.call('sites');
    const first = await seen();
    kit.clock.pass(MINUTE);
    await kit.viewer.call('sites');
    expect(await seen()).toBe(first);
    kit.clock.pass(HOUR);
    await kit.viewer.call('sites');
    expect(Date.parse(await seen())).toBe(kit.clock.now);
  });

  it('tells signed-in people where Farend can be opened, and strangers nothing', async () => {
    expect((await kit.viewer.call('state', {}, LAN)).body.addresses).toEqual(['http://localhost:4870']);
    expect((await kit.stranger().call('state', {}, LAN)).body).toEqual({ setupNeeded: false, setupCodeNeeded: false, user: null, version: '0.1.0', addresses: [], settings: { publicUrl: '' } });
  });
});
