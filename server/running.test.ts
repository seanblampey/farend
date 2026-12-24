// Farend as people run it: a program of its own, which can be stopped, started twice by mistake, or have the plug pulled on it.
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { type AddressInfo, connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeDevice, makeTemplate } from '../shared/make.ts';
import type { Op, Photo, Site } from '../shared/schema.ts';
import { JPG } from './test-pictures.ts';
import { PASSWORD, browser, until } from './testkit.ts';

const ROOT = join(import.meta.dirname, '..');
type Running = { child: ChildProcess; url: string; said: () => string; ended: Promise<number | null> };

let dir: string;
let children: ChildProcess[];
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'farend-run-')); children = []; });
afterEach(async () => {
  for (const c of children) if (c.exitCode === null && c.signalCode === null) { c.kill('SIGKILL'); await once(c, 'exit'); }
  rmSync(dir, { recursive: true, force: true });
});

function run(env: Record<string, string> = {}): { child: ChildProcess; said: () => string; ended: Promise<number | null> } {
  const child = spawn(process.execPath, ['server/main.ts'], { cwd: ROOT, env: { PATH: process.env.PATH, FAREND_PORT: '0', FAREND_DATA: join(dir, 'data'), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  let said = '';
  for (const s of [child.stdout, child.stderr]) s.setEncoding('utf8').on('data', (text: string) => { said += text; });
  return { child, said: () => said, ended: once(child, 'close').then(([code]) => code as number | null) };
}

async function start(env?: Record<string, string>): Promise<Running> {
  const r = run(env);
  const ready = new Promise<string>((resolve) => { r.child.stdout?.on('data', () => { const m = /On this computer: +http:\/\/localhost:(\d+)/.exec(r.said()); if (m) resolve(`http://127.0.0.1:${m[1]}`); }); });
  const url = await Promise.race([ready, r.ended.then(() => { throw new Error(`Farend didn’t start: ${r.said()}`); })]);
  return { ...r, url };
}

describe('pulling the plug', () => {
  it('never loses anything Farend had said yes to, and never leaves a site half changed', async () => {
    const ask = browser();
    let farend = await start();
    await ask(`${farend.url}/api/setup`, 'POST', { name: 'Ada Admin', email: 'ada@example.com', password: PASSWORD, code: '' });
    const site: Site = await ask(`${farend.url}/api/sites`, 'POST', { name: 'Saltbush Brewing', code: '', address: '', starter: 'office' });
    await ask(`${farend.url}/api/sites/${site.id}/changes`, 'POST', { ops: [{ op: 'template.put', template: makeTemplate({ id: 'till', maker: '', model: 'Till', kind: 'other' }) }], from: 'tab' });
    const kept = { devices: new Set<string>(), photos: new Set<string>(), version: site.version };
    let n = 0;

    for (let round = 0; round < 3; round++) {
      let going = true;
      const { url } = farend;
      // Two pages work flat out. Whatever was on its way when the plug is pulled may or may not have made it, so only then may it fail.
      const flatOut = async (work: () => Promise<void>): Promise<void> => {
        while (going) await work().catch((e: unknown) => { if (going) throw e; });
      };
      const adding = flatOut(async () => {
        n += 1;
        const [a, b] = [1, 2].map((x) => makeDevice({ id: `d_${n}_${x}`, templateId: 'till', kind: 'other', name: `Till ${n}`, place: { type: 'room', roomId: null, spot: '' } }));
        const ops: Op[] = [{ op: 'device.add', device: a }, { op: 'device.add', device: b }];
        const { version } = await ask(`${url}/api/sites/${site.id}/changes`, 'POST', { ops, from: 'tab' });
        kept.devices.add(a.id).add(b.id);
        kept.version = Math.max(kept.version, version);
      });
      const snapping = flatOut(async () => {
        const form = new FormData();
        form.append('meta', JSON.stringify({ on: { type: 'site' }, caption: '', width: 16, height: 8 }));
        form.append('photo', new Blob([new Uint8Array(JPG)]), 'photo');
        const photo: Photo = await ask(`${url}/api/sites/${site.id}/photos`, 'POST', form);
        kept.photos.add(photo.id);
      });

      await Promise.race([adding, snapping, new Promise((r) => setTimeout(r, 250 + round * 70))]);
      going = false;
      farend.child.kill('SIGKILL');
      await Promise.all([adding, snapping, farend.ended]);

      farend = await start();
      const { site: now }: { site: Site } = await ask(`${farend.url}/api/sites/${site.id}`);
      const there = new Set(now.devices.map((d) => d.id));
      expect([...kept.devices].filter((id) => !there.has(id))).toEqual([]);
      for (const id of there) if (id.endsWith('_1')) expect(there).toContain(id.replace(/_1$/, '_2')); // each change adds two
      expect(now.version).toBeGreaterThanOrEqual(kept.version);
      expect([...kept.photos].filter((id) => !now.photos.some((p) => p.id === id))).toEqual([]);
      for (const p of now.photos) expect((await ask(`${farend.url}/api/sites/${site.id}/photos/${p.id}`) as Buffer).subarray(0, 3)).toEqual(JPG.subarray(0, 3));
    }
    expect(kept.devices.size).toBeGreaterThan(20);
    expect(kept.photos.size).toBeGreaterThan(5);

    farend.child.kill('SIGTERM');
    expect(await farend.ended).toBe(0);
    const db = new DatabaseSync(join(dir, 'data', 'farend.db'));
    expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
    db.close();
  });
});

describe('stopping', () => {
  it('is quick, and isn’t called a failure, when a browser is holding a connection it isn’t using', async () => {
    const farend = await start();
    const spare = connect(Number(new URL(farend.url).port), '127.0.0.1');
    await once(spare, 'connect');
    await browser()(`${farend.url}/api/state`); // answered after that connection was made, so Farend knows about both
    const asked = performance.now();
    farend.child.kill('SIGTERM');
    expect(await farend.ended).toBe(0);
    expect(performance.now() - asked).toBeLessThan(1500);
    spare.destroy();
  });
});

describe.skipIf(process.platform === 'win32')('the program it looks at the network with', () => {
  /** Farend while it tries a login on a switch that never says a word. */
  async function trying() {
    const [ask, farend, quiet] = [browser(), await start(), createSocket('udp4').bind(0, '127.0.0.1')];
    await once(quiet, 'listening');
    await ask(`${farend.url}/api/setup`, 'POST', { name: 'Ada Admin', email: 'ada@example.com', password: PASSWORD, code: '' });
    const { id } = await ask(`${farend.url}/api/credentials`, 'POST', { type: 'snmp-community', name: 'Switches', community: 'hush-hush' });
    const answer: Promise<unknown> = ask(`${farend.url}/api/credentials/${id}/test`, 'POST', { address: `127.0.0.1:${(quiet.address() as AddressInfo).port}` }).catch((e: unknown) => e);
    await once(quiet, 'message');
    quiet.close();
    const all = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,args='], { encoding: 'utf8' }).split('\n').map((l) => l.trim().split(/\s+/));
    const scanners = all.filter(([, parent, ...args]) => Number(parent) === farend.child.pid && args.join(' ').includes('scanner.ts'));
    expect(scanners).toHaveLength(1);
    return { ask, farend, answer, scanner: Number(scanners[0][0]) };
  }

  it('may fall over, and takes nothing with it', async () => {
    const { ask, farend, answer, scanner } = await trying();
    process.kill(scanner, 'SIGSEGV');
    expect(await answer).toEqual({ ok: false, message: 'Something went wrong while trying that login. Check the address, then try again.' });
    expect(await ask(`${farend.url}/api/sites`)).toEqual([]);
    expect(farend.said()).toMatch(/Trying a saved login failed: .*SIGSEGV/);
    expect(farend.said()).not.toContain('hush-hush');
  });

  it('is gone when Farend is, even in the middle of something', async () => {
    const { farend, scanner } = await trying();
    farend.child.kill('SIGTERM');
    expect(await farend.ended).toBe(0);
    await until(() => { try { process.kill(scanner, 0); return false; } catch { return true; } });
  });
});

describe('the messages it writes down', () => {
  it('may go nowhere, for example because the window it was started from has been closed', async () => {
    const [ask, first] = [browser(), await start()];
    const set = { name: 'Ada Admin', email: 'ada@example.com', password: PASSWORD, code: '' };
    await ask(`${first.url}/api/setup`, 'POST', set);
    first.child.kill('SIGTERM');
    await first.ended;
    const db = new DatabaseSync(join(dir, 'data', 'farend.db'));
    db.exec("CREATE TRIGGER t BEFORE INSERT ON sites BEGIN SELECT RAISE(ABORT, 'no room'); END");
    db.close();
    const farend = await start();
    farend.child.stdout?.destroy();
    farend.child.stderr?.destroy();
    const add = (): Promise<unknown> => ask(`${farend.url}/api/sites`, 'POST', { name: 'Saltbush Brewing', code: '', address: '', starter: 'office' });
    for (let i = 0; i < 4; i++) await expect(add()).rejects.toThrow('server-fault'); // each one is written down
    expect(await ask(`${farend.url}/api/sites`)).toEqual([]);
  }, 10_000);
});

describe('starting', () => {
  it('says where to open it, what the code is and how to let others in', async () => {
    const farend = await start();
    expect(farend.said()).toMatch(/^\nFarend is running\.\n\n  On this computer: {2}http:\/\/localhost:\d+\n/);
    expect(farend.said()).toMatch(/the code is [\w-]+/);
    expect(farend.said()).toContain('start it with FAREND_HOST=0.0.0.0');
    expect(farend.said()).not.toMatch(/experimental/i);
    if (process.platform !== 'win32') for (const [name, mode] of [['', 0o700], ['farend.db', 0o600], ['secret.key', 0o600]] as const) expect(statSync(join(dir, 'data', name)).mode & 0o777).toBe(mode);
    const second = run();
    expect(await second.ended).toBe(1);
    expect(second.said()).toContain('Another Farend is already using');
  });

  it('isn’t held up by clearing away that doesn’t work, such as on a full disk', async () => {
    const before = await start();
    await browser()(`${before.url}/api/setup`, 'POST', { name: 'Ada Admin', email: 'ada@example.com', password: PASSWORD, code: '' });
    before.child.kill('SIGTERM');
    await before.ended;
    const db = new DatabaseSync(join(dir, 'data', 'farend.db'));
    db.exec("UPDATE sessions SET expires_at = 0; CREATE TRIGGER t BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT, 'no room'); END");
    db.close();
    expect((await start()).said()).toContain('Sign-ins that had run out could not be cleared away');
  });

  it('says plainly why it can’t', async () => {
    const farend = await start();
    const port = new URL(farend.url).port;
    for (const [env, words] of [
      [{ FAREND_PORT: port, FAREND_DATA: join(dir, 'other') }, `Something is already using port ${port}.`],
      [{ FAREND_PORT: 'lots' }, 'FAREND_PORT should be a number from 1 to 65535, but it is set to “lots”.'],
      [{ FAREND_DATA: join(dir, 'data', 'farend.db') }, 'Farend can’t keep its data in'],
    ] as [Record<string, string>, string][]) {
      const failed = run(env);
      expect([words, await failed.ended]).toEqual([words, 1]);
      expect(failed.said()).toContain(words);
      expect(failed.said()).not.toContain('    at '); // a list of code lines helps nobody
    }
  });
});
