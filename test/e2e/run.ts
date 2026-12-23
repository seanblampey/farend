// Plays a first day with Farend from start to finish: the real build, a real browser, and a pretend network to look at.
//   node test/e2e/run.ts                  builds Farend, then plays journey.ts on the lab's brewery
//   --as-built                            use dist/ as it is instead of building again
//   --pictures DIR                        keep a picture of each step
//
// Needs what the lab needs (see test/lab/README.md), and Chromium from Playwright. Nothing in here can reach a real network.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const args = process.argv.slice(2);
const option = (name: string): string => (args.includes(name) ? args[args.indexOf(name) + 1] ?? '' : '');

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

process.exitCode = run(['test/lab/run.ts', 'brewery', '--with', join(root, 'test/e2e/journey.ts')], {
  FAREND_E2E_DIST: dist, FAREND_E2E_DATA: join(scratch, 'data'), FAREND_E2E_PICTURES: resolve(option('--pictures') || join(scratch, 'pictures')),
});
