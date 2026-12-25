// What every story needs: Farend itself, a browser, people to use it, and steps that end at the first thing to go wrong.
// A story runs on the Farend computer of one of the lab's pretend networks, started by run.ts.
import { type ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';
import { launch, launchFirefox } from '../shot.mjs';
import { type Person, type Where, arrive } from './people.ts';

const { FAREND_E2E_DIST: dist = '', FAREND_E2E_DATA = '', FAREND_E2E_PICTURES: pictures = '', FAREND_E2E_BROWSER = '', FAREND_E2E_DOUBLE = '' } = process.env;
if (!dist) throw new Error('Start this with: node test/e2e/run.ts');

export const data = FAREND_E2E_DATA;
export const everyone: Person[] = [];
const browser = await (FAREND_E2E_BROWSER === 'firefox' ? launchFirefox : launch)();
let farend: ChildProcess | undefined;
let said = '';
let where: Where | undefined;

/** `at` is this computer's address on the pretend network, the one other things there would use. */
export async function startFarend(at: string): Promise<void> {
  where = { browser, home: `http://${at}:4870`, pictures, double: !!FAREND_E2E_DOUBLE };
  said = '';
  farend = spawn(process.execPath, [join(dist, 'farend.mjs')], { env: { ...process.env, FAREND_HOST: '0.0.0.0', FAREND_PORT: '4870', FAREND_DATA: data } });
  await new Promise<void>((ok, no) => {
    const hear = (b: Buffer): void => { said += String(b); if (said.includes('To stop it')) ok(); };
    farend!.stdout!.on('data', hear);
    farend!.stderr!.on('data', hear);
    farend!.once('exit', () => no(new Error(`Farend stopped: ${said}`)));
  });
}
export async function stopFarend(): Promise<void> {
  if (!farend || farend.exitCode !== null) return;
  const gone = new Promise((ok) => { farend!.removeAllListeners('exit').once('exit', ok); });
  farend.kill('SIGTERM');
  await gone;
}
/** Everything Farend has written on the screen it was started on. */
export const onScreen = (): string => said;

export async function newcomer(name: string, o?: { phone?: boolean; still?: boolean }): Promise<Person> {
  if (!where) throw new Error('Start Farend first');
  const p = await arrive(where, name, o);
  everyone.push(p);
  return p;
}

/** The first person fills in the setup page, with the code from the screen. */
export async function setsUp(p: Person): Promise<void> {
  await p.page.goto('/setup');
  await p.sees('You’re the first one in');
  await p.types('Setup code', /the code is (\S+)/.exec(said)?.[1] ?? '');
  await p.types('Your name', 'Sam Okafor');
  await p.types('Email', 'sam@example.com');
  await p.types('Password', 'a lead from every port');
  await p.presses('Set up Farend');
  await p.page.waitForURL('**/sites');
}

let steps = 0;
/** One thing that happens in the story. Later steps rely on earlier ones, so the first that goes wrong ends it. */
export async function step(what: string, how: () => Promise<void>): Promise<void> {
  const began = performance.now();
  let wrong = '';
  try { await how(); } catch (e) { wrong = e instanceof Error ? e.stack ?? e.message : String(e); }
  for (const p of everyone) if (!p.page.isClosed()) await Promise.all([p.checksFit(), p.checksNames(), p.checksStyles()]).catch(() => {});
  const troubles = everyone.flatMap((p) => p.troubles.splice(0).map((t) => `${p.name}: ${t}`));
  steps++;
  const name = `${String(steps).padStart(2, '0')}-${what.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`;
  for (const p of everyone) if (!p.page.isClosed()) await p.picture(`${name}-${p.name.toLowerCase()}`).catch(() => {});
  console.log(`  ${wrong || troubles.length ? 'FAIL' : 'ok  '}  ${what} (${((performance.now() - began) / 1000).toFixed(1)} s)`);
  if (!wrong && !troubles.length) return;
  for (const line of [wrong, ...troubles].filter(Boolean)) console.log(`        ${line.split('\n').slice(0, 12).join('\n        ')}`);
  for (const p of everyone) if (!p.page.isClosed()) console.log(`        ${p.name} is at ${p.page.url()}`);
  console.log(`        Pictures are in ${pictures}`);
  await theEnd(1);
}
export async function theEnd(code = 0): Promise<never> {
  await browser.close().catch(() => {});
  await stopFarend();
  process.exit(code);
}
