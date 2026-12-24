// Which device and which port a spreadsheet means, and new devices for the names nobody has used yet.
import type { PortInfo } from '../faceplate.ts';
import { templateOf, whereIs } from '../lookup.ts';
import { makeDevice } from '../make.ts';
import type { Device, DeviceKind, Place, Site } from '../schema.ts';
import { takesPower } from '../words.ts';
import type { Row } from './cable-rows.ts';
import { isGiver } from './headings.ts';
import { guessKind } from './kinds.ts';
import { isMadeDate } from './marks.ts';
import { layOut, sizeUp, type Names, type Sockets } from './new-gear.ts';
import { called, countsSlots, givesPower, isNetworkCard, isSeveral, matchPorts, takeApart, takeSide, type Drawn } from './ports.ts';
import { key } from './rules.ts';
import { matchSupplies, supplyOf, type Inlet } from './supplies.ts';

export type Gear = Drawn & {
  fresh: boolean;
  /** By key(): the port each name in the sheet stands for. Undefined for one it doesn't have. */
  ports: Sockets;
  /** The same in rows about a power lead, where '2' is the second power supply and not network port 2. */
  plugs: Sockets;
  /** By key(): names that are about several ports at once, such as '1-4'. */
  several: Set<string>;
};
/** The port that a name stands for, in a row about a power lead or any other. */
export const portNamed = (g: Gear, name: string, power: boolean | null): PortInfo | undefined => (power ? g.plugs : g.ports).get(key(name));
const highest = (names: string[]): number => Math.max(0, ...names.flatMap((n) => (n.match(/\d+/g) ?? []).map(Number)));

type Hint = 'switch' | 'patch-panel' | 'pdu' | 'ups' | 'other';
/** What the heading over a device says it is. */
const hintOf = (heading: string): Hint => (/switch/i.test(heading) ? 'switch' : /panel/i.test(heading) ? 'patch-panel' : isGiver(heading) ? (/ups/i.test(heading) ? 'ups' : 'pdu') : 'other');
type Known = {
  name: string;
  place: string;
  device: Device | null;
  /** New ones have none until everything the sheet says about them has been read, so they get all the ports they need. */
  gear: Gear | null;
  /** What the sheet calls its ports: in rows about a power lead, in rows about some other cable, and where nothing says which. */
  names: Record<'power' | 'data' | 'any', Set<string>>;
  /** The ones that Farend wrote, so '1-4' is one port that is called that. */
  whole: Set<string>;
  hint: Hint;
  /** Something that takes power is plugged into it. */
  gives: boolean;
  /** Some of its ports have a back, and only a patch panel's do. */
  hasBack: boolean;
};
const newcomer = (p: Pick<Known, 'name' | 'place' | 'device' | 'hint'>): Known => ({ ...p, gear: null, names: { power: new Set(), data: new Set(), any: new Set() }, whole: new Set(), gives: false, hasBack: false });

/** What an outlet can be called: '3', 'Outlet 3', 'Surge 3', 'C13-3'. */
const OUTLET = /^((outlet|socket|gpo|surge|c13|c19)s?[\s#-]*)?\d+$|\boutlet\b/i;
type Plug = { k: Known; port: string };
/** Whether the power in a lead comes from here, going by what the things are and what their sockets are called. */
function isSource(x: Plug, y: Plug): boolean {
  const kind = y.k.device?.kind ?? (givesPower(y.k.hint) ? y.k.hint : guessKind(y.k.name));
  const takes = supplyOf(y.port, kind) !== null || (kind !== 'other' && !givesPower(kind));
  return supplyOf(x.port) === null && (takes || (OUTLET.test(x.port) && !!y.port && !OUTLET.test(y.port)));
}

/** Equipment without any power of its own. */
const HAS_NONE = new Set<DeviceKind>(['patch-panel', 'cable-manager', 'shelf', 'blank']);
/** What each name in the sheet is about. `slots` is whether '1-4' is port 4 of slot 1. */
function sortNames({ names: { power, data, any }, whole }: Known, kind: DeviceKind, old: Drawn | null, slots: boolean): Names & { several: string[] } {
  const all = new Set([...any, ...data, ...power]);
  const port = (n: string): PortInfo | undefined => (old ? called(old, n) : undefined);
  const isOne = (n: string): boolean => whole.has(n) || !isSeveral(n, slots) || !!port(n);
  const several = [...all].filter((n) => !isOne(n));
  const single = (from: Iterable<string>): string[] => [...from].filter(isOne);
  /** Unless somebody has written that next to a port of another sort. */
  const isSupply = (n: string): boolean => supplyOf(n, kind) !== null && takesPower(port(n)?.kind ?? 'inlet');
  if (HAS_NONE.has(kind)) return { names: single(all), cards: [], supplies: [], several };
  if (!givesPower(kind)) {
    // In a row about a power lead every name is one of its power supplies.
    const others = single(new Set([...any, ...data]));
    return { names: others.filter((n) => !isSupply(n)), cards: [], supplies: [...new Set([...others.filter(isSupply), ...single(power)])], several };
  }
  const isCard = (n: string): boolean => !old && !power.has(n) && (isNetworkCard(n) || (data.has(n) && !any.has(n) && !/^\d+$/.test(n)));
  const cards = single(all).filter(isCard);
  const rest = single(all).filter((n) => !isCard(n));
  return { names: rest.filter((n) => !isSupply(n)), cards, supplies: rest.filter(isSupply), several };
}

/** Every device the sheet can mean: the ones on record, and new ones for names nobody has used yet. */
export function gather(site: Site, rows: Row[]): (name: string, place: string) => Gear | string {
  const known = new Map<string, Known[]>();
  const add = (k: Known): Known => { known.set(key(k.name), [...(known.get(key(k.name)) ?? []), k]); return k; };
  for (const d of site.devices) add(newcomer({ name: d.name, place: whereIs(site, d), device: d, hint: 'other' }));
  const find = (name: string, place: string): Known[] => {
    const all = known.get(key(name)) ?? [];
    const here = all.filter((k) => !place || !k.place || k.hint !== 'other' || key(k.place) === key(place));
    // A name on record is that device wherever the sheet says it is. Two new ones in different places are two devices, but never two switches or panels.
    const hits = here.length || !all[0]?.device ? here : all;
    const exact = hits.filter((k) => k.name === name);
    return exact.length ? exact : hits;
  };
  const note = (r: Row, end: 'from' | 'to'): Plug | null => {
    const [name, place, port] = [r.cell(`${end}.device`), r.cell(`${end}.place`).replace(/^not placed yet$/i, ''), r.cell(`${end}.port`)];
    if (!name) return null;
    const k = find(name, place)[0] ?? add(newcomer({ name, place, device: null, hint: hintOf(r.heading(`${end}.device`)) }));
    if (!k.device) k.place ||= place;
    const { name: bare, side } = takeSide(port, k.device && { device: k.device, t: templateOf(site, k.device) });
    k.hasBack ||= /back|rear/i.test(side);
    if (port && !isMadeDate(port)) { k.names[r.power ? 'power' : r.power === null ? 'any' : 'data'].add(bare); if (r.ours) k.whole.add(bare); }
    return { k, port: bare };
  };
  for (const r of rows) {
    const [a, b] = [note(r, 'from'), note(r, 'to')];
    if (r.power && a && b) for (const [x, y] of [[a, b], [b, a]]) if (isSource(x, y)) x.k.gives = true;
  }
  // One panel numbered by slot and port shows how the rest of the sheet does it.
  const slots = [...known.values()].flat().some((k) => countsSlots([...k.names.any, ...k.names.data]));

  const build = (k: Known): Gear => {
    const old = k.device && { device: k.device, t: templateOf(site, k.device) };
    const guess = guessKind(k.name);
    // Whatever it is called, something under 'Patch panel' is a patch panel, and something under 'PDU' hands out power.
    const hint = k.hint === 'other' && k.gives ? (k.names.data.size || [...k.names.any].some(isNetworkCard) ? 'ups' : 'pdu') : k.hint;
    const said = old ? old.device.kind : hint === 'patch-panel' || guess === 'other' || (givesPower(k.hint) && !givesPower(guess)) ? hint : guess;
    const { several, ...names } = sortNames(k, said, old, slots);
    const powerOnly = new Set(givesPower(said) || HAS_NONE.has(said) ? [] : names.supplies.filter((n) => !k.names.any.has(n) && !k.names.data.has(n)).map(key));
    const told = (ports: Sockets, cards: Sockets, inlets: Map<string, Inlet>): Pick<Gear, 'ports' | 'plugs' | 'several'> => {
      const supplies = [...inlets].map(([n, x]) => [n, x.port] as const);
      return { ports: new Map([...supplies.filter(([n]) => !powerOnly.has(n)), ...ports, ...cards]), plugs: new Map([...(givesPower(said) || HAS_NONE.has(said) ? ports : []), ...supplies]), several: new Set(several.map(key)) };
    };
    if (old) return { ...old, fresh: false, ...told(matchPorts(names.names, old), new Map(), matchSupplies(names.supplies, old)) };
    const size = sizeUp(takeApart(names.names), highest(several), givesPower(said));
    const kind = said !== 'other' ? said : k.hasBack ? 'patch-panel' : size.ports > 2 ? 'switch' : 'other';
    const room = site.rooms.find((r) => key(k.place) === key(r.name) || k.place.toLowerCase().startsWith(`${r.name.toLowerCase()},`));
    const place: Place = { type: 'room', roomId: room?.id ?? null, spot: (room ? k.place.slice(room.name.length).replace(/^,\s*/, '') : k.place).slice(0, 160).trim() };
    const { device, t, ports, cards, inlets } = layOut(names, size, makeDevice({ name: k.name, kind, templateId: '', place }), site.templates);
    return { device, t, fresh: true, ...told(ports, cards, inlets) };
  };
  return (name, place) => {
    const hits = find(name, place);
    if (hits.length > 1 && hits[0].device) return `There are ${hits.length} devices called ${name}, so there is no telling which one this means. Give each its own name first.`;
    return hits[0].gear ??= build(hits[0]);
  };
}
