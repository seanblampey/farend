import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { StatementSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDb } from './db.ts';
import { matcher } from './ip.ts';
import { resetPassword } from './reset-password.ts';
import { sha256 } from './sessions.ts';
import { DAY, HOUR, PASSWORD, startKit, type Answer, type Kit } from './testkit.ts';

let kit: Kit;
const MINUTE = 60_000;
const FIRST = { name: 'Ada Admin', email: 'ada@example.com', password: PASSWORD, code: '' };
const LAN = { from: '10.20.0.9', headers: { host: '10.20.0.2:4870' } };
const said = (r: Answer): [number, string] => [r.status, r.body.error];
const cookieOf = (r: Answer): string => String([r.headers['set-cookie'] ?? ''].flat()[0]);
/** What a browser keeps after someone has signed in on it, so that Farend knows it again. */
const markOf = (r: Answer): string => String([r.headers['set-cookie'] ?? ''].flat()[1] ?? '').split(';')[0];
const attempt = (email: string, password: string, from?: string, cookie?: string): Promise<Answer> => kit.stranger().call('signIn', {}, { body: { email, password }, from, headers: { cookie } });
const HOME = '198.51.100.9';
/** Uses up every try there is at one account: ten from the owner's own place, and the rest from elsewhere. */
async function besiege(email: string): Promise<void> {
  for (let i = 0; i < 50; i++) expect((await attempt(email, 'a wrong password', i < 10 ? HOME : `203.0.113.${i}`)).status).toBe(401);
}
/** Sent with a body like everything else, or it would overtake what it should interrupt. */
const remove = (id: string): Promise<Answer> => kit.admin.call('removePerson', { id }, { body: {} });
/** Every password takes long enough to work on for something else to happen in the meantime. */
const SLOW = { passwordCost: { N: 2 ** 14, r: 8, p: 1 } };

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

  it('makes people who guess at the code wait, but never whoever has it', async () => {
    const guess = (n: number): Promise<Answer> => kit.stranger().call('setup', {}, { body: { ...FIRST, code: `GUESS-${n}` }, ...LAN });
    for (let i = 0; i < 10; i++) expect((await guess(i)).status).toBe(403);
    const r = await guess(10);
    expect([...said(r), r.body.message, r.headers['retry-after']]).toEqual([429, 'slow-down', 'Too many wrong tries from here. Wait 15 minutes, then try again.', '900']);
    kit.clock.pass(15 * MINUTE);
    for (let i = 0; i < 10; i++) expect((await guess(i)).status).toBe(403);
    expect((await kit.stranger().call('setup', {}, { body: { ...FIRST, code: code() }, ...LAN })).status).toBe(200);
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

  it('gives the browser a cookie that scripts and other websites can’t use', async () => {
    const r = await attempt(' ADA@Example.com ', PASSWORD);
    expect(r.body).toMatchObject({ email: 'ada@example.com', role: 'admin' });
    const [pair, ...flags] = cookieOf(r).split('; ');
    expect(pair).toMatch(/^farend_session=[\w-]{43}$/); // 256 bits
    expect(flags.sort()).toEqual(['HttpOnly', 'Max-Age=2592000', 'Path=/', 'SameSite=Strict']);
  });

  it('keeps its cookies to HTTPS when that is how someone got here', async () => {
    const proxied = await startKit({ trustProxy: matcher(['10.0.0.5']) });
    const over = async (proto: string): Promise<boolean[]> => {
      const r = await proxied.stranger().call('signIn', {}, { body: { email: 'ada@example.com', password: PASSWORD }, from: '10.0.0.5', headers: { 'x-forwarded-proto': proto } });
      return (r.headers['set-cookie'] as string[]).map((c) => c.includes('Secure'));
    };
    expect(await over('https')).toEqual([true, true]);
    expect(await over('http')).toEqual([false, false]);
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

  it('makes a place wait after ten wrong passwords for one account, and nobody else', async () => {
    for (let i = 0; i < 10; i++) expect((await attempt('ada@example.com', `guess number ${i}`, HOME)).status).toBe(401);
    const r = await attempt('ada@example.com', PASSWORD, HOME);
    expect([...said(r), r.body.message, r.headers['retry-after']]).toEqual([429, 'slow-down', 'Too many wrong tries from here. Wait 15 minutes, then try again.', '900']);
    expect((await attempt('eddie@example.com', PASSWORD, HOME)).status).toBe(200);
    expect((await attempt('ada@example.com', PASSWORD, '198.51.100.10')).status).toBe(200);
    kit.clock.pass(14 * MINUTE + 1000);
    expect((await attempt('ada@example.com', PASSWORD, HOME)).body.message).toBe('Too many wrong tries from here. Wait 59 seconds, then try again.');
    kit.clock.pass(MINUTE);
    expect((await attempt('ada@example.com', PASSWORD, HOME)).status).toBe(200);
  });

  it('makes a place wait after thirty wrong tries at different accounts', async () => {
    for (let i = 0; i < 30; i++) expect((await attempt(`person${i}@example.com`, PASSWORD, `2001:db8:1:${i}::9`)).status).toBe(401);
    expect((await attempt('ada@example.com', PASSWORD, '2001:db8:1:ffff::1')).status).toBe(429); // one customer can have all of these
    expect((await attempt('ada@example.com', PASSWORD, '2001:db8:2::1')).status).toBe(200);
  });

  it('knows a place again whatever port a proxy puts after the address', async () => {
    const proxied = await startKit({ trustProxy: matcher(['10.0.0.5']) });
    const via = (address: string): Promise<Answer> => proxied.stranger().call('signIn', {}, { body: { email: 'ada@example.com', password: 'a wrong password' }, from: '10.0.0.5', headers: { 'x-forwarded-for': address } });
    for (const address of [HOME, '[2001:db8::9]']) {
      for (let i = 0; i < 10; i++) expect((await via(`${address}:${50_000 + i}`)).status).toBe(401);
      expect((await via(`${address}:50010`)).status).toBe(429);
    }
    await proxied.close();
  });

  it('stops everyone together after fifty wrong passwords for one account, whether or not there is one', async () => {
    for (const email of ['ada@example.com', 'nobody@example.com']) {
      await besiege(email);
      const r = await attempt(email, PASSWORD, '192.0.2.7');
      expect([...said(r), r.body.message]).toEqual([429, 'slow-down', 'Too many wrong passwords for that account, from several places. A browser that has used the right one before can still get in. Wait 15 minutes, then try again.']);
    }
    kit.clock.pass(15 * MINUTE);
    expect((await attempt('ada@example.com', PASSWORD, '192.0.2.7')).status).toBe(200);
  });

  it('still lets people in on a browser they have used before', async () => {
    const mark = markOf(await attempt(' ADA@Example.com ', PASSWORD));
    await besiege('ada@example.com');
    expect((await attempt('ada@example.com', PASSWORD, HOME)).status).toBe(429);
    for (let i = 0; i < 10; i++) expect((await attempt('ada@example.com', `guess number ${i}`, HOME, mark)).status).toBe(401);
    expect((await attempt('ada@example.com', PASSWORD, HOME, mark)).body.message).toBe('Too many wrong tries from here. Wait 15 minutes, then try again.'); // ten tries, like anyone else
    kit.clock.pass(15 * MINUTE);
    await besiege('ada@example.com');
    expect((await attempt('ada@example.com', PASSWORD, HOME, mark)).status).toBe(200);
  });

  it('knows such a browser by a mark that is no use for anything else', async () => {
    const r = await attempt('ada@example.com', PASSWORD);
    const [, second] = r.headers['set-cookie'] as string[];
    expect(second.split('; ').slice(1).sort()).toEqual(['HttpOnly', 'Max-Age=31536000', 'Path=/api/sign-in', 'SameSite=Strict']);
    const [name, mark] = markOf(r).split('=');
    expect((await kit.stranger().call('sites', {}, { headers: { cookie: `${name}=${mark}` } })).status).toBe(401);

    const eddies = markOf(await attempt('eddie@example.com', PASSWORD)).split('=')[1];
    await besiege('ada@example.com');
    const [id, salt, proof] = mark.split('.');
    for (const other of [eddies, '', '..', `${id}..`, `${id}.${salt}`, `${id}.${salt}.${'0'.repeat(64)}`, `${id}.other.${proof}`]) expect([other, (await attempt('ada@example.com', PASSWORD, HOME, `${name}=${other}`)).status]).toEqual([other, 429]);
    expect((await attempt('ada@example.com', PASSWORD, HOME, `${name}=${mark}`)).status).toBe(200);
    await kit.admin.call('updatePerson', { id: kit.admin.user?.id ?? '' }, { body: { password: 'a brand new phrase' } });
    expect((await attempt('ada@example.com', 'a brand new phrase', HOME, `${name}=${mark}`)).status).toBe(429); // a new password ends it
  });

  it('stores a password more safely when Farend has got stricter, and still knows the browser', async () => {
    await kit.app.close();
    kit = await startKit({ ...SLOW, dataDir: kit.dir, people: false });
    const mark = markOf(await attempt('ada@example.com', PASSWORD));
    for (let i = 0; i < 10; i++) await attempt('ada@example.com', 'a wrong password', HOME);
    expect((await attempt('ada@example.com', PASSWORD, HOME)).status).toBe(429);
    expect((await attempt('ada@example.com', PASSWORD, HOME, mark)).status).toBe(200);
    await kit.app.close();
    const db = openDb(kit.dir);
    expect(db.all<{ password: string }>('SELECT password FROM users ORDER BY name').map((u) => u.password.split('$')[1])).toEqual(['16384', '2', '2']);
    db.close();
  });

  it('counts guesses made at the same moment', async () => {
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => attempt('ada@example.com', `guess number ${i}`)));
    expect(all.filter((r) => r.status === 401)).toHaveLength(10);
    expect(all.filter((r) => r.status === 429)).toHaveLength(10);
  });

  it('has time for people it knows when strangers crowd in, and counts no try it had no time for', async () => {
    const mark = markOf(await attempt('ada@example.com', PASSWORD));
    await kit.app.close();
    await resetPassword(kit.dir, 'vera@example.com'); // takes much longer to check than the others here, which pile up behind it
    await kit.restart();
    const crowd = Promise.all(Array.from({ length: 20 }, (_, i) => attempt(i ? 'nobody@example.com' : 'vera@example.com', PASSWORD, `203.0.113.${i}`)));
    const turnedAway = Promise.all(Array.from({ length: 12 }, () => attempt('ada@example.com', PASSWORD, HOME)));
    expect((await attempt('ada@example.com', PASSWORD, HOME, mark)).status).toBe(200);
    expect((await kit.editor.call('changePassword', {}, { body: { current: PASSWORD, next: 'an even better phrase' } })).status).toBe(200);
    expect((await turnedAway).map(said)).toEqual(Array(12).fill([503, 'busy']));
    await crowd;
    expect((await attempt('ada@example.com', PASSWORD, HOME)).status).toBe(200);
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
    const guesses = await Promise.all(Array.from({ length: 40 }, (_, i) => kit.editor.call('changePassword', {}, { body: { current: `guess ${i}`, next: NEXT } })));
    expect(guesses.filter((r) => r.status === 403)).toHaveLength(9);
    expect(guesses.filter((r) => r.status === 429)).toHaveLength(31);
    expect(said(await kit.editor.call('changePassword', {}, { body: { current: PASSWORD, next: NEXT } }))).toEqual([429, 'slow-down']);
    const elsewhere = await kit.signIn('eddie@example.com');
    expect((await elsewhere.call('changePassword', {}, { body: { current: PASSWORD, next: NEXT } })).status).toBe(200);
  });

  it('works for anyone signed in, however many strangers are guessing', async () => {
    await besiege('eddie@example.com');
    expect((await kit.editor.call('changePassword', {}, { body: { current: PASSWORD, next: NEXT } })).body).toEqual({ ok: true });
  });

  it('gives way to an admin who sets it at the same moment', async () => {
    await kit.close();
    kit = await startKit(SLOW);
    const id = kit.editor.user?.id ?? '';
    const [own, set] = await Promise.all([
      kit.editor.call('changePassword', {}, { body: { current: PASSWORD, next: NEXT } }),
      kit.admin.call('updatePerson', { id }, { body: { password: 'chosen by the admin' } }),
    ]);
    expect(set.status).toBe(200);
    expect([...said(own), own.body.message]).toEqual([409, 'changed', 'Your account was changed somewhere else a moment ago, so your new password wasn’t saved. Sign in again.']);
    expect((await kit.editor.call('sites')).status).toBe(401);
    await expect(kit.signIn('eddie@example.com', NEXT)).rejects.toThrow('don’t match');
    await kit.signIn('eddie@example.com', 'chosen by the admin');
  });

  it.each([
    ['given a new password', (id: string) => kit.admin.call('updatePerson', { id }, { body: { password: NEXT } })],
    ['removed', remove],
  ])('keeps out someone who is %s while the old one is being checked', async (_, meanwhile) => {
    await kit.app.close();
    const [, old] = /Password: +(.+)/.exec(await resetPassword(kit.dir, 'eddie@example.com')) ?? []; // takes much longer to check than the others here
    await kit.restart();
    const [late, done] = await Promise.all([attempt('eddie@example.com', old), meanwhile(kit.editor.user?.id ?? '')]);
    expect([said(late), done.status]).toEqual([[401, 'wrong-password'], 200]);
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
    expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
    expect((await (both[0].status === 200 ? kit.admin : kit.editor).call('people')).body.filter((p: { role: string }) => p.role === 'admin')).toHaveLength(1);
  });

  it('lets only one of two admins remove the other', async () => {
    const [ada, eddie, vera] = [kit.admin, kit.editor, kit.viewer].map((c) => ({ id: c.user?.id ?? '' }));
    for (const who of [eddie, vera]) await kit.admin.call('updatePerson', who, { body: { role: 'admin' } });
    const both = await Promise.all([kit.admin.call('removePerson', eddie), kit.editor.call('removePerson', ada)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
    expect((await kit.viewer.call('people')).body).toHaveLength(2);
  });

  it.each([
    ['removed', 401, remove],
    ['made an editor', 403, (id: string) => kit.admin.call('updatePerson', { id }, { body: { role: 'editor' } })],
  ])('stops an admin who is %s before they are done', async (_, status, meanwhile) => {
    await kit.close();
    kit = await startKit(SLOW);
    const [eddie, vera] = [kit.editor, kit.viewer].map((c) => c.user?.id ?? '');
    await kit.admin.call('updatePerson', { id: eddie }, { body: { role: 'admin' } });
    const [added, raised, done] = await Promise.all([
      kit.editor.call('addPerson', {}, { body: { name: 'Mallory', email: 'mallory@example.com', password: PASSWORD, role: 'admin' } }),
      kit.editor.call('updatePerson', { id: vera }, { body: { role: 'admin', password: 'known to Eddie now' } }),
      meanwhile(eddie),
    ]);
    expect([added, raised, done].map((r) => r.status)).toEqual([status, status, 200]);
    expect((await kit.admin.call('people')).body.filter((p: { role: string }) => p.role === 'admin')).toHaveLength(1);
    expect((await attempt('vera@example.com', PASSWORD)).status).toBe(200);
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

describe('running out of disk half way', () => {
  beforeEach(async () => { kit = await startKit(); });
  afterEach(async () => { vi.restoreAllMocks(); await kit.close(); });
  const eddie = (): { id: string } => ({ id: kit.editor.user?.id ?? '' });

  it.each([
    ['changing a password', 'INSERT INTO sessions', () => kit.editor.call('changePassword', {}, { body: { current: PASSWORD, next: 'an even better phrase' } })],
    ['an admin setting one', 'DELETE FROM sessions', () => kit.admin.call('updatePerson', eddie(), { body: { password: 'an even better phrase' } })],
    ['removing someone', 'DELETE FROM users', () => kit.admin.call('removePerson', eddie())],
  ])('%s leaves everything as it was', async (_, lastStep, start) => {
    const { run } = StatementSync.prototype;
    vi.spyOn(StatementSync.prototype, 'run').mockImplementation(function (this: StatementSync, ...values) {
      if (this.sourceSQL.startsWith(lastStep)) throw Object.assign(new Error('database or disk is full'), { errcode: 13 });
      return run.apply(this, values);
    });
    expect(said(await start())).toEqual([507, 'disk-full']);
    vi.restoreAllMocks();
    expect((await kit.editor.call('sites')).status).toBe(200);
    await kit.signIn('eddie@example.com', PASSWORD);
  });
});
