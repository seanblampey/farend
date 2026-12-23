// Who made a device, from the first digits of its hardware address. The list is ./makers.txt, built by scripts/build-makers.mjs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isPrivateMac } from '../net/mac.ts';

let makers: Map<string, string> | null = null;

/** Uses this text instead of looking for the file, for programs that carry the list inside themselves. */
export function useMakers(text: string): void {
  const list = new Map<string, string>();
  for (const line of text.split('\n')) {
    const [name, blocks] = line.split('\t');
    if (!blocks || name.startsWith('#')) continue;
    blocks.split(';').forEach((run, i) => {
      const digits = [6, 7, 9][i];
      for (let at = 0; at < run.length; at += digits) list.set(run.slice(at, at + digits), name);
    });
  }
  makers = list;
}

/** Beside this file while developing, beside the bundle once built, or still in the source folder next door. */
function places(): (string | URL)[] {
  const near = ['./makers.txt', '../discovery/fingerprint/makers.txt'].flatMap((p) => { try { return [new URL(p, import.meta.url)]; } catch { return []; } });
  return [...near, ...[process.argv[1] ?? '', process.execPath].filter(Boolean).map((program) => join(dirname(program), 'makers.txt'))];
}

function load(): Map<string, string> {
  for (const place of places()) {
    try { useMakers(readFileSync(place, 'utf8')); break; } catch { /* not here, try the next place */ }
  }
  return (makers ??= new Map()); // a scan without makers is still a good scan
}

/** 'Ubiquiti', or '' when nobody knows. Smaller blocks carved out of a bigger one win. */
export function makerOf(mac: string): string {
  if (!mac || isPrivateMac(mac)) return '';
  if (mac.startsWith('52:54:00:')) return 'QEMU'; // made up by the virtual machine, but always the same way
  const list = makers ?? load();
  const digits = mac.replaceAll(':', '').toLowerCase();
  return list.get(digits.slice(0, 9)) ?? list.get(digits.slice(0, 7)) ?? list.get(digits.slice(0, 6)) ?? '';
}
