// Which port a sheet means by '17', 'Gi1/0/17', 'sfp1' or a name of its own.
import { portsOf, type PortInfo } from '../faceplate.ts';
import { printedNumber } from '../live/port-names.ts';
import { isPanel } from '../lookup.ts';
import type { Device, DeviceKind, Template } from '../schema.ts';
import { isPowerPort } from '../words.ts';
import { key, PANEL_SIDE } from './rules.ts';

export type Drawn = { device: Device; t: Template };
export const isData = (p: PortInfo): boolean => !isPowerPort(p.kind) && p.kind !== 'usb' && p.kind !== 'console';
/** These hand power on, so a plain '3' on one of them is an outlet, and so is 'Power 3'. */
export const givesPower = (kind: DeviceKind): boolean => kind === 'pdu' || kind === 'ups';
export const lastNumber = (s: string): number => Number(/(\d+)\D*$/.exec(s)?.[1] ?? NaN);

const USUAL = /^(ports?|no|number|eth|ether|ethernet|int|interface|lan|jack|socket|ge|gi|gig|gigabitethernet|fa|fe|fastethernet|[a-z])?$/;
const FAST = /^(q?sfp|te|ten|xe|twe|hu|fo)/;
/** Words that say no more than 'port'. */
const JUST_PORT = /^(ports?|no|number|int|interface|lan|jack|socket|[a-z])?$/;
/** What somebody adds in brackets, as in '5 (PoE)', is not part of the name. */
const bare = (name: string): string => name.replace(/\([^)]*\)/g, ' ').trim() || name;
const wordOf = (s: string): string => s.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
/** Where the network goes into a power strip or a battery backup that can be looked after from a desk. */
export const isNetworkCard = (name: string): boolean => /^(net|network|lan|eth|ether|ethernet|mgmt|management|nic|nmc|rj|snmp|ip)\b/.test(wordOf(name));

/** A port's name, and the side of a patch panel it is on. On other gear on record 'USB back' can be what is printed next to a port. */
export function takeSide(port: string, g: Drawn | null): { name: string; side: string } {
  const [, name, side] = PANEL_SIDE.exec(port) ?? [];
  return !side || (g && !isPanel(g.device) && called(g, port)) ? { name: port, side: '' } : { name, side };
}

/* ------------------------------------------------------------------ several ports in one cell */

/** '19 & 20', '1, 2 and 3', '1 to 4' */
const JOINED = /\d\s*(?:[,;&+]|\.\.+|…|\b(?:and|to|thru|through)\b)\s*(?:ports?\s*|[a-z]{1,2})?(?:\d+\/)*\d/i;
const DASHED = /^(.*?)(\d+)\s*[-‐‑–—−]\s*(.*?)(\d+)$/;

/** '1-4' can be ports 1 to 4, or port 4 of slot 1. `sure` is when only the second makes sense. */
type Dash = { slot: number; port: number; sure: boolean };
function dashOf(name: string): Dash | 'several' | null {
  const text = bare(name);
  if (JOINED.test(text)) return 'several';
  const [, before, a, between, b] = DASHED.exec(text) ?? [];
  if (!b) return null;
  const climbs = Number(a) < Number(b);
  if (between || /\d\//.test(before)) return climbs && (!between || key(between) === key(before)) ? 'several' : null; // 'Gi1/0/1-4'
  if (!USUAL.test(wordOf(before))) return null; // 'PP1-07' has the panel's own name in front
  return { slot: Number(a), port: Number(b), sure: !climbs || (b.startsWith('0') && !a.startsWith('0')) };
}
/** Whether these names count ports by slot, as '1-1' and '1-2' do. */
export function countsSlots(names: Iterable<string>): boolean {
  const all = [...names].map(dashOf).filter((x): x is Dash => !!x && x !== 'several');
  return all.some((x) => x.sure || all.some((y) => y.slot === x.slot && y.port !== x.port));
}
/** Whether a name is about several ports at once. */
export function isSeveral(name: string, slots: boolean): boolean {
  const dash = dashOf(name);
  return dash === 'several' || (!!dash && !dash.sure && !slots);
}

/* ------------------------------------------------------------------ one name */

/** A name taken apart. 'Gi2/0/17' is number 17 of '2/0', 'B17' is number 17 of 'b', and '17' is only a number. */
export type Name = { name: string; n: number; set: string; /** On a slot for fibre. */ fast: boolean; /** A number by itself, or with a word that says no more than 'port'. */ usual: boolean };
function apart(name: string): Name {
  const text = bare(name);
  const [, before, digits, after] = /^(.*?)(\d+)(\D*)$/.exec(text) ?? ['', text, '', ''];
  const word = wordOf(`${before} ${after}`);
  const [fast, usual] = [FAST.test(word), USUAL.test(word)];
  const letters = fast || (usual && word.length > 1) ? '' : word.replaceAll(' ', '');
  return { name, n: digits ? Number(digits) : NaN, set: [letters, ...(before.match(/\d+/g) ?? []).map(Number)].filter((x) => x !== '').join('/'), fast, usual };
}
/** Two names with the same one of these are the same port. */
export const sameAs = (x: Name): string => (Number.isNaN(x.n) ? key(x.name) : `${x.fast ? 'fast' : ''} ${x.set} ${x.n}`);
export const inOrder = (sets: Iterable<string>): string[] => [...new Set(sets)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

/** Every name a sheet has for one device's ports. What one of them means can depend on the others. */
export function takeApart(names: Iterable<string>): Name[] {
  const all = [...names].map(apart);
  // Next to 'Gi1/0/4', a name like 'Gi1/1/4' is on the slots beside the ordinary ports.
  const units = new Set(all.flatMap((x) => /^(\d+)\/0$/.exec(x.set)?.[1] ?? []));
  for (const x of all) if (x.usual && /^\d+\/[1-9]\d*$/.test(x.set) && units.has(x.set.split('/')[0])) x.fast = true;
  // '5' and 'Gi1/0/5' are one port when nothing else in the sheet has a number 5.
  for (const fast of [false, true]) {
    const numbered = all.filter((x) => x.fast === fast && !Number.isNaN(x.n) && (x.usual || /\d/.test(x.set)));
    const [none, other, ...more] = inOrder(numbered.map((x) => x.set));
    if (none === '' && other && !more.length && /\d/.test(other)) for (const x of numbered) x.set = other;
  }
  return all;
}

/** The sheet has a word for this port that isn't the one it is drawn with: 'ether1' for 'LAN 1'. */
export function hasOwnWord(x: Name, p: PortInfo): boolean {
  const [says, drawn] = [wordOf(bare(x.name)), wordOf(p.label)];
  return !/\d/.test(x.set) && !!drawn && says !== drawn && !JUST_PORT.test(says);
}
const written = (g: Drawn, p: PortInfo): string => g.device.ports[p.id]?.label ?? '';
/** The port that is really called this: by its id, by what somebody wrote on it, or by what is printed next to it. */
export function called(g: Drawn, name: string): PortInfo | undefined {
  const all = [...portsOf(g.t).values()];
  return portsOf(g.t).get(name.toLowerCase()) ?? all.find((p) => key(written(g, p)) === key(name) && key(name)) ?? all.find((p) => key(p.label) === key(name));
}

/** What a port is there for, by the words people use for it. Server makers each have their own for the last. */
const PURPOSES: [RegExp, PortInfo['group']['role']][] = [[/^(wan|internet)( port)?$/, 'wan'], [/^(mgmt|management|oob|ilo|idrac|drac|ipmi|bmc|cimc|imm|xcc)( port)?$/, 'management']];
/** The one port a word without a number can mean: 'WAN' for the one with '5 WAN' beside it. */
function worded(all: PortInfo[], x: Name): PortInfo | undefined {
  const word = wordOf(bare(x.name));
  const role = PURPOSES.find(([says]) => says.test(word))?.[1];
  const hits = [all.filter((p) => !!word && wordOf(p.label) === word), all.filter((p) => !!role && p.group.role === role)];
  return hits.find((h) => h.length === 1)?.[0];
}

/** The port with this number, among the sort of port the name is for. */
export function numbered(g: Drawn, x: Name, n = x.n): PortInfo | undefined {
  const all = [...portsOf(g.t).values()];
  const said = Number.isNaN(x.n) ? worded(all, x) : undefined;
  if (said) return said;
  const power = /^(outlet|plug|power|psu)$/.test(wordOf(bare(x.name))) || (x.usual && (givesPower(g.device.kind) ? !isNetworkCard(x.name) : !all.some(isData)));
  const fits = (p: PortInfo): boolean => (isPowerPort(p.kind) ? power : /sfp/.test(p.kind) ? x.fast : x.usual && !x.fast && p.group.role !== 'wan');
  const [best] = all.filter((p) => lastNumber(p.label) === n && fits(p)).sort((a, b) => b.group.count - a.group.count);
  if (best) return best;
  // The number is what somebody reads on the box, even where that port is for the internet.
  const printed = x.usual && !x.fast && !x.set && all.find((p) => p.kind === 'rj45' && printedNumber(p.label) === n);
  if (printed) return printed;
  // Makers carry on counting into the fibre slots, so port 25 of a 24-port switch is the first of those.
  const [copper, slots] = [all.filter((p) => p.kind === 'rj45' && p.group.role === 'lan'), all.filter((p) => /sfp/.test(p.kind))];
  if (x.usual && !x.fast && g.device.kind === 'switch' && n > copper.length) return slots[n - copper.length - 1];
  // Whatever the only network port is called, that is the one. On a power strip an unknown name is more likely an outlet's.
  const only = all.filter(isData);
  return only.length === 1 && (!givesPower(g.device.kind) || isNetworkCard(x.name)) ? only[0] : undefined;
}

/** Both of them numbered by slot, or both by letter. Only then do two different names have to be two different ports. */
const alike = (x: Name, y: Name): boolean => x.usual && y.usual && !Number.isNaN(y.n) && !!x.set && !!y.set && /^\d/.test(x.set) === /^\d/.test(y.set);

/** Goes by the names somebody has written on its ports: with 'Gi2/0/1' on port 25, 'Gi2/0/7' is port 31. Null when they don't tell. */
function byLabels(g: Drawn, x: Name): { port: PortInfo | undefined } | null {
  if (Number.isNaN(x.n)) return null;
  const all = [...portsOf(g.t).values()];
  const names = all.flatMap((p) => (written(g, p) ? [{ p, y: apart(written(g, p)) }] : []));
  const kin = names.filter(({ y }) => !Number.isNaN(y.n) && y.set === x.set && y.usual === x.usual && y.fast === x.fast).map(({ p, y }) => ({ p, shift: lastNumber(p.label) - y.n }));
  // Another switch in the stack, that nobody has written on any port yet.
  if (!kin.length) return names.some(({ y }) => alike(x, y)) ? { port: undefined } : null;
  const [{ p: first, shift }] = kin;
  // Plain numbers written on ports are more often rooms than a way of counting, unless they only start from nought.
  if (kin.some((k) => k.shift !== shift || k.p.kind !== first.kind) || (!x.set && shift !== 1)) return null;
  const port = all.find((p) => p.kind === first.kind && p.group.role !== 'wan' && lastNumber(p.label) === x.n + shift);
  return { port: port && !written(g, port) ? port : undefined };
}

/** What each name means on gear that is on record, by key(). Undefined when there is no telling. */
export function matchPorts(names: Iterable<string>, g: Drawn): Map<string, PortInfo | undefined> {
  const all = takeApart(names);
  const told = new Map(all.map((x) => { const port = called(g, x.name); return [x, port ? { port } : byLabels(g, x)]; }));
  // When a sheet has the ports of two switches under one name, only the first can be the one on record.
  const firstOf = (fast: boolean): string | undefined => inOrder(all.filter((x) => !told.get(x) && x.usual && x.fast === fast && !Number.isNaN(x.n)).map((x) => x.set))[0];
  const first = { usual: firstOf(false), fast: firstOf(true) };
  const guess = (x: Name): PortInfo | undefined => {
    if (x.usual && !Number.isNaN(x.n) && x.set !== first[x.fast ? 'fast' : 'usual']) return undefined;
    const port = numbered(g, x);
    return port && alike(x, apart(written(g, port))) ? undefined : port;
  };
  return new Map(all.map((x) => { const known = told.get(x); return [key(x.name), known ? known.port : guess(x)]; }));
}
