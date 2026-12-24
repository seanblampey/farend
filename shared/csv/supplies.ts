// Where a device's own power goes in, by the many names people have for that: 'PSU 2', 'PWR2', 'Power supply B' and 'Right PSU' are all the second one.
import { portsOf, type PortInfo } from '../faceplate.ts';
import type { DeviceKind, Template } from '../schema.ts';
import { isPowerPort, takesPower } from '../words.ts';
import { called, givesPower, type Drawn } from './ports.ts';
import { key } from './rules.ts';

const SURE = /^(psu|ps|inlet|mains|supply)$/;
const LIKELY = /^(power|pwr|ac|dc|iec|feed)$/;
/** Where power comes in, or else a picture or sound. */
const INPUT = /^(in|input)$/;
/** Says no more than the words beside it. */
const MORE = /^(unit|module|socket|port|plug|lead|cord|cable|no|number)$/;
const WHICH = new Map(Object.entries({ a: 1, b: 2, c: 3, d: 4, left: 1, right: 2, l: 1, r: 2, first: 1, second: 2, primary: 1, secondary: 2, main: 1, backup: 2, redundant: 2, top: 1, bottom: 2, upper: 1, lower: 2 }));
/** '12V' or '54 VDC', where a plug pack goes. */
const VOLTS = /\b\d+(\.\d+)? ?v([ad]c|olts?)?\b/g;

/** The number of a power supply, or 'any' when a name doesn't tell which. */
type Supply = number | 'any';
function read(name: string, hasOutlets: boolean, power: boolean): Supply | null {
  // The usual inlet is a C14, or a C20 when it takes more.
  const words = name.toLowerCase().replace(/\bc(14|20)\b/g, 'inlet').replace(VOLTS, ' dc ').replace(/(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z])/g, ' ').split(/[^a-z0-9]+/).filter(Boolean);
  let which: number | null = null;
  const has = { sure: false, likely: false, input: false };
  for (const w of words) {
    const n = /^\d+$/.test(w) ? Number(w) : WHICH.get(w);
    if (n !== undefined) { if (which !== null) return null; which = n; }
    else if (SURE.test(w)) has.sure = true;
    else if (LIKELY.test(w)) has.likely = true;
    else if (INPUT.test(w)) has.input = true;
    else if (!MORE.test(w)) return null;
  }
  if (which === null) return has.sure || has.likely || has.input ? 'any' : null;
  return has.sure || (hasOutlets ? has.input : has.likely || power) ? which : null;
}
/** Which power supply a name is about, or null when it is about something else. With `power` the row is about a power lead, so a plain 'B' or '2' will do. */
export function supplyOf(name: string, kind: DeviceKind = 'other', power = false): Supply | null {
  const plain = name.replace(/\([^)]*\)/g, ' ').trim() || name;
  const said = read(plain, givesPower(kind), power);
  // 'Power supply (left)' has in brackets which one it is. In 'PSU 1 (Cisco)' that is only a remark.
  return typeof said === 'number' || plain === name ? said : read(name, givesPower(kind), power) ?? said;
}
export const isAnySupply = (name: string): boolean => supplyOf(name) === 'any';

const inletsOn = (t: Template): PortInfo[] => [...portsOf(t).values()].filter((p) => takesPower(p.kind));
export const countInlets = (t: Template): number => inletsOn(t).length;
/** Every inlet by its number: the one beside it, or else the next that is free. What somebody has written there goes before what is printed. */
function numberedInlets(g: Drawn): Map<number, PortInfo> {
  const written = inletsOn(g.t).map((p) => ({ p, says: supplyOf(g.device.ports[p.id]?.label ?? '', g.device.kind), printed: supplyOf(p.label) }));
  // When somebody has called the first one 'PSU 0', the one with a 2 beside it is PSU 1.
  const back = Number(written.some((x) => x.says === 0) && !written.some((x) => x.printed === 0));
  const all = written.map(({ p, says, printed }) => ({ p, n: says ?? (typeof printed === 'number' ? printed - back : printed) }));
  const out = new Map<number, PortInfo>();
  for (const { p, n } of all) if (typeof n === 'number' && !out.has(n)) out.set(n, p);
  const done = new Set(out.values());
  let next = out.has(0) ? 0 : 1;
  // A plain 'Power' comes before the socket for a separate backup unit, which has a name of its own.
  for (const { p } of all.filter((x) => !done.has(x.p)).sort((a, b) => Number(a.n === null) - Number(b.n === null))) { while (out.has(next)) next++; out.set(next, p); }
  return out;
}

/** A name for a power supply. Without a number it has a socket of its own, unless it can be any of them. */
type Said = { name: string; n: Supply | null };
function sayWhich(names: string[], kind: DeviceKind): Said[] {
  const said = names.map((name) => ({ name, n: supplyOf(name, kind, true) }));
  // '54V' next to 'Power' is a second way to feed it.
  return said.map((x) => (x.n === 'any' && said.length > 1 && x.name.toLowerCase().search(VOLTS) >= 0 ? { ...x, n: null } : x));
}
const numbersIn = (said: Said[]): number[] => said.flatMap(({ n }) => (typeof n === 'number' ? n : []));
/** No more than anything real has. */
const MOST = 12;

/** How many inlets something new needs, for each of these names to have one. */
export function inletsFor(names: string[], kind: DeviceKind): number {
  const said = sayWhich(names, kind);
  const numbers = numbersIn(said).filter((n) => n <= MOST);
  const highest = Math.max(0, ...numbers) + Number(numbers.includes(0));
  const others = new Set(said.filter((x) => x.n === null).map((x) => key(x.name))).size;
  return Math.min(MOST, Math.max(highest, Number(said.some((x) => x.n === 'any'))) + others);
}

/** What to write on an inlet for one of these names: nothing when that says no more than what is printed there, as 'PSU 1' does next to 'Power 1'. */
function wordsFor({ name, n }: Said, p: PortInfo, kind: DeviceKind): string {
  const printed = supplyOf(p.label);
  if (n === 'any' || (/\d/.test(name) && n !== null && (n === printed || (n === 1 && printed === 'any')))) return '';
  return n === null || supplyOf(name, kind) !== null ? name : `Power ${name}`;
}

export type Inlet = { port: PortInfo | undefined; /** What to write next to it. */ words: string };
/** The inlet each of these names stands for, by key(). Something new has one for every name, also for one that says nothing about power. */
export function matchSupplies(names: string[], g: Drawn, fresh = false): Map<string, Inlet> {
  const inlets = numberedInlets(g);
  const said = sayWhich(names, g.device.kind);
  const numbers = numbersIn(said);
  // Some count from nought, and not always the maker and the sheet both.
  const shift = numbers.every((n) => inlets.has(n)) ? 0 : Number(!inlets.has(0)) - Number(!numbers.includes(0));
  const out = new Map<string, Inlet>();
  const give = (x: Said, port: PortInfo | undefined): void => { out.set(key(x.name), { port, words: port ? wordsFor(x, port, g.device.kind) : '' }); };
  for (const x of said) {
    if (typeof x.n === 'number') { give(x, inlets.get(x.n + shift)); continue; }
    // A '1' printed next to a network port is not power supply 1.
    const known = called(g, x.name);
    if (known && isPowerPort(known.kind)) give(x, known); else if (x.n === 'any') give(x, inlets.values().next().value);
  }
  const used = new Set([...out.values()].map((x) => x.port));
  const spare = fresh ? [...inlets.values()].filter((p) => !used.has(p)) : [];
  for (const x of said) if (!out.has(key(x.name))) give(x, spare.shift());
  return out;
}
