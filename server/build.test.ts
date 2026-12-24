// Builds the finished programs into a folder with nothing else in it, and runs them there.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };
import { SCENARIOS, startSnmp } from '../test/sim/snmp-switch.ts';
import { PASSWORD, browser } from './testkit.ts';

const run = promisify(execFile);
const CODE = `console.log(${JSON.stringify('the website '.repeat(200))});`;
let dir: string;
let farend: ChildProcess;
let url: string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'farend-build-'));
  mkdirSync(join(dir, 'dist/web/assets'), { recursive: true });
  writeFileSync(join(dir, 'dist/web/index.html'), '<!doctype html><title>Farend</title>');
  writeFileSync(join(dir, 'dist/web/assets/index-AbCd1234.js'), CODE);
  await run(process.execPath, [join(import.meta.dirname, '../scripts/build-server.mjs'), join(dir, 'dist')]);

  farend = spawn(process.execPath, ['dist/farend.mjs'], { cwd: dir, env: { PATH: process.env.PATH, FAREND_PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  url = await new Promise<string>((resolve, reject) => {
    for (const s of [farend.stdout, farend.stderr]) s?.setEncoding('utf8').on('data', (text: string) => {
      said += text;
      const m = /http:\/\/localhost:(\d+)/.exec(said);
      if (m) resolve(`http://127.0.0.1:${m[1]}`);
    });
    farend.once('exit', () => reject(new Error(`It didn’t start: ${said}`)));
  });
}, 60_000);
afterAll(async () => {
  if (farend?.exitCode === null) { farend.kill('SIGTERM'); await once(farend, 'exit'); }
  rmSync(dir, { recursive: true, force: true });
});

it('runs with nothing installed beside it, and keeps its data where it was started', async () => {
  expect(await (await fetch(`${url}/api/state`)).json()).toMatchObject({ setupNeeded: true, version: pkg.version });
  expect(existsSync(join(dir, 'data/farend.db'))).toBe(true);
  expect(readdirSync(dir).sort()).toEqual(['data', 'dist']);
});

it('looks at a network with a program of its own, from the same folder', async () => {
  expect(readdirSync(join(dir, 'dist')).sort()).toEqual(['farend.mjs', 'makers.txt', 'probe.mjs', 'scanner.mjs', 'web']);
  const [ask, sim] = [browser(), await startSnmp(SCENARIOS.bar(), { communities: ['hush-hush'] })];
  try {
    await ask(`${url}/api/setup`, 'POST', { name: 'Ada Admin', email: 'ada@example.com', password: PASSWORD, code: '' });
    const { id } = await ask(`${url}/api/credentials`, 'POST', { type: 'snmp-community', name: 'Switches', community: 'hush-hush' });
    expect(await ask(`${url}/api/credentials/${id}/test`, 'POST', { address: `127.0.0.1:${sim.port}` })).toMatchObject({ ok: true });
  } finally { await sim.stop(); }
});

it('serves the website, squashed ahead of time', async () => {
  expect(await (await fetch(`${url}/sites`)).text()).toContain('<title>Farend</title>');
  for (const encoding of ['gzip', 'br']) {
    const r = await fetch(`${url}/assets/index-AbCd1234.js`, { headers: { 'accept-encoding': encoding } });
    expect([await r.text(), r.headers.get('content-encoding')]).toEqual([CODE, encoding]);
    expect(Number(r.headers.get('content-length'))).toBeLessThan(CODE.length / 10);
  }
});

it('hands out the on-site helper, which runs by itself and carries the list of makers', async () => {
  const text = await (await fetch(`${url}/probe.mjs`)).text();
  expect(text === readFileSync(join(dir, 'dist/probe.mjs'), 'utf8')).toBe(true);
  expect(/Ubiquiti\s*(\\t|\t)/.test(text)).toBe(true);
  const alone = mkdtempSync(join(dir, 'elsewhere-'));
  writeFileSync(join(alone, 'farend-probe.mjs'), text);
  const { stdout, stderr } = await run(process.execPath, ['farend-probe.mjs', '--help'], { cwd: alone });
  expect([stdout.split('\n')[0], stderr]).toEqual(['Looks at the network this computer is on and tells your Farend what is there.', '']);
});
