// Takes whatever is in a device's ports along when its equipment type changes, so a stand-in can become the exact model
// once someone knows it. Cables keep their printed numbers. Where the two count their sockets differently, as in
// 'SFP+ 1' on one and '49' on the other, they keep their place in the row instead.
import { portsOf, type PortInfo } from './faceplate.ts';
import { endKey, lookup, templateOf } from './lookup.ts';
import { EMPTY_NOTE, makeGroup } from './make.ts';
import type { Cable, CableEnd, Device, Op, Site, Template } from './schema.ts';
import { count, takesPower } from './words.ts';

export type Moves = {
  /** From a port's id on the old type to its id on the new one. */
  to: Map<string, string>;
  /** Ports with a cable in them that the new type has nothing for. */
  lost: PortInfo[];
};

const cablesOf = (site: Site, d: Device): Cable[] => lookup(site).cablesOf.get(d.id) ?? [];
const portsWithCables = (site: Site, d: Device): Set<string> =>
  new Set(cablesOf(site, d).flatMap((c) => [c.a, c.b].flatMap((e) => (e.type === 'port' && e.deviceId === d.id ? e.portId : []))));

/* ---------------------------------------------------------------- which socket takes the place of which */

/** The number printed on it. HA 1 and Stack 1 are for something else than port 1 is. */
const number = (p: PortInfo): string | undefined => (/^(ha|stack)/i.test(p.label) ? undefined : p.label.match(/\d+/)?.[0]);
const plain = (p: PortInfo): string => p.label.toLowerCase().replace(/[\s_-]/g, '');

type Side = 'in' | 'out' | 'manage';
/** LAN 1 and WAN 1 are different sockets, however they are numbered. */
const sideOf = (p: PortInfo): Side => (p.group.role === 'management' ? 'manage' : p.group.role === 'wan' || /wan|internet/i.test(p.label) ? 'out' : 'in');

/** Sockets in the order people count them. Some makers print 4 3 2 1 from the left. */
const inOrder = (t: Template, wanted: (p: PortInfo) => boolean): PortInfo[] => t.groups.flatMap((g) =>
  [...portsOf(t).values()].filter((p) => p.group === g && wanted(p)).sort((a, b) => Number(number(a) ?? 0) - Number(number(b) ?? 0)));

/** What fits in it. Power comes in by a mains lead on one model and a plug pack on the next, and it is the same lead to whoever wrote it down. */
const shape = (p: PortInfo): string => (takesPower(p.kind) ? 'power' : p.kind);

type Way = (u: PortInfo) => PortInfo | undefined;
const byNumber = (now: PortInfo[]): Way => (u) => now.find((p) => plain(p) === plain(u)) ?? now.find((p) => number(p) && number(p) === number(u));
/** Gear with a single socket gets its network through it, so on something with more it is the one that feeds the rest. */
const byPlace = (was: PortInfo[], now: PortInfo[]): Way => (u) =>
  (was.length === 1 && now.find((p) => p.group.role === 'uplink' || /\bin$/i.test(p.label))) || now[was.findIndex((p) => p.id === u.id)];
/** The other way around, one cable goes in the one socket there is, whichever it was in before. */
const byBeingAlone = (plugged: PortInfo[], now: PortInfo[]): Way => (u) => (plugged.length === 1 && now.length === 1 && plugged[0].id === u.id ? now[0] : undefined);

/** Sockets that stand in for each other: the same shape, on the same side. Gear without a socket for the internet has one row for both. */
function lots(used: PortInfo[], t: Template): ((p: PortInfo) => boolean)[] {
  return [...new Set(used.map(shape))].flatMap((of) => {
    const there = new Set([...portsOf(t).values()].filter((p) => shape(p) === of).map(sideOf));
    const one = used.some((p) => shape(p) === of && sideOf(p) !== 'manage' && !there.has(sideOf(p)));
    const row = (p: PortInfo): string => (one && sideOf(p) !== 'manage' ? 'both' : sideOf(p));
    return [...new Set(used.filter((p) => shape(p) === of).map(row))].map((r) => (p: PortInfo) => shape(p) === of && row(p) === r);
  });
}

const SPARE = makeGroup({ id: 'moving', kind: 'rj45', count: 96 });
const spare = (n: number): string => `${SPARE.id}-${n}`;

/** Where everything in or on this device's ports goes when it becomes another type. */
export function movesTo(site: Site, d: Device, t: Template): Moves {
  const was = templateOf(site, d);
  const info = (ids: Iterable<string>): PortInfo[] => [...ids].flatMap((id) => portsOf(was).get(id) ?? []);
  const plugged = portsWithCables(site, d);
  // Cables come first, so a note or a photo never takes the place of one.
  const used = info(new Set([...plugged, ...Object.keys(d.ports), ...site.photos.flatMap((p) => (p.on.type === 'port' && p.on.deviceId === d.id ? p.on.portId : []))]));
  const to = new Map<string, string>();
  for (const lot of lots(used, t)) {
    const [from, onto] = [inOrder(was, lot), inOrder(t, lot)];
    // The whole row goes by number or the whole row goes by place: a mixture would put cables in each other's way.
    const here = used.filter(lot);
    const ways = [byNumber(onto), byPlace(from, onto), byBeingAlone(here.filter((u) => plugged.has(u.id)), onto)].map((way) => {
      const found = new Map<string, string>();
      for (const u of here) { const p = way(u); if (p && ![...found.values()].includes(p.id)) found.set(u.id, p.id); }
      return { found, score: found.size + 1000 * [...found.keys()].filter((id) => plugged.has(id)).length };
    });
    ways.reduce((a, b) => (b.score > a.score ? b : a)).found.forEach((id, u) => to.set(u, id));
  }
  return { to, lost: info(plugged).filter((p) => !to.has(p.id)) };
}

/* ---------------------------------------------------------------- moving them */

/** The new type with the old one's sockets as well, so cables can cross over one at a time. It is only there in the middle of the change. */
function between(was: Template, now: Template): Template {
  const groups = new Map(now.groups.map((g) => [g.id, g]));
  for (const g of was.groups) { const same = groups.get(g.id); if (!same || same.count < g.count) groups.set(g.id, { ...(same ?? g), count: g.count }); }
  return { ...now, groups: [...groups.values(), SPARE] };
}

/** Moves cables in an order where every socket is empty by the time it is needed. */
function cableOps(site: Site, d: Device, to: Map<string, string>, parked: number): Op[] {
  const shift = (e: CableEnd, portId: (from: string) => string | undefined): CableEnd => {
    const next = e.type === 'port' && e.deviceId === d.id ? portId(e.portId) : undefined;
    return next && e.type === 'port' ? { ...e, portId: next } : e;
  };
  const keys = (...ends: CableEnd[]): string[] => ends.flatMap((e) => (e.type === 'port' ? endKey(e.deviceId, e.portId, e.side) : []));
  const waiting = cablesOf(site, d).map((c) => ({ c, a: shift(c.a, (p) => to.get(p)), b: shift(c.b, (p) => to.get(p)), down: false })).filter((w) => w.a !== w.c.a || w.b !== w.c.b);
  const ops: Op[] = [];
  const put = (c: Cable, a: CableEnd, b: CableEnd): Cable => {
    ops.push({ op: 'cable.update', id: c.id, patch: { ...(a !== c.a && { a }), ...(b !== c.b && { b }) } });
    return { ...c, a, b };
  };
  while (waiting.length) {
    const free = waiting.findIndex((w) => !waiting.some((o) => o !== w && keys(o.c.a, o.c.b).some((k) => keys(w.a, w.b).includes(k))));
    if (free >= 0) { const [w] = waiting.splice(free, 1); put(w.c, w.a, w.b); continue; }
    // Two cables that swap places: one has to be put down for a moment.
    const w = waiting.find((x) => !x.down)!;
    w.c = put(w.c, shift(w.c.a, () => spare(++parked)), shift(w.c.b, () => spare(++parked)));
    w.down = true;
  }
  return ops;
}

/**
 * Everything that has to change for the device to become the new type. `update` is the change to the device itself.
 * A cable with nowhere to go is left on a socket the new type doesn't have, so applyOps refuses the lot and says why.
 */
export function swapOps(site: Site, d: Device, t: Template, { to: found, lost }: Moves, update: Op): Op[] {
  const to = new Map([...[...found].filter(([from, id]) => from !== id), ...lost.map((p, i): [string, string] => [p.id, spare(i + 1)])]);
  if (!to.size) return [update];
  const onto = new Set(to.values());
  const notes = Object.entries(d.ports).filter(([from]) => to.has(from));
  return [
    { op: 'template.put', template: between(templateOf(site, d), t) }, update,
    ...cableOps(site, d, to, lost.length),
    ...notes.filter(([from]) => portsOf(t).has(from) && !onto.has(from)).map(([portId]): Op => ({ op: 'port.update', deviceId: d.id, portId, patch: EMPTY_NOTE })),
    ...notes.map(([from, patch]): Op => ({ op: 'port.update', deviceId: d.id, portId: to.get(from)!, patch })),
    ...site.photos.flatMap((p): Op[] => {
      const portId = p.on.type === 'port' && p.on.deviceId === d.id ? to.get(p.on.portId) : undefined;
      return portId ? [{ op: 'photo.update', id: p.id, patch: { on: { type: 'port', deviceId: d.id, portId } } }] : [];
    }),
    { op: 'template.put', template: t },
  ];
}

/** With one place for power there is no telling it apart from another, so nobody needs to hear what it is called. */
const onlyInlet = (t: Template, p: PortInfo): boolean => takesPower(p.kind) && [...portsOf(t).values()].every((x) => x.id === p.id || !takesPower(x.kind));

/** 'Its 25 cables come along. SFP+ 1 becomes 49.' Nothing when there are none, or when one of them can't. */
export function sayMoves(site: Site, d: Device, t: Template, { to, lost }: Moves): string {
  const cables = cablesOf(site, d).length;
  if (!cables || lost.length) return '';
  const plugged = portsWithCables(site, d);
  const old = templateOf(site, d);
  const renamed = [...portsOf(old).values()].flatMap((was) => {
    const now = plugged.has(was.id) ? portsOf(t).get(to.get(was.id) ?? '') : undefined;
    if (!now || plain(now) === plain(was) || (number(now) && number(now) === number(was)) || (onlyInlet(old, was) && onlyInlet(t, now))) return [];
    return [`${was.label} becomes ${now.label}`];
  });
  const come = cables === 1 ? 'Its cable comes along' : `Its ${count(cables, 'cable')} come along`;
  if (!renamed.length) return `${come}${cables === 1 ? '' : ', each in the same port'}.`;
  const rest = renamed.length - 2;
  return `${come}. ${rest > 0 ? `${renamed.slice(0, 2).join(', ')} and ${rest} more follow${rest === 1 ? 's' : ''} in order` : renamed.join(' and ')}.`;
}
