// The licences of everything Farend is built from. They have to go wherever Farend goes.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const BETWEEN = `\n${'-'.repeat(80)}\n\n`;

/** An entry for each package that any of these files came from. */
export function licencesOf(files) {
  const folders = new Set(files.flatMap((f) => /^.*node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(f.replaceAll('\\', '/').replace('\0', ''))?.[0] ?? []));
  return [...folders].map((folder) => {
    const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
    const file = readdirSync(folder).find((f) => /^(licen[cs]e|copying)/i.test(f));
    return `${name} ${version} (${license})\n${file ? `\n${readFileSync(join(folder, file), 'utf8').replaceAll('\r\n', '\n').trim()}\n` : ''}`;
  });
}

export const toText = (entries) => [...new Set(entries)].sort().join(BETWEEN);
export const fromText = (text) => text.split(BETWEEN);
