// Builds discovery/fingerprint/makers.txt: which company made a device, from the first digits of its hardware address.
// Run it now and then to pick up new companies:  node scripts/build-makers.mjs
// Farend itself never downloads anything. The file it makes is kept in the repo.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { tidyMaker } from '../discovery/fingerprint/tidy.ts';

const REGISTRIES = [
  { url: 'https://standards-oui.ieee.org/oui/oui.csv', digits: 6, atLeast: 30_000 },
  { url: 'https://standards-oui.ieee.org/oui28/mam.csv', digits: 7, atLeast: 4_000 },
  { url: 'https://standards-oui.ieee.org/oui36/oui36.csv', digits: 9, atLeast: 4_000 },
];
/** Blocks that were split up and sold on, or whose owner paid to stay unnamed. */
const NOBODY = /^(ieee registration authority|private)$/i;
const OUT = fileURLToPath(new URL('../discovery/fingerprint/makers.txt', import.meta.url));

/** Reads CSV with quoted fields, doubled quotes and line breaks inside quotes. */
function* rows(text) {
  let row = [''];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') row[row.length - 1] += c;
      else if (text[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') row.push('');
    else if (c === '\n') { yield row; row = ['']; } else if (c !== '\r') row[row.length - 1] += c;
  }
  if (row.length > 1) yield row;
}

const makers = new Map();
for (const { url, digits, atLeast } of REGISTRIES) {
  const answer = await fetch(url, { headers: { 'user-agent': 'farend-build' } });
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}. Nothing was changed.`);
  let good = 0;
  for (const [, block, company = ''] of rows(await answer.text())) {
    if (block?.length !== digits || !/^[0-9A-F]+$/i.test(block)) continue;
    good++;
    const name = NOBODY.test(company.trim()) ? '' : tidyMaker(company);
    if (!name) continue;
    if (!makers.has(name)) makers.set(name, { 6: [], 7: [], 9: [] });
    makers.get(name)[digits].push(block.toLowerCase());
  }
  // A half-finished download must never replace a good list.
  if (good < atLeast) throw new Error(`${url} only had ${good} entries, which can't be right. Nothing was changed.`);
  console.log(`${url}: ${good} entries`);
}

const lines = [...makers].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, blocks]) => {
  const parts = [6, 7, 9].map((digits) => blocks[digits].sort().join(''));
  return `${name}\t${parts.join(';').replace(/;+$/, '')}`;
});
const text = [
  '# Who made a device, by the first digits of its hardware address.',
  '# From the public registries at https://standards-oui.ieee.org. Made by scripts/build-makers.mjs, so do not edit it by hand.',
  '# Each line: name, tab, 6-digit blocks run together; then 7-digit blocks; then 9-digit blocks.',
  ...lines, '',
].join('\n');
await writeFile(OUT, text);
console.log(`Wrote ${OUT}: ${makers.size} makers, ${Math.round(Buffer.byteLength(text) / 1024)} KB`);
