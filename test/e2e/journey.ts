// One person's first day with Farend. Runs on the lab's brewery, started by run.ts.
import { type ChildProcess, spawn } from 'node:child_process';
import { join } from 'node:path';
import { launch } from '../shot.mjs';
import { type Person, type Where, arrive } from './people.ts';

const { FAREND_E2E_DIST: dist = '', FAREND_E2E_DATA: data = '', FAREND_E2E_PICTURES: pictures = '' } = process.env;
if (!dist) throw new Error('Start this with: node test/e2e/run.ts');

/** The address other things on the pretend network would use. */
const HOME = 'http://10.20.0.10:4870';
const everyone: Person[] = [];
let farend: ChildProcess | undefined;
let said = '';

async function startFarend(): Promise<void> {
  said = '';
  farend = spawn(process.execPath, [join(dist, 'farend.mjs')], { env: { ...process.env, FAREND_HOST: '0.0.0.0', FAREND_PORT: '4870', FAREND_DATA: data } });
  await new Promise<void>((ok, no) => {
    const hear = (b: Buffer): void => { said += String(b); if (said.includes('To stop it')) ok(); };
    farend!.stdout!.on('data', hear);
    farend!.stderr!.on('data', hear);
    farend!.once('exit', () => no(new Error(`Farend stopped: ${said}`)));
  });
}
async function stopFarend(): Promise<void> {
  if (!farend || farend.exitCode !== null) return;
  const gone = new Promise((ok) => { farend!.removeAllListeners('exit').once('exit', ok); });
  farend.kill('SIGTERM');
  await gone;
}

const browser = await launch();
const where: Where = { browser, home: HOME, pictures };
let steps = 0;
/** One thing that happens in the story. Later steps rely on earlier ones, so the first that goes wrong ends it. */
async function step(what: string, how: () => Promise<void>): Promise<void> {
  const began = performance.now();
  let wrong = '';
  try { await how(); } catch (e) { wrong = e instanceof Error ? e.stack ?? e.message : String(e); }
  const troubles = everyone.flatMap((p) => p.troubles.splice(0).map((t) => `${p.name}: ${t}`));
  steps++;
  const name = `${String(steps).padStart(2, '0')}-${what.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`;
  for (const p of everyone) if (!p.page.isClosed()) await p.picture(`${name}-${p.name.toLowerCase()}`).catch(() => {});
  console.log(`  ${wrong || troubles.length ? 'FAIL' : 'ok  '}  ${what} (${((performance.now() - began) / 1000).toFixed(1)} s)`);
  if (!wrong && !troubles.length) return;
  for (const line of [wrong, ...troubles].filter(Boolean)) console.log(`        ${line.split('\n').slice(0, 12).join('\n        ')}`);
  for (const p of everyone) if (!p.page.isClosed()) console.log(`        ${p.name} is at ${p.page.url()}`);
  console.log(`        Pictures are in ${pictures}`);
  await finish(1);
}
async function finish(code: number): Promise<never> {
  await browser.close().catch(() => {});
  await stopFarend();
  process.exit(code);
}
const newcomer = async (name: string, o?: { phone?: boolean; still?: boolean }): Promise<Person> => {
  const p = await arrive(where, name, o);
  everyone.push(p);
  return p;
};

await startFarend();
const sam = await newcomer('Sam');

await step('A new Farend asks for its first person, and wants the code from the screen it was started on', async () => {
  await sam.page.goto('/');
  await sam.page.goto('/sites');
  await sam.sees('You’re the first one in');
  const code = /the code is (\S+)/.exec(said)?.[1] ?? '';
  await sam.types('Setup code', code);
  await sam.types('Your name', 'Sam Okafor');
  await sam.types('Email', 'sam@example.com');
  await sam.types('Password', 'a lead from every port');
  await sam.page.getByRole('button', { name: /login|start|account/i }).first().click();
  await sam.page.waitForURL('**/sites');
});

await finish(0);
