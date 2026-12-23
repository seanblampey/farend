// Stopping Farend while browsers are still connected to it, over real connections on 127.0.0.1.
import { connect, type AddressInfo, type Socket } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { AppOptions } from './app.ts';
import { ASK, addSite, startKit, until, type Kit } from './testkit.ts';

let kit: Kit;
let sockets: Socket[] = [];
/** How many requests have reached Farend, whether or not all of each has. */
let heard = 0;
afterEach(async () => {
  for (const s of sockets) s.destroy();
  sockets = [];
  await kit.close();
});

async function start(options: Partial<AppOptions> = {}): Promise<string> {
  kit = await startKit(options);
  await kit.app.listen({ host: '127.0.0.1', port: 0 });
  heard = 0;
  kit.app.server.on('request', () => { heard += 1; });
  return `http://127.0.0.1:${(kit.app.server.address() as AddressInfo).port}`;
}

/** Opens a connection, sends the start of something on it, and waits for that to have arrived. */
async function open(url: string, sent: string): Promise<{ got: () => string }> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const before = await connections();
  const socket = connect(Number(new URL(url).port), '127.0.0.1', () => { if (sent) socket.write(sent, () => resolve()); else resolve(); });
  sockets.push(socket);
  let got = '';
  socket.setEncoding('utf8').on('data', (text: string) => { got += text; }).on('error', reject);
  await promise;
  await until(async () => await connections() > before);
  return { got: () => got };
}
const connections = (): Promise<number> => new Promise((resolve, reject) => { kit.app.server.getConnections((e, n) => { if (e) reject(e); else resolve(n); }); });

/** Asks the way a page does, over a connection the browser would like to keep. */
const ask = (url: string, cookie = '', body?: object): Promise<Response> => fetch(url, {
  method: body ? 'POST' : 'GET', headers: { 'x-farend': '1', cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body),
});

const LONG = 60_000; // far longer than a test may take, so nothing below can be waiting for it

describe('stopping', () => {
  it('hangs up at once on connections nobody is using', async () => {
    const url = await start({ graceMs: LONG });
    await open(url, ''); // browsers open a spare one in case they need it
    await open(url, 'GET /api/state HTTP/1.1\r\nHost: loc'); // a phone that went out of range halfway through asking
    const answered = await open(url, 'GET /api/state HTTP/1.1\r\nHost: localhost\r\n\r\n');
    await until(() => answered.got().includes('"setupNeeded"'));
    await kit.app.close();
  });

  it('finishes what it is in the middle of answering, then hangs up on that too', async () => {
    const url = await start({ graceMs: LONG });
    const { body: login } = await kit.admin.call('addCredential', {}, { body: { type: 'snmp-community', name: 'Switches', community: 'saltbush' } });
    const { promise, resolve } = Promise.withResolvers<{ ok: boolean; message: string }>();
    kit.scanner.test = () => promise;
    const asked = ask(`${url}/api/credentials/${login.id}/test`, kit.admin.cookie, { address: '10.20.0.2' });
    await until(() => kit.scanner.tried.length);
    const closed = kit.app.close();
    await until(() => !kit.app.server.listening);
    resolve({ ok: true, message: 'Connected to Core switch.' });
    expect(await (await asked).json()).toEqual({ ok: true, message: 'Connected to Core switch.' });
    await closed;
  });

  it('gives up on a request that never finishes arriving', async () => {
    const url = await start({ graceMs: 80 });
    await open(url, 'POST /api/sign-in HTTP/1.1\r\nHost: localhost\r\nx-farend: 1\r\ncontent-type: application/json\r\ncontent-length: 50\r\n\r\n{"email"');
    await until(() => heard);
    await kit.app.close();
  });

  it('says so in plain words to anyone who asks for something meanwhile, and starts nothing new', async () => {
    const url = await start({ graceMs: LONG });
    const site = await addSite(kit);
    kit.scanner.deaf = true; // so Farend has something to wait for
    await kit.editor.call('startScan', { id: site.id }, { body: ASK });
    const closed = kit.app.close();
    await until(() => kit.scanner.runs[0].options.signal?.aborted);
    for (const path of ['/api/state', `/api/sites/${site.id}/events`]) {
      const r = await ask(`${url}${path}`, kit.editor.cookie);
      // The website takes 'offline' to mean the same as no answer at all, and offers to try again.
      expect([r.status, await r.json()]).toEqual([503, { error: 'offline', message: 'Farend is being stopped. Try again once it is running.' }]);
      expect(r.headers.get('content-security-policy')).toContain("default-src 'self'");
    }
    kit.scanner.runs[0].finish();
    await closed;
  });
});
