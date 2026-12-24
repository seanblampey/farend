// Works out how UniFi devices are plugged into each other, and everything that is somewhere past each of their ports.
import { isPrivateMac } from '../net/mac.ts';
import { type Client, type Gear, type GearPort, MOST, type SiteAnswer } from './model.ts';

export type Wire = {
  parent: Gear; parentPort: number | null; child: Gear; childPort: number | null; radio: boolean;
  /** Nothing else is on this cable, so the two really are plugged into each other. */
  direct: boolean;
};

export type Wiring = {
  /** Null for a device that isn't plugged into another UniFi one, as far as the console knows. */
  up: (g: Gear) => Wire | null;
  /** What is plugged into a port, when it is another UniFi device. */
  down: (g: Gear, port: number) => Wire[];
  /** Things the console puts on this port itself. */
  clients: (g: Gear, port: number) => Client[];
  /** Every hardware address past a port, near and far, or as many of the nearest as are worth keeping. */
  past: (g: Gear, port: number) => string[];
};

/** What is asked about one device over and over. */
type Index = { own: Set<string>; ports: Map<number, GearPort>; groups: Map<number, GearPort[]>; /** Its ports, by who announces themselves there. */ heardOn: Map<string, number[]> };
const groupOf = (p: GearPort): number => p.group ?? p.idx;
const indexes = new WeakMap<Gear, Index>();
function look(g: Gear): Index {
  const had = indexes.get(g);
  if (had) return had;
  const heardOn = Map.groupBy(g.ports.filter((p) => p.lldp?.mac), (p) => p.lldp!.mac);
  const made: Index = { own: new Set(g.own), ports: new Map(g.ports.map((p) => [p.idx, p])), groups: Map.groupBy(g.ports, groupOf), heardOn: new Map([...heardOn].map(([mac, ports]) => [mac, ports.map((p) => p.idx)])) };
  indexes.set(g, made);
  return made;
}
export const portAt = (g: Gear, idx: number | null | undefined): GearPort | undefined => look(g).ports.get(idx ?? -1);
export const isOwn = (g: Gear, mac: string): boolean => look(g).own.has(mac);

const spot = (g: Gear, port: number | null): string => `${g.mac} ${port}`;

/** Devices that go through each other in a ring, going by which one each says it goes through. */
function ringsIn(above: Map<Gear, Gear>): Set<Gear> {
  const [rings, seen] = [new Set<Gear>(), new Set<Gear>()];
  for (const start of above.keys()) {
    const way = new Set<Gear>();
    let at: Gear | undefined = start;
    for (; at && !seen.has(at); at = above.get(at)) { seen.add(at); way.add(at); }
    if (at && way.has(at)) for (; at && !rings.has(at); at = above.get(at)) rings.add(at);
  }
  return rings;
}

export function wiringOf({ gear, clients }: SiteAnswer): Wiring {
  const byMac = new Map(gear.flatMap((g) => g.own.map((mac) => [mac, g] as const)));
  const listed = Map.groupBy(gear.filter((g) => g.online).flatMap((parent) => parent.below.map((b) => ({ parent, port: b.port, child: byMac.get(b.mac) }))), (x) => x.child);

  const claimed = gear.flatMap((child): Omit<Wire, 'direct'>[] => {
    if (!child.online) return [];
    const said = child.uplink;
    const lists = listed.get(child) ?? [];
    const parent = said?.to ? byMac.get(said.to) : new Set(lists.map((l) => l.parent)).size === 1 ? lists[0].parent : undefined;
    if (!parent?.online || parent === child) return [];
    if (said?.radio) return [{ parent, parentPort: null, child, childPort: null, radio: true }];
    const announced = child.own.flatMap((mac) => look(parent).heardOn.get(mac) ?? []).sort((a, b) => a - b);
    const ways = [said?.port, ...lists.filter((l) => l.parent === parent).map((l) => l.port), ...announced];
    const lit = child.ports.filter((p) => p.up);
    return [{
      parent, parentPort: ways.find((i) => portAt(parent, i)?.up) ?? null, child, radio: false,
      childPort: portAt(child, said?.from)?.up ? said!.from : lit.length === 1 ? lit[0].idx : null,
    }];
  });

  const rings = ringsIn(new Map(claimed.map((w) => [w.child, w.parent])));
  // The port a device reaches the rest of the network by can't have another one behind it. When it seems to, or two seem to go through
  // each other, both are on a plain switch that passes on what they say about themselves.
  const found = claimed.filter((w) => !rings.has(w.child) && !isWayOut(w.parent, w.parentPort));

  const onPort = Map.groupBy(clients.filter((c) => !c.wifi && c.on?.port), (c) => { const g = byMac.get(c.on!.mac); return g ? spot(g, c.on!.port) : ''; });
  const onGear = Map.groupBy(clients.filter((c) => c.on), (c) => byMac.get(c.on!.mac));
  const sharing = Map.groupBy(found.filter((w) => !w.radio), (w) => (w.parentPort ? spot(w.parent, w.parentPort) : w));
  const clientsOn = (g: Gear, port: number): Client[] => (onPort.get(spot(g, port)) ?? []).filter((c) => !byMac.has(c.mac));

  const direct = (w: Omit<Wire, 'direct'>): boolean => {
    if (w.radio) return false;
    if (w.parentPort === null) return true; // nothing says otherwise
    if (sharing.get(spot(w.parent, w.parentPort))!.length > 1) return false;
    const { lldp } = portAt(w.parent, w.parentPort)!;
    if (lldp && (lldp.mac ? !isOwn(w.child, lldp.mac) : lldp.name !== w.child.name)) return false; // someone else says they are on the other end
    // The console puts things on the last UniFi switch they pass, so anything still on this port gets here some other way: there is a plain switch
    // between them. That only goes for things that were never on Wi-Fi. Phones and laptops there use made-up addresses.
    return clientsOn(w.parent, w.parentPort).every((c) => c.wasOnWifi || isPrivateMac(c.mac));
  };
  const wires = found.map((w): Wire => ({ ...w, direct: direct(w) }));
  const ups = new Map(wires.map((w) => [w.child, w]));
  const downs = Map.groupBy(wires.filter((w) => w.parentPort), (w) => spot(w.parent, w.parentPort));
  const children = Map.groupBy(wires, (w) => w.parent);

  /** Everything past a port, the nearest first: what is on it, then each device there with everything on that, and so on. */
  function* everythingPast(g: Gear, port: number): Generator<string> {
    yield* portAt(g, port)?.heard ?? [];
    for (const c of clientsOn(g, port)) yield c.mac;
    const next = (downs.get(spot(g, port)) ?? []).map((w) => w.child).reverse();
    for (let at = next.pop(); at; at = next.pop()) {
      yield at.mac;
      for (const c of onGear.get(at) ?? []) yield c.mac;
      for (const w of (children.get(at) ?? []).toReversed()) next.push(w.child);
    }
  }
  let room = MOST.heardInAll;
  const known = new Map<string, string[]>();
  const past = (g: Gear, port: number): string[] => {
    const had = known.get(spot(g, port));
    if (had) return had;
    const all = new Set<string>();
    if (room) for (const mac of everythingPast(g, port)) {
      if (!isOwn(g, mac)) all.add(mac);
      if (all.size === Math.min(room, MOST.heard)) break;
    }
    const list = [...all];
    room -= list.length;
    known.set(spot(g, port), list);
    return list;
  };

  return { up: (g) => ups.get(g) ?? null, down: (g, port) => downs.get(spot(g, port)) ?? [], clients: clientsOn, past };
}

const isWayOut = (g: Gear, idx: number | null): boolean => {
  const [own, other] = [g.uplink && !g.uplink.radio && portAt(g, g.uplink.from), portAt(g, idx)];
  return !!own && !!other && groupOf(own) === groupOf(other);
};

/** The ports that work as one with this one, itself included. */
export const together = (g: Gear, port: GearPort): GearPort[] => look(g).groups.get(groupOf(port)) ?? [port];

/** Worth showing port by port: anything made for plugging things into, and access points that have something plugged into them. */
export function hasPorts(g: Gear, wiring: Wiring): boolean {
  const madeForIt = ['switch', 'router', 'firewall', 'modem'].includes(g.kind);
  return g.ports.length > (madeForIt ? 0 : 2) || g.ports.some((p) => wiring.down(g, p.idx).length || wiring.clients(g, p.idx).length);
}
