// Plays whole stories with Farend: the real build, a real browser, and a pretend network to look at.
//   node test/e2e/run.ts                  builds Farend, then plays every story below
//   node test/e2e/run.ts journey          just that one
//   --as-built                            use dist/ as it is instead of building again
//   --pictures DIR                        keep a picture of each step
//   --firefox                             in the Firefox that is installed here instead of Chromium. It opens windows
//   --double                              everyone double-clicks every button and link, which has to come to the same
//
// Needs what the lab needs (see test/lab/README.md), and Chromium from Playwright. Nothing in here can reach a real network.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** Each story, and the pretend network from the lab it happens on. */
const STORIES: Record<string, string> = { journey: 'brewery', stranger: 'brewery', unifi: 'unifi-no-key' };

const root = resolve(import.meta.dirname, '../..');
const args = process.argv.slice(2);
const option = (name: string): string => (args.includes(name) ? args[args.indexOf(name) + 1] ?? '' : '');
const odd = args.find((a) => a.startsWith('--') && !['--as-built', '--pictures', '--firefox', '--double'].includes(a));
if (odd) { console.error(`No option called ${odd}. What there is to choose from is at the top of test/e2e/run.ts.`); process.exit(2); }
const named = args.filter((a) => !a.startsWith('--') && a !== option('--pictures'));
const unknown = named.filter((n) => !(n in STORIES));
if (unknown.length) { console.error(`No story called ${unknown.join(', ')}. There is ${Object.keys(STORIES).join(', ')}.`); process.exit(2); }

const scratch = mkdtempSync(join(tmpdir(), 'farend-e2e-'));
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }));
const dist = args.includes('--as-built') ? join(root, 'dist') : join(scratch, 'dist');
const run = (program: string[], env: Record<string, string> = {}): number =>
  spawnSync(process.execPath, program, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } }).status ?? 1;

if (!args.includes('--as-built')) {
  const built = run(['node_modules/vite/bin/vite.js', 'build', '--outDir', join(dist, 'web'), '--emptyOutDir', '--logLevel', 'warn']) || run(['scripts/build-server.mjs', dist]);
  if (built) process.exit(built);
}
if (!existsSync(join(dist, 'farend.mjs'))) { console.error('There is no build in dist. Run npm run build first, or leave out --as-built.'); process.exit(2); }

const failed = (named.length ? named : Object.keys(STORIES)).filter((name) => run(['test/lab/run.ts', STORIES[name], '--with', join(root, `test/e2e/${name}.ts`)], {
  FAREND_E2E_DIST: dist, FAREND_E2E_BROWSER: args.includes('--firefox') ? 'firefox' : '', FAREND_E2E_DOUBLE: args.includes('--double') ? '1' : '', FAREND_E2E_DATA: join(scratch, name, 'data'), FAREND_E2E_PICTURES: resolve(option('--pictures') || join(scratch, 'pictures'), name),
}));
process.exitCode = failed.length ? 1 : 0;
