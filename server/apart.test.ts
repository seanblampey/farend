// The scanner as a program of its own, which the website outlives whatever becomes of it.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ScanOptions } from '../discovery/index.ts';
import { ScanError } from '../discovery/plan.ts';
import type { UnifiLogin } from '../discovery/unifi/index.ts';
import type { NewCredential, ScanReport, StageId } from '../shared/schema.ts';
import { STAGES } from '../shared/schema.ts';
import { startUnifi, type UnifiSim } from '../test/sim/unifi-console.ts';
import { scannerApart } from './apart.ts';
import { Refusal } from './problems.ts';
import { report, until } from './testkit.ts';

const REAL = join(import.meta.dirname, 'scanner.ts');
const TOO_MUCH = 'There was more on that network than fits in this computer’s memory, so the scan was stopped. Nothing from it was saved. Try fewer addresses at a time.';

let dir: string;
let consoles: UnifiSim[];
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'farend-apart-')); consoles = []; });
afterEach(async () => { await Promise.all(consoles.map((c) => c.stop())); rmSync(dir, { recursive: true, force: true }); });

let made = 0;
const write = (code: string): string => { const file = join(dir, `${made += 1}.mjs`); writeFileSync(file, code); return file; };
/** A program to put in the scanner's place. It does this with the `job` it is given, and answers with `say`. */
const standIn = (code: string): string => write(`const say = (word) => process.send(word);\nprocess.once('message', async (job) => { ${code} });\n`);
/** The real scanner, which says who it is first. */
const signed = (also = ''): string => write(`process.send({ say: 'found', found: [{ key: String(process.pid), label: '' }], total: 1 });\nawait import(${JSON.stringify(REAL)});\n${also}`);

const ask = (more: Partial<ScanOptions> = {}): ScanOptions => ({ targets: ['10.20.0.0/24'], speed: 'normal', services: false, credentials: [], ...more });
/** Only this computer, so nothing is sent anywhere else. */
const here = (more: Partial<ScanOptions> = {}): ScanOptions => ask({ targets: ['127.0.0.1'], allowOwn: true, ...more });
const isRunning = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
const faultOf = (work: Promise<unknown>): Promise<Error> => work.then(() => { throw new Error('It went well'); }, (e: Error) => e);
/** Starts a scan and waits until its program has said which one it is. */
async function begin(file: string, more: Partial<ScanOptions> = {}): Promise<{ pid: number; work: Promise<ScanReport>; stop: () => void }> {
  const control = new AbortController();
  const pid = Promise.withResolvers<number>();
  const work = scannerApart({ file }).runScan(ask({ ...more, signal: control.signal, onFound: ({ key }) => { if (/^\d+$/.test(key)) pid.resolve(Number(key)); } }));
  work.catch(pid.reject);
  return { pid: await pid.promise, work, stop: () => control.abort() };
}

describe('a scan', () => {
  it('is done from start to end by a program of its own, which says how it is going', async () => {
    const [stages, found, problems]: [Map<StageId, Set<string>>, string[], unknown[]] = [new Map(), [], []];
    const result = await scannerApart().runScan(here({
      onStages: (all) => { for (const s of all) stages.set(s.id, (stages.get(s.id) ?? new Set()).add(s.state)); },
      onFound: ({ key, label, total }) => { expect(total).toBe(1); found.push(`${key} ${label}`); }, onProblem: (_, e) => problems.push(e),
    }));
    expect(result.hosts.map((h) => h.ips)).toEqual([['127.0.0.1']]);
    expect(result.stages.map((s) => s.id)).toEqual(STAGES);
    expect([...stages.keys()]).toEqual(STAGES);
    expect([...stages.get('names')!]).toEqual(['waiting', 'running', 'done']);
    expect(found.at(-1)?.split(' ')[0]).toBe(result.hosts[0].key);
    expect(problems).toEqual([]);
  }, 60_000);

  it('is turned down on the spot when what was typed can’t be scanned, or shouldn’t be', async () => {
    const { runScan } = scannerApart({ file: join(dir, 'nothing-here.mjs') }); // so it would say something else if it got that far
    for (const [target, words] of [['10.20.0.0/99', /after the slash goes up to 32/], ['127.0.0.1', /inside the computer Farend runs on/], ['198.51.100.7', /on the public internet/]] as const) {
      const e = await faultOf(runScan(ask({ targets: [target] })));
      expect(e).toBeInstanceOf(ScanError);
      expect(e.message).toMatch(words);
    }
  });

  it('tells which parts went wrong, and passes on nothing that doesn’t belong', async () => {
    const [problems, stages]: [unknown[], unknown[]] = [[], []];
    const file = standIn(`process.send({ 'watch:import': ['a file'] }); say({ say: 'later-version' }); say({ say: 'problem', step: 'names', why: 'Error: an odd reply' });
      say({ say: 'done', answer: ${JSON.stringify(report())} });`);
    expect(await scannerApart({ file }).runScan(ask({ onProblem: (...p) => problems.push(p), onStages: (s) => stages.push(s) }))).toMatchObject({ vantage: { machine: 'office-pc' } });
    expect([problems, stages]).toEqual([[['names', 'Error: an odd reply']], []]);
  });

  it('carries on when one odd reply upsets a part of it that nobody is waiting for', async () => {
    const problems: [StageId, unknown][] = [];
    const file = signed(`process.once('message', () => setTimeout(() => { throw new Error('an odd reply'); }, 300));`);
    const { hosts } = await scannerApart({ file }).runScan(here({ onProblem: (...p) => problems.push(p) }));
    expect(hosts).toHaveLength(1);
    expect(problems).toHaveLength(1);
    expect([STAGES.includes(problems[0][0]), problems[0][1]]).toEqual([true, expect.stringMatching(/^Error: an odd reply\n +at /)]);
  }, 60_000);
});

describe('stopping one', () => {
  it('ends the program, and says that it was stopped', async () => {
    const { pid, work, stop } = await begin(signed(), here({ targets: ['127.0.0.0/20'], speed: 'gentle' }));
    expect(isRunning(pid)).toBe(true);
    stop();
    expect((await faultOf(work)).name).toBe('AbortError');
    expect(isRunning(pid)).toBe(false);
  });

  it('works in the middle of a long sum too', async () => {
    const { pid, work, stop } = await begin(standIn(`say({ say: 'found', found: [{ key: String(process.pid), label: '' }], total: 1 }); setTimeout(() => { for (;;); }, 20);`));
    await new Promise((r) => setTimeout(r, 60));
    const asked = performance.now();
    stop();
    expect((await faultOf(work)).name).toBe('AbortError');
    expect(performance.now() - asked).toBeLessThan(4000); // less than anybody else waits for it
    expect(isRunning(pid)).toBe(false);
  });

  it('does nothing at all when it was stopped before it began', async () => {
    const e = await faultOf(scannerApart({ file: join(dir, 'nothing-here.mjs') }).runScan(ask({ signal: AbortSignal.abort() })));
    expect(e.name).toBe('AbortError');
  });

  it('is up to Farend: Ctrl+C and the end of a service reach every program at once, and this one waits to be told', async () => {
    const { pid, work, stop } = await begin(signed(), here({ targets: ['127.0.0.0/20'], speed: 'gentle' }));
    await new Promise((r) => setTimeout(r, 500));
    for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.kill(pid, s);
    await new Promise((r) => setTimeout(r, 100));
    expect(isRunning(pid)).toBe(true);
    stop();
    await faultOf(work);
  });

  it('happens by itself when Farend is gone, however suddenly', async () => {
    const parent = write(`import { scannerApart } from ${JSON.stringify(join(import.meta.dirname, 'apart.ts'))};
      await scannerApart({ file: ${JSON.stringify(signed())} }).runScan({ targets: ['127.0.0.0/20'], allowOwn: true, speed: 'gentle', services: false, credentials: [], onFound: ({ key }) => { if (/^\\d+$/.test(key)) console.log(key); } });`);
    const farend = spawn(process.execPath, [parent], { stdio: ['ignore', 'pipe', 'ignore'] });
    const pid = Number(String((await once(farend.stdout, 'data'))[0]));
    await new Promise((r) => setTimeout(r, 300));
    expect(isRunning(pid)).toBe(true);
    farend.kill('SIGKILL');
    await until(() => !isRunning(pid));
  });
});

describe('when it goes wrong', () => {
  it('says so when there was more than fits in memory', async () => {
    const file = standIn('const kept = []; for (;;) kept.push(Array.from({ length: 1000 }, (_, i) => i + 0.5));');
    const e = await faultOf(scannerApart({ file, memory: 40 }).runScan(ask()));
    expect([e instanceof Refusal, e.message]).toEqual([true, TOO_MUCH]);
  }, 20_000);

  it.runIf(process.platform !== 'win32')('says the same when the computer itself ran out, and ended it', async () => {
    const e = await faultOf(scannerApart({ file: standIn(`process.kill(process.pid, 'SIGKILL');`) }).runScan(ask()));
    expect([e instanceof Refusal, e.message]).toEqual([true, TOO_MUCH]);
  });

  it.each([
    ['falls over', standIn, `setImmediate(() => { throw new Error('an odd reply'); });`, /code 1.*Error: an odd reply/s],
    ['just leaves', standIn, 'process.exit(3);', /code 3/],
    ['can’t be started', write, 'this is not a program', /code 1.*SyntaxError/s],
    ['can’t do it', standIn, `say({ say: 'failed', why: 'Error: no such thing' });`, /^Error: no such thing$/],
  ] as const)('says why when it %s', async (_what, put, code, words) => {
    const e = await faultOf(scannerApart({ file: put(code) }).runScan(ask()));
    expect(e.message).toMatch(words);
    expect([e instanceof Refusal, e instanceof ScanError]).toEqual([false, false]);
  });

  it.runIf(process.platform === 'linux')('leaves nothing big behind, and is the first to go when the computer runs out of memory', async () => {
    const { readFileSync } = await import('node:fs');
    const { pid, work, stop } = await begin(signed(), here({ targets: ['127.0.0.0/20'], speed: 'gentle' }));
    await until(() => readFileSync(`/proc/${pid}/oom_score_adj`, 'utf8').trim() === '500');
    expect(readFileSync(`/proc/${pid}/limits`, 'utf8')).toMatch(/^Max core file size +0 /m);
    stop();
    await faultOf(work);
  });
});

describe('the logins it uses', () => {
  const secret: NewCredential = { type: 'snmp-community', name: 'Switches', community: 'hush-hush' };

  it('are handed over in private, never where other people on the computer could see them', async () => {
    const file = standIn('say({ say: \'done\', answer: { job, seen: [process.argv, process.execArgv, process.env] } });');
    const { job, seen } = await scannerApart({ file }).runScan(ask({ credentials: [secret] })) as unknown as { job: unknown; seen: unknown };
    expect(JSON.stringify(job)).toContain('hush-hush');
    expect(JSON.stringify(seen)).not.toContain('hush-hush');
  });

  const start = async (): Promise<UnifiSim> => { const c = await startUnifi(); consoles.push(c); return c; };
  /** What each login was told that its console showed. */
  const told: string[] = [];
  const login = (sim: UnifiSim, n: number, apiKey = sim.key): UnifiLogin =>
    ({ type: 'unifi', name: `Console ${n}`, address: sim.address, apiKey, allowSelfSigned: true, certificate: '', onCertificate: (c) => { told.push(`${n} ${c}`); } });
  beforeEach(() => { told.length = 0; });

  it('can be tried, and what a console showed goes back to the login it belongs to', async () => {
    const [sim, { testCredential }] = [await start(), scannerApart()];
    expect(await testCredential(login(sim, 1), sim.address)).toMatchObject({ ok: true });
    expect(told).toEqual([expect.stringMatching(new RegExp(`^1 ${sim.port} [0-9a-f]{64}$`))]);
    expect(await testCredential(login(sim, 2, 'another key'), sim.address)).toMatchObject({ ok: false, message: expect.stringContaining('key') });
    expect(told).toHaveLength(1);
  }, 20_000);

  it('go along on a scan as well', async () => {
    const [one, two] = [await start(), await start()];
    const { hosts } = await scannerApart().runScan(here({ credentials: [login(one, 1, 'another key'), login(two, 2)] }));
    expect(hosts.filter((h) => h.ips.includes('127.0.0.1'))).toHaveLength(1);
    expect(told).toEqual([expect.stringMatching(new RegExp(`^2 ${two.port} [0-9a-f]{64}$`))]);
    expect(two.asked.every((q) => q.method === 'GET')).toBe(true);
  }, 60_000);

  it('are tried no longer than somebody is waiting', async () => {
    const [control, file] = [new AbortController(), standIn('setInterval(() => {}, 1000);')];
    const work = faultOf(scannerApart({ file }).testCredential(secret, '10.20.0.2', control.signal));
    setTimeout(() => control.abort(), 50);
    expect((await work).name).toBe('AbortError');
  });
});

describe('checking where this computer is', () => {
  const last = { vantage: report().vantage, hosts: [] };

  it('is a job for it too, and needs only a few words about each device', async () => {
    const host = { mac: '00:00:5e:00:53:01', ips: ['10.20.0.1'], kind: 'router' as const, online: true, privateMac: false };
    const file = standIn(`say({ say: 'done', answer: JSON.stringify(job.last.hosts) === '${JSON.stringify([host])}' && job.targets[0] === '10.20.0.0/24' ? 'same' : 'elsewhere' });`);
    expect(await scannerApart({ file }).placeNow!({ ...last, hosts: [{ ...host, services: ['a long list'] } as typeof host] }, ['10.20.0.0/24'])).toBe('same');
  });

  it('is left open when there is nothing to compare with, or when it went wrong, and then a proper look says more', async () => {
    const { placeNow } = scannerApart({ file: join(dir, 'nothing-here.mjs') });
    expect([await placeNow!(null, ['10.20.0.0/24']), await placeNow!(last, ['10.20.0.0/24'])]).toEqual(['unsure', 'unsure']);
  });
});
