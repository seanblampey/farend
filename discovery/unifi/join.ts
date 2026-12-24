// Puts together what the two halves of a console's API said about the same things. The older half usually says more.
import { findModel } from '../../shared/library/index.ts';
import { type Client, type Gear, type GearPort, MOST, type SiteAnswer, type Uplink } from './model.ts';

/** Pairs up two lists. Whatever only one of them has is kept as it is. */
function pairUp<T, K>(official: T[], classic: T[], key: (x: T) => K, join: (o: T, c: T) => T): T[] {
  const left = new Map(official.map((o) => [key(o), o]));
  const both = classic.map((c) => { const o = left.get(key(c)); left.delete(key(c)); return o ? join(o, c) : c; });
  return [...both, ...left.values()];
}

/** The library knowing it is best, then something that reads like a name rather than a code. */
const howClear = (g: Gear): number => (findModel('Ubiquiti', g.model) ? 2 : /[a-z -]/.test(g.model) ? 1 : 0);

const joinPorts = (o: GearPort, c: GearPort): GearPort => ({
  ...c, kind: o.kind, speed: c.speed ?? o.speed, maxSpeed: o.maxSpeed ?? c.maxSpeed, group: c.group ?? o.group,
  poe: o.poe === 'none' ? c.poe : o.poe, watts: c.poe === 'none' ? o.watts : c.watts,
});

/** The official half knows which device is upstream, but never by which port. */
const joinUplinks = (o: Uplink | null, c: Uplink | null): Uplink | null => (o && !c?.to ? { ...o, from: c?.from ?? o.from } : c);

const joinGear = (o: Gear, c: Gear): Gear => {
  const { model, kind } = howClear(o) > howClear(c) ? o : c;
  return {
    ...c, own: [...new Set([...c.own, ...o.own])], ip: c.ip || o.ip, name: c.name || o.name, model, kind, firmware: o.firmware || c.firmware,
    ports: pairUp(o.ports, c.ports, (p) => p.idx, joinPorts).slice(0, MOST.ports).sort((a, b) => a.idx - b.idx), uplink: joinUplinks(o.uplink, c.uplink),
  };
};

const joinClients = (o: Client, c: Client): Client => ({ ...c, ip: c.ip || o.ip, name: c.name || o.name, on: c.on ?? o.on });

export function joinSite(official: SiteAnswer | null, classic: SiteAnswer | null): SiteAnswer {
  let room = MOST.portsInAll;
  const gear = pairUp(official?.gear ?? [], classic?.gear ?? [], (g) => g.mac, joinGear).slice(0, MOST.gear);
  return {
    gear: gear.map((g) => { const ports = g.ports.slice(0, room); room -= ports.length; return { ...g, ports }; }),
    clients: pairUp(official?.clients ?? [], classic?.clients ?? [], (c) => c.mac, joinClients).slice(0, MOST.clients),
  };
}
