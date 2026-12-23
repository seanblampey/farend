import { type RequestListener, createServer } from 'node:http';
import { createServer as createSecure } from 'node:https';
import { type AddressInfo, type Server, type Socket, createServer as createPlain } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { type Asking, type Page, getPage } from './http.ts';
import { selfSigned } from './testing/certificate.ts';

const IP = '127.0.2.1';
const open: { server: Server; sockets: Set<Socket> }[] = [];
async function listen(server: Server): Promise<number> {
  const sockets = new Set<Socket>();
  server.on('connection', (s: Socket) => { sockets.add(s); s.on('close', () => sockets.delete(s)); s.on('error', () => {}); });
  await new Promise<void>((ok) => { server.listen(0, IP, ok); });
  open.push({ server, sockets });
  return (server.address() as AddressInfo).port;
}
const web = (handler: RequestListener): Promise<number> => listen(createServer(handler));
const get = (real: number, o: Partial<Asking> = {}, secure = false, port = 80): Promise<Page | null> =>
  getPage({ port: () => real }, { ip: IP, port, secure }, { timeout: 1500, ...o });

afterEach(async () => {
  // Every connection must be gone soon after an answer, or we would be holding devices' few connections open.
  for (const { server, sockets } of open.splice(0)) {
    await expect.poll(() => sockets.size).toBe(0);
    await new Promise((ok) => { server.close(ok); });
  }
});

describe('fetching a page', () => {
  it('gives the status, headers and body, and asks politely', async () => {
    const asked: string[] = [];
    const port = await web((q, r) => { asked.push(`${q.method} ${q.url} ${q.headers.host} ${q.headers['user-agent']} ${q.headers.authorization ?? 'no login'}`); r.writeHead(200, { Server: 'lighttpd' }).end('<title>Café</title>'); });
    expect(await get(port)).toMatchObject({ status: 200, headers: { server: 'lighttpd' }, body: '<title>Café</title>', certificate: [] });
    await get(port, { path: '/a?b=c' }, false, 8080);
    expect(asked).toEqual([`GET / ${IP} Farend no login`, `GET /a?b=c ${IP}:8080 Farend no login`]);
  });
  it('reports a redirect without following it', async () => {
    let calls = 0;
    const port = await web((_q, r) => { calls++; r.writeHead(302, { Location: 'http://192.0.2.1/elsewhere' }).end(); });
    expect(await get(port)).toMatchObject({ status: 302, headers: { location: 'http://192.0.2.1/elsewhere' } });
    expect(calls).toBe(1);
  });
  it('accepts a home-made certificate and reads the names on it', async () => {
    const port = await listen(createSecure(selfSigned('sbc-nas', ['sbc-nas.brewery.example', 'nas.example']), (_q, r) => r.end('ok')));
    expect(await get(port, {}, true, 443)).toMatchObject({ body: 'ok', certificate: ['sbc-nas', 'sbc-nas.brewery.example', 'nas.example'] });
  });
  it('sends a body when asked to', async () => {
    const port = await web((q, r) => { let got = ''; q.on('data', (d: Buffer) => { got += d; }); q.on('end', () => r.end(`${q.headers['content-type']}|${got}`)); });
    expect((await get(port, { method: 'POST', body: '<x/>', type: 'application/soap+xml' }))?.body).toBe('application/soap+xml|<x/>');
  });
});

describe('devices that behave badly', () => {
  it('stops reading at the limit', async () => {
    const port = await web((_q, r) => { r.on('error', () => {}); const more = (): void => { if (r.destroyed) return; if (r.write('x'.repeat(16_384))) setImmediate(more); else r.once('drain', more); }; more(); });
    expect((await get(port, { limit: 1000 }))?.body).toBe('x'.repeat(1000));
  });
  it('gives up on a page that drips, keeping what arrived', async () => {
    const port = await web((_q, r) => { r.write('<title>Slow'); const t = setInterval(() => r.write('.'), 50); r.on('close', () => clearInterval(t)); });
    const start = Date.now();
    expect((await get(port, { timeout: 300 }))?.body).toMatch(/^<title>Slow\.+$/);
    expect(Date.now() - start).toBeLessThan(900);
  });
  it('unpacks gzip nobody asked for, even half of it, and is not fooled by a bomb', async () => {
    const page = gzipSync(`<title>Tiny</title>${'padding '.repeat(500)}`);
    const port = await web((q, r) => {
      if (q.url === '/bomb') r.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync(Buffer.alloc(30_000_000)));
      else r.end(q.url === '/half' ? page.subarray(0, page.length - 12) : page);
    });
    expect((await get(port))?.body).toMatch(/^<title>Tiny/);
    expect((await get(port, { path: '/half' }))?.body).toMatch(/^<title>Tiny/);
    expect((await get(port, { path: '/bomb' }))?.body).toBe('');
  });
  it('survives rubbish, silence and closed doors', async () => {
    const rubbish = await listen(createPlain((s) => { s.resume(); s.end('\x00\x01\x02 not a web page \xff\r\n\r\n'); }));
    const silent = await listen(createPlain((s) => { s.resume(); }));
    expect(await get(rubbish)).toBeNull();
    expect(await get(silent, { timeout: 150 })).toBeNull();
    expect(await get(rubbish, {}, true, 443)).toBeNull();
    expect(await get(1)).toBeNull();
  });
  it('never talks to a printer’s raw port or to machinery, and refuses odd paths', async () => {
    let calls = 0;
    const port = await web((_q, r) => { calls++; r.end(); });
    for (const p of [9100, 9101, 502, 4840, 0, 70_000]) expect(await get(port, {}, false, p)).toBeNull();
    for (const path of ['', 'x', '/a b', '/a\r\nX: y']) expect(await get(port, { path })).toBeNull();
    expect(calls).toBe(0);
  });
  it('stops at once when asked', async () => {
    const silent = await listen(createPlain((s) => { s.resume(); }));
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 50);
    const start = Date.now();
    expect(await get(silent, { signal: stop.signal, timeout: 5000 })).toBeNull();
    expect(Date.now() - start).toBeLessThan(500);
    expect(await get(silent, { signal: stop.signal })).toBeNull();
  });
});
