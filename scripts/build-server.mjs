// Packs the server, its scanner and the on-site helper into one file each, so they run anywhere Node does with nothing else to install.
// 'npm run build' builds the website first and then runs this. To build somewhere other than dist: node scripts/build-server.mjs <folder>
import { build } from 'esbuild';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { fromText, licencesOf, toText } from './licences.mjs';

const root = join(import.meta.dirname, '..');
const out = resolve(process.argv[2] ?? join(root, 'dist'));
const makers = join(root, 'discovery/fingerprint/makers.txt');

/** The code is left readable, so anyone can look at what they are about to run on their network. */
const pack = async (from, to) => Object.keys((await build({
  ...from, outfile: join(out, to), absWorkingDir: root, metafile: true,
  bundle: true, platform: 'node', target: 'node22', format: 'esm', loader: { '.txt': 'text' }, charset: 'utf8', legalComments: 'inline', logLevel: 'warning',
  // Some packages inside were written for Node's older way of loading things, which needs 'require' to be there.
  banner: { js: "import { createRequire as makeRequire } from 'node:module';\nconst require = makeRequire(import.meta.url);" },
})).metafile.inputs).map((file) => join(root, file));

// The helper travels alone, so it carries the list of who makes what inside itself.
const helper = existsSync(makers)
  ? { stdin: { resolveDir: root, loader: 'ts', contents: `
      import { useMakers } from './discovery/fingerprint/makers.ts';
      import makers from './discovery/fingerprint/makers.txt';
      import { start } from './probe/helper.ts';
      useMakers(makers);
      start();` } }
  : { entryPoints: ['probe/main.ts'] };

const SQUASHABLE = new Set(['.js', '.css', '.html', '.svg', '.json', '.txt', '.wasm']);
const WORTH_IT = 1000;
/** Squashes the website's files once, here, so the server never has to while someone waits. */
function squash(folder) {
  if (!existsSync(folder)) return;
  for (const { name, parentPath } of readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && SQUASHABLE.has(extname(f.name)))) {
    const file = join(parentPath, name);
    const whole = readFileSync(file);
    if (whole.length < WORTH_IT) continue;
    for (const [end, small] of [['.br', brotliCompressSync(whole)], ['.gz', gzipSync(whole, { level: 9 })]]) writeFileSync(file + end, small);
  }
}

mkdirSync(out, { recursive: true });
const [serverParts, scannerParts, helperParts] = await Promise.all([
  pack({ entryPoints: ['server/main.ts'] }, 'farend.mjs'), pack({ entryPoints: ['server/scanner.ts'] }, 'scanner.mjs'), pack(helper, 'probe.mjs'),
]);
appendFileSync(join(out, 'probe.mjs'), `\n/*\n${toText(licencesOf(helperParts)).replaceAll('*/', '* /')}*/\n`);
// The website is built first, with a list of its own that people can open from Settings. The server's go on the same list.
const list = join(out, 'web/licences.txt');
if (existsSync(list)) writeFileSync(list, toText([...fromText(readFileSync(list, 'utf8')), ...licencesOf([...serverParts, ...scannerParts])]));
if (existsSync(makers)) copyFileSync(makers, join(out, 'makers.txt'));
squash(join(out, 'web'));
