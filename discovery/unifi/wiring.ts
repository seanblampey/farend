// Works out how UniFi devices are plugged into each other, and everything that is somewhere past each of their ports.
import { isPrivateMac } from '../net/mac.ts';
import type { Client, Gear, GearPort, SiteAnswer } from './model.ts';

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
  /** Every hardware address past a port, near and far. */
  past: (g: Gear, port: number) => string[];
};

const spot = (g: Gear, port: number | null): string => `${g.mac} ${port}`;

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
    const ways = [said?.port, ...lists.filter((l) => l.parent === parent).map((l) => l.port), ...parent.ports.filter((p) => p.lldp && child.own.includes(p.lldp.mac)).map((p) => p.idx)];
    const lit = child.ports.filter((p) => p.up);
    return [{
      parent, parentPort: ways.find((i) => isUp(parent, i)) ?? null, child, radio: false,
      childPort: isUp(child, said?.from) ? said!.from : lit.length === 1 ? lit[0].idx : null,
    }];
  });

  const above = new Map(claimed.map((w) => [w.child, w.parent]));
  const goesRound = (g: Gear): boolean => { let at = above.get(g); for (let hops = 0; at && at !== g && hops < gear.length; hops++) at = above.get(at); return at === g; };
  // The port a device reaches the rest of the network by can't have another one behind it. When it seems to, or two seem to go through
  // each other, both are on a plain switch that passes on what they say about themselves.
  const found = claimed.filter((w) => !goesRound(w.child) && !isWayOut(w.parent, w.parentPort));

  const onPort = Map.groupBy(clients.filter((c) => !c.wifi && c.on?.port), (c) => { const g = byMac.get(c.on!.mac); return g ? spot(g, c.on!.port) : ''; });
  const onGear = Map.groupBy(clients.filter((c) => c.on), (c) => byMac.get(c.on!.mac));
  const sharing = Map.groupBy(found.filter((w) => !w.radio), (w) => (w.parentPort ? spot(w.parent, w.parentPort) : w));
  const clientsOn = (g: Gear, port: number): Client[] => (onPort.get(spot(g, port)) ?? []).filter((c) => !byMac.has(c.mac));

  const direct = (w: Omit<Wire, 'direct'>): boolean => {
    if (w.radio) return false;
    if (w.parentPort === null) return true; // nothing says otherwise
    if (sharing.get(spot(w.parent, w.parentPort))!.length > 1) return false;
    const { lldp } = w.parent.ports.find((p) => p.idx === w.parentPort)!;
    if (lldp && (lldp.mac ? !w.child.own.includes(lldp.mac) : lldp.name !== w.child.name)) return false; // someone else says they are on the other end
    // The console puts things on the last UniFi switch they pass, so anything still on this port gets here some other way: there is a plain switch
    // between them. That only goes for things that were never on Wi-Fi. Phones and laptops there use made-up addresses.
    return clientsOn(w.parent, w.parentPort).every((c) => c.wasOnWifi || isPrivateMac(c.mac));
  };
  const wires = found.map((w): Wire => ({ ...w, direct: direct(w) }));
  const ups = new Map(wires.map((w) => [w.child, w]));
  const downs = Map.groupBy(wires.filter((w) => w.parentPort), (w) => spot(w.parent, w.parentPort));
  const children = Map.groupBy(wires, (w) => w.parent);

  const reach = new Map<Gear, string[]>();
  /** A device, everything on it, and everything past the devices on it. */
  const allOn = (g: Gear): string[] => {
    const known = reach.get(g);
    if (known) return known;
    const all = [g.mac, ...(onGear.get(g) ?? []).map((c) => c.mac), ...(children.get(g) ?? []).flatMap((w) => allOn(w.child))];
    reach.set(g, all);
    return all;
  };

  return {
    up: (g) => ups.get(g) ?? null,
    down: (g, port) => downs.get(spot(g, port)) ?? [],
    clients: clientsOn,
    past: (g, port) => [...new Set([
      ...g.ports.find((p) => p.idx === port)?.heard ?? [], ...clientsOn(g, port).map((c) => c.mac),
      ...(downs.get(spot(g, port)) ?? []).flatMap((w) => allOn(w.child)),
    ])].filter((mac) => !g.own.includes(mac)),
  };
}

const isUp = (g: Gear, idx: number | null | undefined): boolean => g.ports.some((p) => p.idx === idx && p.up);
const isWayOut = (g: Gear, idx: number | null): boolean => { const own = g.uplink && !g.uplink.radio && g.ports.find((p) => p.idx === g.uplink!.from); return !!own && together(g, own).some((p) => p.idx === idx); };

/** The ports that work as one with this one, itself included. */
export const together = (g: Gear, port: GearPort): GearPort[] => { const first = port.group ?? port.idx; return g.ports.filter((p) => (p.group ?? p.idx) === first); };

/** Worth showing port by port: anything made for plugging things into, and access points that have something plugged into them. */
export function hasPorts(g: Gear, wiring: Wiring): boolean {
  const madeForIt = ['switch', 'router', 'firewall', 'modem'].includes(g.kind);
  return g.ports.length > (madeForIt ? 0 : 2) || g.ports.some((p) => wiring.down(g, p.idx).length || wiring.clients(g, p.idx).length);
}
