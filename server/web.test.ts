import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startKit, until, type Answer, type Kit } from './testkit.ts';

const PAGE = '<!doctype html><title>Farend</title><script src="/theme.js"></script><script>document.title = "hi"</script><script type="module" src="/assets/index-DkX3_a-9.js"></script>';
const CODE = 'console.log("the website")';
let kit: Kit;
let folder: string;
beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'farend-web-'));
  const put = (path: string, text: string | Buffer): void => { mkdirSync(join(folder, path, '..'), { recursive: true }); writeFileSync(join(folder, path), text); };
  put('web/index.html', PAGE);
  put('web/assets/index-DkX3_a-9.js', CODE);
  put('web/assets/index-DkX3_a-9.js.br', brotliCompressSync(CODE));
  put('web/assets/index-DkX3_a-9.js.gz', gzipSync(CODE));
  put('web/assets/mona-sans-latin-wght-normal-Ba12Cd34.woff2', 'font');
  put('web/theme.js', '/* theme */');
  put('web/big.js', 'x'.repeat(8 * 1024 * 1024));
  put('web/.env', 'SECRET=1');
  put('secret.txt', 'nobody should see this');
  put('probe.mjs', '#!/usr/bin/env node\n');
  kit = await startKit({ webRoot: join(folder, 'web'), probeFile: join(folder, 'probe.mjs') });
});
afterAll(async () => { await kit.close(); rmSync(folder, { recursive: true, force: true }); });
const get = (url: string, headers = {}, method = 'GET'): Promise<Answer> => kit.stranger().send(method, url, { headers });

describe('the website', () => {
  it('opens at every one of its own addresses, and is always checked for a newer one', async () => {
    const own = ['/', '/sites', '/sites/s_abc/map', '/s/AAAAAAAAAAAAAAAAAAAAAA', '/demo/anything', '/settings?tab=people', '/apis'];
    // What is picked out follows the question mark, dots and all. Only a dot before it means a file.
    const pointing = ['/sites/s_abc/map?at=port.d_core.lan-1', '/s/AAAAAAAAAAAAAAAAAAAAAA?at=rack.k_main'];
    for (const url of [...own, ...pointing]) {
      const r = await get(url);
      expect([url, r.status, r.text, r.headers['content-type'], r.headers['cache-control']]).toEqual([url, 200, PAGE, 'text/html; charset=utf-8', 'no-cache']);
    }
    const { etag } = (await get('/')).headers;
    expect((await get('/', { 'if-none-match': String(etag) })).status).toBe(304);
    expect((await get('/', {}, 'HEAD')).status).toBe(200);
  });

  it('lets browsers keep files whose names change when they do', async () => {
    const r = await get('/assets/index-DkX3_a-9.js');
    expect([r.status, r.text, r.headers['cache-control']]).toEqual([200, CODE, 'public, max-age=31536000, immutable']);
    expect(r.headers['content-type']).toMatch(/javascript/);
    expect((await get('/assets/mona-sans-latin-wght-normal-Ba12Cd34.woff2')).headers['cache-control']).toContain('immutable');
    expect((await get('/theme.js')).headers['cache-control']).toBe('no-cache');
  });

  it('sends the smaller copies to browsers that can read them', async () => {
    const small = async (accept: string) => kit.app.inject({ url: '/assets/index-DkX3_a-9.js', headers: { 'accept-encoding': accept } });
    const [br, gz] = [await small('gzip, br'), await small('gzip')];
    expect([br.headers['content-encoding'], brotliDecompressSync(br.rawPayload).toString()]).toEqual(['br', CODE]);
    expect([gz.headers['content-encoding'], gunzipSync(gz.rawPayload).toString()]).toEqual(['gzip', CODE]);
    for (const r of [br, gz]) {
      expect(r.headers.vary).toMatch(/accept-encoding/i);
      expect(r.headers['content-type']).toMatch(/javascript/);
      expect(r.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    }
  });

  it('says plainly when a file or an address isn’t there', async () => {
    for (const url of ['/assets/index-Old00000.js', '/missing.png', '/api', '/api/', '/api/nope', '/api/sites/x/nope', '/.env', '/.git/config']) {
      const r = await get(url);
      expect([url, r.status, r.body]).toEqual([url, 404, { error: 'not-found', message: 'There is nothing at that address.' }]);
    }
    expect((await get('/sites', {}, 'POST')).status).toBe(404);
  });

  it('never leaves its own folder', async () => {
    for (const url of ['/../secret.txt', '/..%2fsecret.txt', '/assets/../../secret.txt', '/assets/%2e%2e/%2e%2e/secret.txt', '/assets/..%5c..%5csecret.txt', '//secret.txt', '/%2e%2e%2fsecret.txt']) {
      expect([url, (await get(url)).text.includes('nobody should see')]).toEqual([url, false]);
    }
  });

  it.runIf(process.platform === 'linux')('leaves none of its files open once whoever wanted them has gone', async () => {
    await kit.app.listen({ host: '127.0.0.1', port: 0 });
    const open = (): number => readdirSync('/proc/self/fd').length;
    const before = open();
    const visitor = connect((kit.app.server.address() as AddressInfo).port, '127.0.0.1').on('error', () => {}).pause();
    visitor.write('GET /big.js HTTP/1.1\r\nHost: localhost\r\n\r\n'.repeat(10));
    await until(() => open() > before + 2); // both ends of the connection, and a file
    visitor.destroy();
    await until(() => open() === before);
  });

  it('allows only the scripts that were built into the page', async () => {
    const policy = String((await get('/')).headers['content-security-policy']);
    expect(policy).toMatch(/script-src 'self' 'sha256-[\w+/]+=*';/);
    expect(policy).not.toContain('unsafe-inline');
  });

  it('hands out the on-site helper as a file to keep', async () => {
    const r = await get('/probe.mjs');
    expect([r.status, r.text]).toEqual([200, '#!/usr/bin/env node\n']);
    expect(r.headers).toMatchObject({ 'content-type': 'text/javascript; charset=utf-8', 'content-disposition': 'attachment; filename="farend-probe.mjs"', 'cache-control': 'no-cache' });
  });

  it('reads the helper once, so a crowd fetching it takes up no more room than one person does', async () => {
    rmSync(join(folder, 'probe.mjs'));
    expect((await get('/probe.mjs')).text).toBe('#!/usr/bin/env node\n');
  });
});

describe('before it has been built', () => {
  it('says what to do', async () => {
    const bare = await startKit({ people: false });
    const page = await bare.stranger().send('GET', '/');
    expect([page.status, page.headers['content-type']]).toEqual([503, 'text/html; charset=utf-8']);
    expect(page.text).toContain('website hasn’t been built yet');
    expect(page.text).toContain('npm run build');
    const helper = await bare.stranger().send('GET', '/probe.mjs');
    expect([helper.status, helper.text]).toEqual([404, 'The on-site helper hasn’t been built yet. In the Farend folder, run npm run build, then start Farend again.\n']);
    expect((await bare.stranger().call('state')).status).toBe(200);
    await bare.close();
  });
});
