// What relies on what to reach the internet, for every device at once. Asking dependsOn() about each of them means going over the whole site every time.
import { isPanel, lookup } from '../../lookup.ts';
import type { Site } from '../../schema.ts';
import { dependsOn, networkMap } from '../../trace.ts';
import { DEVICE_KINDS } from '../../words.ts';
import { once } from '../remember.ts';

type Reliance = { /** The nearest device that each one can't do without. The internet itself is ''. */ on: Map<string, string>; /** How many devices each one would cut off. */ behind: Map<string, number> };

const reliance = once((site: Site): Reliance => {
  const { lines, linksOf } = networkMap(site);
  const { device } = lookup(site);
  const passesOn = (id: string): boolean => { const d = device.get(id); return !!d && DEVICE_KINDS[d.kind].forwards; };
  // Everything the internet gets to, the nearest first, each with what it can come from. Number 0 is the internet itself.
  const ids = ['', ...lines.keys()];
  const at = new Map(ids.map((id, n) => [id, n]));
  const from: number[][] = ids.map((_, n) => (n ? [0] : []));
  for (let n = 1; n < ids.length; n++) {
    if (!passesOn(ids[n])) continue;
    for (const k of linksOf.get(ids[n]) ?? []) {
      const next = k.a.deviceId === ids[n] ? k.b.deviceId : k.a.deviceId;
      const known = at.get(next);
      if (known !== undefined) { from[known].push(n); continue; }
      at.set(next, ids.length);
      ids.push(next);
      from.push([n]);
    }
  }
  // What it can't do without is where all of its ways in come together. Any circle can put that further up, so this goes round until nothing moves (Cooper, Harvey and Kennedy's way).
  const on: (number | undefined)[] = [0];
  const together = (a: number, b: number): number => { while (a !== b) if (a > b) a = on[a] as number; else b = on[b] as number; return a; };
  for (let hasMoved = true; hasMoved;) {
    hasMoved = false;
    for (let n = 1; n < ids.length; n++) {
      const now = from[n].filter((x) => on[x] !== undefined).reduce((a, b) => together(a, b));
      if (on[n] !== now) { on[n] = now; hasMoved = true; }
    }
  }
  const count = ids.map(() => 0);
  for (let n = ids.length - 1; n > 0; n--) count[on[n] as number] += count[n] + 1;
  return { on: new Map(ids.slice(1).map((id, i) => [id, ids[on[i + 1] as number]])), behind: new Map(ids.map((id, n) => [id, count[n]])) };
});

/** Whether this device would lose the internet without that one, which can be any but a patch panel. */
export function reliesOn(site: Site, id: string, what: string): boolean {
  const { on } = reliance(site);
  for (let up = on.get(id); up; up = on.get(up)) if (up === what) return true;
  return false;
}

/** How many devices would lose the internet without this one. */
export const countBehind = (site: Site, id: string): number => (isPanel(lookup(site).device.get(id)) ? dependsOn(site, id).length : reliance(site).behind.get(id) ?? 0);
