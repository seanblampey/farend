// Drawing something nobody has recorded yet, with a jack for every port name a sheet uses.
import { portsOf, type PortInfo } from '../faceplate.ts';
import { GENERIC } from '../library/generic.ts';
import { standIn } from '../library/index.ts';
import { jacks, plugPack } from '../library/parts.ts';
import { codeFor } from '../live/suggest/ids.ts';
import { RACK_UNIT } from '../make.ts';
import type { Device, DeviceKind, PortGroup, Template } from '../schema.ts';
import { count, takesPower } from '../words.ts';
import { called, givesPower, hasOwnWord, inOrder, isData, lastNumber, numbered, sameAs, takeApart, type Drawn, type Name } from './ports.ts';
import { key } from './rules.ts';
import { countInlets, inletsFor, isAnySupply, matchSupplies, type Inlet } from './supplies.ts';

/** The biggest switch or panel without a name has this many ports. */
const BIG = 48;
const isPower = (x: Name): boolean => /^(outlet|plug|power|psu|inlet|mains)\b/i.test(x.name) || isAnySupply(x.name);
/** The sort of socket this kind of thing is there for. */
const isMain = (kind: DeviceKind, p: { kind: PortInfo['kind'] }): boolean => (givesPower(kind) ? p.kind === 'outlet' : isData(p as PortInfo));
const mainPorts = (kind: DeviceKind, t: Template): PortInfo[] => [...portsOf(t).values()].filter((p) => isMain(kind, p));

export type Size = {
  ports: number;
  /** How far along each set of numbers starts: in a stack of 24-port switches, 'Gi2/0/1' comes after 24 others. */
  starts: Map<string, number>;
  /** 1 when the maker counts from nought, so 'eth0' is the first port. */
  nought: 0 | 1;
};
/** How many ports it takes to give every name one. `least` is for ports that are only mentioned in rows that can't be used. */
export function sizeUp(names: Name[], least: number, hasOutlets: boolean): Size {
  const all = hasOutlets ? names : names.filter((x) => !isPower(x));
  const nought = all.some((x) => x.n === 0) ? 1 : 0;
  const plain = all.filter((x) => x.usual && !x.fast && !Number.isNaN(x.n));
  const sets = inOrder(plain.map((x) => x.set));
  const highest = sets.map((set) => plain.reduce((most, x) => (x.set === set ? Math.max(most, x.n + nought) : most), 0));
  const many = new Set(all.map(sameAs)).size;
  // Each switch in a stack has one of the usual numbers of ports. More sets than that are room numbers and the like.
  const isStack = sets.length > 1 && sets.length <= 10;
  const sizes = isStack ? highest.map((n) => [8, 16, 24, BIG].find((size) => size >= n) ?? n) : highest;
  const starts = new Map(sets.map((set, i) => [set, sizes.slice(0, i).reduce((sum, n) => sum + n, 0)]));
  const total = sizes.reduce((sum, n) => sum + n, 0);
  const own = all.filter((x) => !x.usual && !x.fast && !/^wan/i.test(x.name) && x.n + nought <= BIG).map((x) => x.n + nought);
  // Ports called 101 to 124 are 24 ports, not 124 of them.
  const isSparse = !isStack && total > BIG && many < total / 2;
  return { ports: Math.max(isSparse ? 0 : total, many, ...own, least <= BIG * 2 ? least : 0), starts: isSparse ? new Map() : starts, nought };
}

/** The same thing with more ports: a stack of switches, a longer power strip, or a computer with two network cards. */
function withPorts(kind: DeviceKind, t: Template, ports: number): Template {
  const [main] = t.groups.filter((g) => isMain(kind, g)).sort((a, b) => b.count - a.count);
  if (!main) return t;
  const make = (p: Partial<Template> & { model: string }): Template => ({ ...t, ...p, id: `t_${codeFor(`${t.id} ${p.model}`)}`, source: '', custom: true });
  if (t.form === 'rack' && main.count === BIG) {
    const stack = Math.min(Math.ceil(ports / BIG), Math.floor(20 / t.units));
    const high = t.units * RACK_UNIT;
    const groups = Array.from({ length: stack }, (_, i): PortGroup => ({ ...main, id: i ? `${main.id}${i + 1}` : main.id, start: main.start + i * BIG, x: 100, y: i * high + (high - 26) / 2 }));
    return make({ model: `${stack * BIG}-port ${kind === 'patch-panel' ? 'patch panel' : 'switch'}`, units: stack * t.units, height: stack * high - 0.8, groups: [...groups, ...t.groups.filter((g) => !isMain(kind, g))] });
  }
  const count = Math.min(96, main.count + ports - mainPorts(kind, t).length);
  const wide = Math.max(1, Math.floor((t.width - 40) / (givesPower(kind) ? 27 : 14.1)));
  const more: PortGroup = { ...main, count, rows: Math.min(6, Math.max(main.rows, Math.ceil(count / wide))), prefix: main.prefix || (main.labels[0] ? `${main.labels[0]} `.slice(0, 12) : ''), labels: [] };
  return make({ model: givesPower(kind) ? `${t.model}, ${count} outlets` : `${t.model} with ${ports} network ports`, groups: t.groups.map((g) => (g === main ? more : g)) });
}

/** The same thing with more places to plug in its own power. */
function withInlets(kind: DeviceKind, t: Template, wanted: number): Template {
  const has = countInlets(t);
  if (has >= wanted) return t;
  const main = t.groups.find((g) => takesPower(g.kind)) ?? plugPack({ count: 0 });
  // On something with outlets, 'Power 2' would read like one of those.
  const more: PortGroup = { ...main, count: main.count + wanted - has, prefix: givesPower(kind) ? 'Input ' : 'Power ', labels: wanted > 1 ? [] : main.labels };
  const model = `${t.model} ${/ with /.test(t.model) ? 'and' : 'with'} ${givesPower(kind) ? count(wanted, 'inlet') : count(wanted, 'power supply', 'power supplies')}`;
  return { ...t, id: `t_${codeFor(`${t.id} ${model}`)}`, model, source: '', custom: true, groups: main.count ? t.groups.map((g) => (g === main ? more : g)) : [...t.groups, more] };
}

/** A power strip that is on the network too. */
function withJacks(t: Template, wanted: number): Template {
  const has = [...portsOf(t).values()].filter(isData).length;
  if (has >= wanted) return t;
  const model = `${t.model}, on the network${wanted > 1 ? ` ${wanted} times` : ''}`;
  return { ...t, id: `t_${codeFor(`${t.id} ${model}`)}`, model, source: '', custom: true, groups: [...t.groups, jacks('card', wanted - has, { labels: ['Network'], prefix: 'Network ', face: 'rear', role: 'management', speed: 100 })] };
}

/** The usual stand-in, unless another of the same kind has more of the ports this sheet names. Made bigger when none has enough. */
function choose(names: Name[], size: Size, inlets: number, cards: number, device: Device, templates: Record<string, Template>): Template {
  const has = (t: Template): number => new Set(names.map((x) => firstChoice({ device, t }, x, size)).filter(Boolean)).size;
  const short = (t: Template): number => Math.max(0, size.ports - mainPorts(device.kind, t).length);
  // Something in a list of cables has somewhere to plug one in, even when it is a phone.
  const usual = standIn(device.kind, size.ports || Number(device.kind === 'mobile'));
  const [best] = [usual, ...GENERIC.filter((x) => x.kind === device.kind)].map((x) => templates[x.id] ?? x)
    .map((t) => ({ t, has: has(t), short: short(t), dark: Math.max(0, inlets - countInlets(t)) })).sort((a, b) => a.short - b.short || a.dark - b.dark || b.has - a.has);
  const made = withInlets(device.kind, withJacks(best.short ? withPorts(device.kind, best.t, size.ports) : best.t, cards), inlets);
  return templates[made.id] ?? made;
}

const isNumber = (x: Name): boolean => (x.usual || x.fast) && !Number.isNaN(x.n);
/** Where a name would go if it were the only one. */
function firstChoice(g: Drawn, x: Name, size: Size): PortInfo | undefined {
  if (size.nought && isPower(x) && givesPower(g.device.kind)) return numbered(g, x, x.n + 1);
  if (!isNumber(x) || isPower(x)) return called(g, x.name) ?? numbered(g, x);
  const shift = (x.fast ? 0 : size.starts.get(x.set) ?? 0) + size.nought;
  return shift ? numbered(g, x, x.n + shift) : called(g, x.name) ?? numbered(g, x);
}

/** By key(): the port that a name stands for. */
export type Sockets = Map<string, PortInfo | undefined>;
/** What a sheet calls the sockets of one device. */
export type Names = {
  /** Its network ports, or its outlets when it hands power on. */
  names: string[];
  /** Where the network goes into something with outlets. 'LAN 1' has nothing to do with outlet 1. */
  cards: string[];
  /** Its own power supplies. */
  supplies: string[];
};
/** Finishes a new device: what it is drawn as, which port each name is, and the names that aren't printed on it. */
export function layOut({ names, cards, supplies }: Names, size: Size, start: Device, templates: Record<string, Template>): Drawn & Record<'ports' | 'cards', Sockets> & { inlets: Map<string, Inlet> } {
  const all = takeApart(names);
  const blank = { ...start, ports: {} };
  const t = choose(all, size, inletsFor(supplies, start.kind), new Set(cards.map(key)).size, blank, templates);
  const g: Drawn = { device: blank, t };
  /** By sameAs(): one port for each different port the sheet talks about. */
  const given = new Map<string, PortInfo>();
  const used = new Set<PortInfo>();
  const give = (x: Name, p: PortInfo | undefined): boolean => { if (!p || used.has(p)) return false; used.add(p); given.set(sameAs(x), p); return true; };
  const sorted = [...new Map(all.map((x) => [sameAs(x), x])).values()].sort((a, b) => Number(isNumber(a)) - Number(isNumber(b)) || Number(a.fast) - Number(b.fast) || a.set.localeCompare(b.set, 'en', { numeric: true }) || a.n - b.n);
  const left = sorted.filter((x) => !give(x, firstChoice(g, x, size)));
  for (const x of left) {
    if (isPower(x) && !givesPower(start.kind)) continue;
    const spare = [...portsOf(t).values()].filter((p) => isMain(start.kind, p) && !used.has(p));
    give(x, spare.find((p) => lastNumber(p.label) === x.n + size.nought) ?? spare[0]);
  }
  // Written on the port only when that says more than what it is drawn with, or when a stack has several with that number.
  const ports: Device['ports'] = {};
  const isStack = size.starts.size > 1;
  for (const x of sorted) {
    const p = given.get(sameAs(x));
    if (!p || (isPower(x) && !givesPower(start.kind))) continue;
    const found = (called(g, x.name) ?? numbered(g, x))?.id === p.id;
    if (!found || hasOwnWord(x, p) || (isStack && isNumber(x) && !x.fast)) ports[p.id] = { label: x.name.slice(0, 60).trim(), vlan: '', note: '', off: false };
  }
  const write = (p: PortInfo | undefined, words: string): void => { if (p && words && !ports[p.id]) ports[p.id] = { label: words.slice(0, 60).trim(), vlan: '', note: '', off: false }; };
  const inlets = matchSupplies(supplies, g, true);
  for (const { port, words } of inlets.values()) write(port, words);
  const jacksLeft = [...portsOf(t).values()].filter(isData);
  const onNetwork: Sockets = new Map();
  for (const name of cards) if (!onNetwork.has(key(name))) {
    const at = Math.max(0, jacksLeft.findIndex((p) => key(p.label) === key(name)));
    const [p] = jacksLeft.splice(at, 1);
    onNetwork.set(key(name), p);
    write(p, p && key(p.label) !== key(name) ? name : '');
  }
  return { device: { ...start, templateId: t.id, ports }, t, ports: new Map(all.map((x) => [key(x.name), given.get(sameAs(x))])), cards: onNetwork, inlets };
}
