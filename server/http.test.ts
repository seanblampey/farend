// What a request may cost, and who may make it. Over real connections on 127.0.0.1, because the pretend ones never fill up or drop out.
import { once } from 'node:events';
import { readdirSync } from 'node:fs';
import { Agent, get } from 'node:http';
import { connect, type AddressInfo, type Socket } from 'node:net';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { routes, special } from '../shared/routes.ts';
import { JPG, form } from './test-pictures.ts';
import { PASSWORD, addSite, change, read, startKit, until, type Answer as Reply, type Client, type Kit } from './testkit.ts';

let kit: Kit;
let port: number;
const sockets: Socket[] = [];
beforeEach(async () => { kit = await startKit(); await listen(); });
afterEach(async () => { for (const s of sockets.splice(0)) s.destroy(); await kit.close(); });
async function listen(): Promise<void> {
  await kit.app.listen({ host: '127.0.0.1', port: 0 });
  port = (kit.app.server.address() as AddressInfo).port;
}

/** The text of a request, as it goes down the wire. `body` may be only the start of what `length` promises. */
function ask(method: string, path: string, { cookie = '', type = 'application/json', body = '', length = Buffer.byteLength(body), extra = '' } = {}): string {
  return `${method} ${path} HTTP/1.1\r\nHost: localhost\r\nx-farend: 1\r\n${cookie && `cookie: ${cookie}\r\n`}${length ? `content-type: ${type}\r\ncontent-length: ${length}\r\n` : ''}${extra}\r\n${body}`;
}
const photoForm = (picture: Buffer): ReturnType<typeof form> => form([{ name: 'meta', value: JSON.stringify({ on: { type: 'site' }, caption: '', width: 1, height: 1 }) }, { name: 'photo', value: picture, file: 'a.jpg' }]);
const askWithPhoto = (path: string, cookie: string): Buffer => {
  const { body, headers } = photoForm(JPG);
  return Buffer.concat([Buffer.from(ask('POST', path, { cookie, type: headers['content-type'], length: body.length })), body]);
};

type Line = { socket: Socket; got: () => string; isOpen: () => boolean };
/** Opens a connection and sends something on it. */
function dial(sent: string | Buffer): Line {
  const socket = connect(port, '127.0.0.1');
  sockets.push(socket);
  let got = '';
  let open = true;
  socket.setEncoding('utf8').on('data', (text: string) => { got += text; }).on('error', () => {}).on('close', () => { open = false; });
  socket.write(sent);
  return { socket, got: () => got, isOpen: () => open };
}
/** Sends only the start of a request, and waits until Farend has noticed. */
async function begin(sent: string | Buffer): Promise<Line> {
  const noticed = once(kit.app.server, 'request');
  const line = dial(sent);
  await noticed;
  return line;
}
const connections = (): Promise<number> => new Promise((resolve, reject) => { kit.app.server.getConnections((e, n) => { if (e) reject(e); else resolve(n); }); });
const remove = (who: Client): Promise<Reply> => kit.admin.call('removePerson', { id: who.user?.id ?? '' });

describe('asking for several things at once on one connection', () => {
  /** Something that isn't answered until the test says so. */
  async function slowThings(): Promise<{ request: string; answer: ((message: string) => void)[] }> {
    const { body: login } = await kit.admin.call('addCredential', {}, { body: { type: 'snmp-community', name: 'Switches', community: 'saltbush' } });
    const answer: ((message: string) => void)[] = [];
    kit.scanner.test = () => new Promise((resolve) => { answer.push((message) => resolve({ ok: true, message })); });
    return { answer, request: ask('POST', `/api/credentials/${login.id}/test`, { cookie: kit.admin.cookie, body: JSON.stringify({ address: '10.20.0.2' }) }) };
  }

  it('is answered in turn, and nothing is started before its turn', async () => {
    const { request, answer } = await slowThings();
    const line = dial(request + request);
    await until(() => answer.length);
    await kit.stranger().call('state');
    expect(answer).toHaveLength(1);
    answer[0]('The first');
    await until(() => answer.length === 2);
    answer[1]('The second');
    await until(() => line.got().includes('The second'));
    expect(line.got().indexOf('The first')).toBeLessThan(line.got().indexOf('The second'));
  });

  it('is forgotten when the connection goes', async () => {
    const { request, answer } = await slowThings();
    const line = dial(request + request);
    await until(() => answer.length);
    line.socket.destroy();
    await until(async () => await connections() === 0);
    answer[0]('Nobody is listening');
    await kit.stranger().call('state');
    expect(answer).toHaveLength(1);
  });

  it.each([
    ['ordinary requests', ask('GET', '/api/state')],
    ['addresses that make no sense', ask('GET', '/%zz')],
    ['requests the web server turns away by itself', ask('GET', '/', { extra: 'expect: a miracle\r\n' })],
  ])('has an end: far too many %s and Farend hangs up', async (_, request) => {
    const line = dial(request.repeat(500));
    line.socket.pause();
    await until(async () => await connections() === 0);
    line.socket.resume();
    await until(() => !line.isOpen());
    expect(line.got().split('HTTP/1.1 ').length).toBeLessThan(20);
    expect((await kit.stranger().call('state')).status).toBe(200);
  });

  it('is waited for, however quiet it gets while Farend works on an answer', async () => {
    const { request, answer } = await slowThings();
    kit.app.server.setTimeout(50);
    const line = dial(request);
    await until(() => answer.length);
    await new Promise((resolve) => { setTimeout(resolve, 250); });
    answer[0]('That took a while');
    await until(() => line.got().includes('That took a while'));
  });

  it('is no trouble one after another, however many there are', async () => {
    let made = 0;
    kit.app.server.on('connection', () => { made++; });
    const agent = new Agent({ keepAlive: true, maxSockets: 1 });
    const fetched = await Promise.all(Array.from({ length: 300 }, () => new Promise((resolve, reject) => {
      get({ host: '127.0.0.1', port, path: '/api/state', agent }, (res) => { res.resume().on('end', () => resolve(res.statusCode)); }).on('error', reject);
    })));
    agent.destroy();
    expect(fetched.filter((status) => status === 200)).toHaveLength(300);
    expect(made).toBe(1);
  });
});

describe('saving a site to a file', () => {
  /** More than fits in the buffers on the way, so it is only sent as far as somebody reads. */
  const BIG = Buffer.concat([JPG.subarray(0, -2), Buffer.alloc(14 * 1024 * 1024, 0x55), JPG.subarray(-2)]);
  let path = '';
  beforeEach(async () => {
    const { id } = await addSite(kit);
    path = special.exportSite(id);
    await kit.editor.send('POST', special.addPhoto(id), photoForm(BIG));
  });
  const save = (who: Client): Promise<Reply> => who.send('GET', path);
  /** Starts saving, and stops reading as soon as something arrives. */
  async function saveSlowly(who: Client): Promise<Line> {
    const line = dial(ask('GET', path, { cookie: who.cookie }));
    line.socket.once('data', () => line.socket.pause());
    await until(() => line.got());
    expect(line.got()).toMatch(/^HTTP\/1\.1 200 /);
    return line;
  }

  it('can be done twice at once by each person', async () => {
    const [first] = [await saveSlowly(kit.viewer), await saveSlowly(kit.viewer)];
    const third = await save(kit.viewer);
    expect([third.status, third.body.error, third.body.message]).toEqual([409, 'busy', 'Farend is saving two files for you already. Wait until one of them is done, then try again.']);
    expect((await save(kit.editor)).status).toBe(200);
    first.socket.destroy();
    await until(async () => (await save(kit.viewer)).status === 200);
    expect((await save(kit.viewer)).status).toBe(200);
  });

  it('stops partway for somebody who has been removed', async () => {
    const whole = (await save(kit.editor)).text.length;
    const line = await saveSlowly(kit.viewer);
    await remove(kit.viewer);
    line.socket.resume();
    await until(() => !line.isOpen());
    expect(line.got().length).toBeLessThan(whole);
    expect(line.got()).not.toMatch(/\r\n0\r\n\r\n$/); // which is how a browser would know that it has all of it
  });
});

describe('sending a photo of which only part arrives', () => {
  const { body, headers: { 'content-type': type } } = photoForm(JPG);

  it.each([
    ['stops halfway', body.subarray(0, -60), type],
    ['is something else', Buffer.from('nonsense'), type],
    ['doesn’t say how its parts are divided', body, 'multipart/form-data'],
  ])('says so when the form %s', async (_, sent, contentType) => {
    const { id } = await addSite(kit);
    const r = await kit.editor.send('POST', special.addPhoto(id), { body: sent, headers: { 'content-type': contentType } });
    expect([r.status, r.body.message]).toEqual([400, 'Only part of that photo arrived. Try again.']);
    expect(kit.logs).toEqual([]);
  });

  it('isn’t called a fault when the connection drops', async () => {
    const line = await begin(askWithPhoto(special.addPhoto((await addSite(kit)).id), kit.editor.cookie).subarray(0, -60));
    line.socket.destroy();
    await until(async () => await connections() === 0);
    await kit.stranger().call('state');
    expect(kit.logs).toEqual([]);
  });
});

describe('bringing a site in from a file', () => {
  const { path } = routes.importSite;
  let file = '';
  beforeEach(async () => { file = (await kit.viewer.send('GET', special.exportSite((await addSite(kit)).id))).text; });
  const bring = async (body = file): Promise<number> => (await kit.editor.send('POST', path, { body: JSON.parse(body) })).status;
  const start = (who: Client, body: string, length: number): Promise<Line> => begin(ask('POST', path, { cookie: who.cookie, body, length }));

  it('is done one at a time, and the next in line hears so before sending theirs', async () => {
    const length = Buffer.byteLength(file);
    const first = await start(kit.editor, file.slice(0, -1), length);
    const second = await start(kit.admin, '', 150_000_000);
    await until(() => second.got().includes('}'));
    expect(second.got()).toMatch(/^HTTP\/1\.1 409 .*"message":"Another site is being brought in right now\. Wait a minute, then try again\."/s);
    first.socket.write(file.slice(-1));
    await until(() => first.got().includes('}'));
    expect(first.got()).toMatch(/^HTTP\/1\.1 200 /);
  });

  it('lets the next one in once the last is done, was no good, or has been given up', async () => {
    expect([await bring(), await bring('{}'), await bring()]).toEqual([200, 400, 200]);
    const line = await start(kit.editor, '{', 1000);
    expect(await bring()).toBe(409);
    line.socket.destroy();
    await until(async () => await bring() === 200);
    dial(ask('POST', path, { cookie: kit.editor.cookie, body: '{}' }).repeat(50)); // far too many at once, so Farend hangs up
    await until(async () => await connections() === 0);
    expect(await bring()).toBe(200);
  });

  it('doesn’t stay taken by somebody whose connection dropped out', async () => {
    expect(kit.app.server.timeout).toBe(2 * 60_000);
    kit.app.server.setTimeout(100);
    const line = await start(kit.editor, '{', 1000); // and then nothing, which is all that Farend notices
    expect(await bring()).toBe(409);
    await until(async () => await bring() === 200);
    expect(line.isOpen()).toBe(false);
  });
});

describe('sending a great deal at once', () => {
  const MB = 1024 * 1024;
  const TOO_MUCH = /^HTTP\/1\.1 409 .*"message":"You are sending Farend too much at once\. Wait until some of it has arrived, then try again\."/s;
  let id = '';
  beforeEach(async () => { ({ id } = await addSite(kit)); });
  const rename = async (who: Client): Promise<number> => (await change(who, id, [{ op: 'site.update', patch: { name: 'Shop' } }])).status;

  it.each([
    ['photos', 4, () => ask('POST', special.addPhoto(id), { cookie: kit.editor.cookie, type: 'multipart/form-data; boundary=x', body: '--x', length: 15 * MB })],
    ['changes', 3, () => ask('POST', `/api/sites/${id}/changes`, { cookie: kit.editor.cookie, body: '{', length: 20 * MB })],
    ['changes that don’t say how big they are', 3, () => ask('POST', `/api/sites/${id}/changes`, { cookie: kit.editor.cookie, extra: 'content-type: application/json\r\ntransfer-encoding: chunked\r\n' })],
  ])('has an end for each person: a few big %s, but not any number', async (_, few, request) => {
    const lines: Line[] = [];
    for (let i = 0; i < few; i++) lines.push(await begin(request()));
    const next = await begin(request());
    await until(() => next.got().includes('}'));
    expect(next.got()).toMatch(TOO_MUCH);
    expect(lines.map((line) => line.got()).join('')).toBe('');

    expect([await rename(kit.admin), await rename(kit.editor)]).toEqual([200, 409]);
    lines[0].socket.destroy();
    await until(async () => await rename(kit.editor) === 200);
  });

  it('has an end for a helper too, however it writes its token', async () => {
    const { token } = (await kit.admin.call('addProbe', { id }, { body: { name: 'Pi in the cellar' } })).body;
    const report = (word: string): Promise<Line> => begin(ask('POST', routes.probeReport.path, { body: '{', length: 40 * MB, extra: `authorization: ${word} ${token}\r\n` }));
    const first = await report('Bearer');
    const second = await report('bearer ');
    await until(() => second.got().includes('}'));
    expect(second.got()).toMatch(TOO_MUCH);
    expect(first.got()).toBe('');
  });
});

describe('who may do something', () => {
  /** Sends a request but for its last few bytes, lets something else happen, and then sends those. */
  async function held(request: string | Buffer, meanwhile: () => Promise<Reply>): Promise<{ status: number; message: string }> {
    const all = Buffer.from(request);
    const line = await begin(all.subarray(0, -5));
    expect((await meanwhile()).status).toBe(200);
    line.socket.write(all.subarray(-5));
    await until(() => line.got().includes('}'));
    return { status: Number(line.got().slice(9, 12)), message: JSON.parse(line.got().slice(line.got().indexOf('\r\n\r\n'))).message };
  }

  it('counts at the moment it is done, not when the request began', async () => {
    const { id } = await addSite(kit);
    await kit.admin.call('updatePerson', { id: kit.viewer.user?.id ?? '' }, { body: { role: 'admin' } });
    const person = ask('POST', '/api/people', { cookie: kit.viewer.cookie, body: JSON.stringify({ name: 'Nobody', email: 'nobody@example.com', password: PASSWORD, role: 'admin' }) });
    expect(await held(person, () => remove(kit.viewer))).toEqual({ status: 401, message: 'Sign in to do that.' });
    expect((await kit.admin.call('people')).body.map((p: { name: string }) => p.name)).toEqual(['Ada Admin', 'Eddie Editor']);

    const renamed = ask('POST', `/api/sites/${id}/changes`, { cookie: kit.editor.cookie, body: JSON.stringify({ ops: [{ op: 'site.update', patch: { name: 'Mine now' } }], from: '' }) });
    expect(await held(renamed, () => kit.admin.call('updatePerson', { id: kit.editor.user?.id ?? '' }, { body: { role: 'viewer' } }))).toEqual({ status: 403, message: 'Your account can look but not change things. An admin can make you an editor.' });
    expect((await read(kit.admin, id)).site).toMatchObject({ name: 'Saltbush Brewing', version: 1 });
  });

  it('counts for a photo that is still arriving too', async () => {
    const { id } = await addSite(kit);
    expect((await held(askWithPhoto(special.addPhoto(id), kit.editor.cookie), () => remove(kit.editor))).status).toBe(401);
    expect((await read(kit.admin, id)).site.photos).toEqual([]);
    expect(readdirSync(join(kit.dir, 'photos', id))).toEqual([]);
  });
});
