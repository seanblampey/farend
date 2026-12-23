// Random networks, and the tables that real switches and a real UniFi console would have for them. The answers are
// known, so what topology.ts makes of the tables can be marked against what is really plugged in where.
import { readPortName } from '../../shared/live/port-names.ts';
import type { DeviceKind, Host, SeenLink, SwitchPort, SwitchView } from '../../shared/schema.ts';
import { makeHost } from '../../discovery/hosts.ts';
import { type Heard, onlyNeighbour } from '../../discovery/snmp/neighbours.ts';
import { workOutLinks } from '../../discovery/topology.ts';
import type { Client, Gear, GearPort, SiteAnswer } from '../../discovery/unifi/model.ts';
import { viewsOf } from '../../discovery/unifi/views.ts';

const AT = '2026-12-01T01:00:00.000Z';

/** The same rolls every time for the same seed. */
function dice(seed: number) {
  let a = seed;
  const roll = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    chance: (p: number): boolean => roll() < p,
    upTo: (n: number): number => Math.floor(roll() * n),
    pick: <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)],
    /** Picks a key, more often the bigger its share. */
    share: <K extends string>(of: Partial<Record<K, number>>): K => {
      const all = Object.entries(of) as [K, number][];
      let left = roll() * all.reduce((n, [, x]) => n + x, 0);
      return (all.find(([, x]) => (left -= x) < 0) ?? all[0])[0];
    },
  };
}
type Dice = ReturnType<typeof dice>;

type What = 'asked' | 'managed' | 'plain' | 'gateway' | 'computer' | 'server' | 'virtual' | 'storage' | 'printer' | 'camera' | 'till' | 'phone' | 'access-point' | 'wifi';
type Thing = {
  what: What; mac: string; kind: DeviceKind; name: string; ip: string;
  /** Looked after by the UniFi console. */
  unifi: boolean;
  /** What it is plugged into, on the way to the top of the tree, and the ports at both ends of that cable. None for things on Wi-Fi. */
  up: Thing | null; ownPorts: number[]; upPorts: number[]; kids: Thing[];
  nextPort: number;
  /** Never says a word, so nobody knows it is there. */
  silent: boolean;
  /** Everybody hears it, as they do most things that look for printers, televisions and each other. */
  loud: boolean;
  /** Announces itself with LLDP, and for a switch, listens for others. */
  announces: boolean;
  /** Hands other people's announcements on, as many plain switches do. */
  passesOn: boolean;
  /** Gets its power down the cable. */
  isPowered: boolean;
  /** Which make's way of naming ports it uses. */
  style: number;
};
/** A spare cable between two switches that is not carrying anything, to stop traffic going round in circles. */
type Spare = { a: Thing; aPort: number; b: Thing; bPort: number };
type Net = { things: Thing[]; root: Thing; scanner: Thing; gateway: Thing; spares: Spare[] };

const KIND: Record<What, DeviceKind> = {
  asked: 'switch', managed: 'switch', plain: 'switch', gateway: 'firewall', computer: 'computer', server: 'server', virtual: 'server', storage: 'storage',
  printer: 'printer', camera: 'camera', till: 'till', phone: 'phone', 'access-point': 'access-point', wifi: 'mobile',
};
const LOUD: Record<What, number> = {
  asked: 0.3, managed: 0.4, plain: 0, gateway: 1, computer: 0.7, server: 0.5, virtual: 0.4, storage: 0.7, printer: 0.7, camera: 0.3, till: 0.5, phone: 0.5, 'access-point': 1, wifi: 0.5,
};
const ON_A_SWITCH: Partial<Record<What, number>> = { asked: 10, managed: 4, plain: 6, computer: 24, server: 6, storage: 3, printer: 6, camera: 8, till: 4, phone: 10, 'access-point': 8 };
/** Tells us what it hears on each of its ports. */
const tells = (t: Thing): boolean => t.what === 'asked' || (t.what === 'gateway' && t.unifi);
const joins = (t: Thing): boolean => tells(t) || t.what === 'managed' || t.what === 'plain';

/**
 * Made-up hardware addresses. The range set aside for examples only has room for 256 devices, so bigger networks carry on
 * into the rest of the same block. It belongs to the internet's number keepers and is in no real device.
 */
const hex = (n: number): string => n.toString(16).padStart(2, '0');
export const madeUp = (n: number): string => (n < 256 ? `00:00:5e:00:53:${hex(n)}` : `00:00:5e:${hex(0x80 + (n >> 16))}:${hex((n >> 8) & 255)}:${hex(n & 255)}`);

function growNetwork(d: Dice, size: number): Net {
  const things: Thing[] = [];
  /** A UniFi console looks after nothing, only some of it, or everything from the gateway down. */
  const console = d.share({ nothing: 60, some: 20, all: 20 });
  const isUnifi = (what: What): boolean => (what === 'asked' && (console === 'all' || (console === 'some' && d.chance(0.4)))) || (what === 'access-point' && console !== 'nothing' && d.chance(0.8));
  const add = (what: What, up: Thing | null, unifi = isUnifi(what)): Thing => {
    const n = things.length + 1;
    const isPrivate = what === 'wifi' && d.chance(0.65);
    const announces = unifi || (['asked', 'managed', 'access-point', 'phone'].includes(what) ? d.chance(0.6) : what === 'server' && d.chance(0.2));
    const t: Thing = {
      what, unifi, name: `${what} ${n}`, ip: `10.20.${n >> 8}.${n & 255}`, up, ownPorts: [], upPorts: [], kids: [], nextPort: 1, style: unifi ? 4 : d.upTo(4),
      mac: what === 'plain' ? '' : what === 'virtual' ? madeUp(n).replace(/^00:00:5e/, '52:54:00') : isPrivate ? madeUp(n).replace(/^00/, d.pick(['02', '5a', 'be'])) : madeUp(n),
      // Now and then a scan can't tell what something is. Whatever announces itself says so.
      kind: (!announces || what === 'server') && what !== 'asked' && d.chance(what === 'virtual' ? 0.6 : 0.15) ? 'other' : what === 'wifi' && !isPrivate ? d.pick(['tv', 'laptop', 'iot', 'speaker', 'printer'] as const) : KIND[what],
      silent: what === 'plain' || (['computer', 'printer', 'camera', 'till', 'wifi'].includes(what) && d.chance(0.04)),
      loud: d.chance(LOUD[what]), announces, passesOn: what === 'plain' ? d.chance(0.4) : what === 'asked' && !announces && d.chance(0.2),
      isPowered: ['phone', 'camera', 'access-point'].includes(what) && d.chance(0.7),
    };
    things.push(t);
    up?.kids.push(t);
    if (up && up.what !== 'access-point') {
      const cables = tells(t) && tells(up) && d.chance(0.25) ? 2 : 1; // two working as one
      for (let i = 0; i < cables; i++) { t.ownPorts.push(t.nextPort++); t.upPorts.push(up.nextPort++); }
    }
    return t;
  };

  const root = console === 'all' ? add('gateway', null, true) : add(d.share({ asked: 65, managed: 15, plain: 20 }), null);
  if (console === 'all') add('asked', root); // a small gateway soon runs out of ports
  while (things.length < size) add(d.share(ON_A_SWITCH), d.pick(things.filter((t) => joins(t) && t.kids.length < (t.what === 'gateway' ? 4 : 40))));
  const gateway = console === 'all' ? root : add('gateway', d.pick(things.filter(joins)), false);
  for (const t of [...things]) {
    if (t.what === 'access-point' && t.kind === 'access-point' && d.chance(0.1)) add('access-point', t, t.unifi); // reaches the rest through the other one's Wi-Fi
    if (t.what === 'server' && d.chance(0.4)) for (let i = 1 + d.upTo(4); i > 0; i--) add('virtual', t);
    if (t.what === 'phone' && d.chance(0.6)) add('computer', t).silent = false;
  }
  for (const t of things.filter((x) => x.what === 'access-point')) for (let i = d.upTo(9); i > 0; i--) add('wifi', t);
  // The one thing nobody could tell from a cable is a plain switch with only two things talking on it, so give each at least three.
  const isHeard = (t: Thing): boolean => !t.silent || t.kids.some(isHeard);
  for (const t of things.filter((x) => x.what === 'plain').reverse()) while (t.kids.filter(isHeard).length + Number(t !== root) < 3) add('computer', t).silent = false;
  if (!things.some((t) => t.what === 'computer' && !t.silent)) add('computer', things.find(joins)!).silent = false;

  // Nor can anyone tell when a plain switch passes on what one thing on it says, so that it seems to be on the end of the cable itself.
  // A console can, when both are its own.
  for (const sw of things.filter((t) => tells(t) && t.announces)) for (const next of [...sw.kids, ...(sw.up ? [sw.up] : [])]) {
    const [first, ...rest] = next.what === 'plain' ? announcers(sw, next, 0) : [];
    if (first && !rest.length && !(sw.unifi && first.by.unifi)) next.passesOn = false;
  }

  const asked = things.filter((t) => t.what === 'asked');
  const spares: Spare[] = [];
  for (let i = Math.floor(asked.length / 5); i > 0; i--) {
    const [a, b] = [d.pick(asked), d.pick(asked)];
    if (a !== b) spares.push({ a, aPort: a.nextPort++, b, bPort: b.nextPort++ });
  }
  return { things, root, gateway, spares, scanner: d.pick(things.filter((t) => t.what === 'computer' && !t.silent)) };
}

const upTo = (t: Thing | null): Thing[] => { const all: Thing[] = []; for (let x = t; x; x = x.up) all.push(x); return all; };

/** Everything a message goes through on its way, both ends included. */
function route(from: Thing, to: Thing): Thing[] {
  const [a, b] = [upTo(from), upTo(to)];
  const meet = a.find((x) => b.includes(x))!;
  return [...a.slice(0, a.indexOf(meet) + 1), ...b.slice(0, b.indexOf(meet)).reverse()];
}

/** What each switch that answers has heard: the address, and the thing next to the switch that it came in through. */
type Tables = Map<Thing, Map<string, Thing>>;
function talk(net: Net, d: Dice, lost: number): Tables {
  const tables: Tables = new Map(net.things.filter(tells).map((t) => [t, new Map<string, Thing>()]));
  const say = (from: Thing, to: Thing): void => {
    const path = route(from, to);
    path.forEach((t, i) => { if (i) tables.get(t)?.set(from.mac, path[i - 1]); });
  };
  const shout = (from: Thing): void => {
    for (const [sw, table] of tables) if (sw !== from) table.set(from.mac, route(from, sw).at(-2)!);
  };
  const talkers = net.things.filter((t) => !t.silent && t.mac);
  shout(net.scanner);
  for (const t of talkers) {
    if (t.loud) shout(t);
    if (t !== net.scanner) { say(t, net.scanner); say(net.scanner, t); }
    if (t !== net.gateway && (t.what === 'phone' || d.chance(0.95))) { say(t, net.gateway); say(net.gateway, t); }
    for (let i = d.upTo(3); i > 0; i--) { const friend = d.pick(talkers); if (friend !== t) { say(t, friend); say(friend, t); } }
  }
  if (lost) for (const table of tables.values()) for (const mac of [...table.keys()]) if (d.chance(lost)) table.delete(mac);
  return tables;
}

/** The same port goes by different names on different makes, and often by a longer one in announcements. */
const SHORT = [(n: number) => `Port ${n}`, (n: number) => `Gi1/0/${n}`, (n: number) => `${n}`, (n: number) => `ge-0/0/${n}`, (n: number) => `Port ${n}`];
const LONG = [(n: number) => `0/${n}`, (n: number) => `GigabitEthernet1/0/${n}`, (n: number) => `Port ${n}`, (n: number) => `ge-0/0/${n}`, (n: number) => `Port ${n}`];

type Announced = Heard & { by: Thing };
const announce = (by: Thing, port: number): Announced =>
  ({ by, index: 0, kind: by.what === 'phone' ? 'phone' : null, neighbour: { source: 'lldp', name: by.name, port: LONG[by.style](port), mac: by.style ? by.mac : '', ip: by.ip, about: '' } });

/** Everyone whose announcements arrive on the cable from `from` to the thing next to it. */
function announcers(from: Thing, next: Thing, lane: number): Announced[] {
  if (next.announces) return [announce(next, next.up === from ? next.ownPorts[lane] : from.upPorts[lane])];
  return next.passesOn ? [...next.kids, ...(next.up ? [next.up] : [])].filter((x) => x !== from).flatMap((x) => announcers(next, x, 0)) : [];
}

type Cable = { next: Thing; ports: number[]; theirs: number[]; isSpare: boolean };
const cablesOn = (sw: Thing, net: Net): Cable[] => [
  ...sw.kids.map((k) => ({ next: k, ports: k.upPorts, theirs: k.ownPorts, isSpare: false })),
  ...(sw.up ? [{ next: sw.up, ports: sw.ownPorts, theirs: sw.upPorts, isSpare: false }] : []),
  ...net.spares.flatMap((s) => [s, { a: s.b, aPort: s.bPort, b: s.a, bPort: s.aPort }]).filter((s) => s.a === sw).map((s) => ({ next: s.b, ports: [s.aPort], theirs: [s.bPort], isSpare: true })),
];
/** Some makes say that a port is powering something, but not how many watts it takes. */
const given = (sw: Thing, { next }: Cable): number | null => (!next.isPowered ? 0 : sw.style === 3 ? null : 6.5);
const heardOn = (sw: Thing, { next, theirs, isSpare }: Cable, lane: number): Announced[] => (!isSpare ? announcers(sw, next, lane) : next.announces ? [announce(next, theirs[lane])] : []);
const keyOf = (t: Thing): string => t.mac.replaceAll(':', '-');

function snmpView(sw: Thing, net: Net, tables: Tables): SwitchView {
  const port = (n: number, more: Partial<SwitchPort> = {}): SwitchPort => ({
    index: 10_000 + n, name: SHORT[sw.style](n), alias: '', number: n, kind: 'rj45', up: true, enabled: true, speed: 1000, maxSpeed: 1000, watts: 0, poe: 'at', vlan: '', macs: [], neighbour: null, errors: 0, ...more,
  });
  const ports = cablesOn(sw, net).flatMap((c) => c.ports.map((n, lane) => port(n, {
    macs: c.isSpare ? [] : [...tables.get(sw)!].filter(([, via]) => via === c.next).map(([mac]) => mac),
    watts: given(sw, c), neighbour: (sw.announces && onlyNeighbour(heardOn(sw, c, lane))?.neighbour) || null,
  })));
  return { hostKey: keyOf(sw), name: sw.name, maker: '', model: '', serial: '', firmware: '', source: 'snmp', ports: [...ports, port(sw.nextPort + 1, { up: false, speed: null })] };
}

/** A console says which port of its own switches each thing is on, and where its own devices are plugged in, but nothing about the rest. */
function consoleSays(net: Net, tables: Tables, d: Dice): SiteAnswer {
  const portTo = (sw: Thing, next: Thing): number => cablesOn(sw, net).find((c) => c.next === next)!.ports[0];
  /** The first UniFi switch on the way to the internet, and the port that this comes in on. */
  const above = (t: Thing, test: (sw: Thing) => boolean): { mac: string; port: number } | null => {
    const path = route(t, net.gateway);
    const i = path.findIndex((x, n) => n > 0 && x.unifi && tells(x) && test(x));
    return i < 0 ? null : { mac: path[i].mac, port: portTo(path[i], path[i - 1]) };
  };
  const socket = (idx: number, more: Partial<GearPort> = {}): GearPort =>
    ({ idx, number: idx, label: `Port ${idx}`, kind: 'rj45', up: true, enabled: true, speed: 1000, maxSpeed: 1000, poe: 'at', watts: 0, errors: 0, heard: [], lldp: null, group: null, ...more });
  const gear = net.things.filter((t) => t.unifi).map((t): Gear => {
    const isOnAir = t.up?.what === 'access-point';
    const at = above(t, () => true);
    const ports = cablesOn(t, net).flatMap((c) => c.ports.map((n, lane) => {
      const [first, ...rest] = heardOn(t, c, lane);
      return socket(n, { watts: given(t, c), lldp: first && !rest.length ? { mac: first.by.mac, name: first.by.name, port: first.neighbour.port } : null, group: c.ports.length > 1 ? c.ports[0] : null });
    }));
    return {
      mac: t.mac, own: [t.mac], ip: t.ip, name: t.name, model: '', firmware: '', serial: '', online: true, kind: t.what === 'gateway' ? 'router' : t.kind, below: [],
      ports: [...ports, ...(t.what === 'gateway' ? [socket(9, { label: 'WAN' })] : []), socket(t.nextPort + 10, { up: false })],
      uplink: isOnAir ? { to: t.up!.mac, port: null, from: null, radio: true } : { to: at?.mac ?? '', port: at?.port ?? null, from: t === net.gateway ? 9 : portTo(t, route(t, net.gateway)[1]), radio: false },
    };
  });
  const clients = net.things.filter((t) => !t.unifi && t.mac && !t.silent).flatMap((t): Client[] => {
    const wasOnWifi = t.what === 'wifi' && t.up!.unifi;
    const wifi = wasOnWifi && !d.chance(0.05); // some have just left, and count as wired for a while
    const on = wifi ? { mac: t.up!.mac, port: null } : above(t, (sw) => tables.get(sw)!.has(t.mac));
    return on ? [{ mac: t.mac, ip: t.ip, name: t.name, maker: '', on, wifi, wasOnWifi, network: '', vlan: null }] : [];
  });
  return { gear, clients };
}

function answersFrom(net: Net, d: Dice, lost = 0): { hosts: Host[]; switches: SwitchView[] } {
  const tables = talk(net, d, lost);
  const hosts = net.things.filter((t) => t.mac && !t.silent && (joins(t) || t.what === 'access-point' || !d.chance(0.03))).map((t) => makeHost({ mac: t.mac, ips: [t.ip], name: t.name, kind: t.kind }, AT));
  const switches = [...tables.keys()].filter((t) => !t.unifi).map((t) => snmpView(t, net, tables));
  const { found, hints } = viewsOf(consoleSays(net, tables, d), hosts, '');
  for (const { mac, ip, name, kind, wifiVia } of hints) {
    const known = hosts.find((h) => h.mac === mac);
    if (known) Object.assign(known, { wifiVia, kind: kind ?? known.kind }); else hosts.push(makeHost({ mac, ips: [ip], name, wifiVia, kind: net.things.find((t) => t.mac === mac)!.kind }, AT));
  }
  return { hosts, switches: [...switches, ...found.flatMap((f) => f.view ?? [])] };
}

/** What is really on the end of each port. */
const truth = (net: Net): Map<string, { far: Thing; port: number }> => new Map(net.things.filter(tells).flatMap((sw) =>
  cablesOn(sw, net).flatMap((c) => c.ports.map((n, lane) => [`${keyOf(sw)} ${sw.unifi ? n : 10_000 + n}`, { far: c.next, port: c.theirs[lane] }] as const))));

/** Guesses aside, what was said about a network, marked against what is really there. */
export type Score = {
  links: SeenLink[]; right: number; wrong: string[];
  /** Cables with something the scan knows about on the end, that we were not sure of. By what is on the end. */
  missed: { what: What; port: string }[];
  /** How many cables end at each sort of thing. */
  real: Partial<Record<What, number>>;
  guesses: number; goodGuesses: number;
  /** Things with only one cable that were put on two ports. */
  twice: string[];
};

/** Grows a network, asks what is plugged in where, and marks the answers. `lost` is the share of addresses the switches have forgotten. */
export function judge(seed: number, size: number, lost: number): Score {
  const d = dice(seed);
  const net = growNetwork(d, size);
  const { hosts, switches } = answersFrom(net, d, lost);
  const cables = truth(net);
  const score: Score = { links: workOutLinks(hosts, switches), right: 0, wrong: [], missed: [], real: {}, guesses: 0, goodGuesses: 0, twice: [] };
  const sure = new Set<string>();
  for (const l of score.links) {
    const spot = `${l.switchKey} ${l.portIndex}`;
    const there = cables.get(spot);
    const isIt = !!there && keyOf(there.far) === l.hostKey;
    if (l.confidence === 'guess') { score.guesses++; if (isIt) score.goodGuesses++; continue; }
    if (isIt && (!l.farPort || readPortName(l.farPort)!.n === there.port)) { score.right++; sure.add(spot); continue; }
    score.wrong.push(`seed ${seed}: ${spot} is ${there?.far.name ?? 'the internet'}, not ${l.hostKey} ${l.farPort} (${l.confidence}: ${l.because})`);
  }
  const known = new Set(hosts.map((h) => h.mac));
  for (const [spot, { far }] of cables) {
    if (!known.has(far.mac)) continue;
    score.real[far.what] = (score.real[far.what] ?? 0) + 1;
    if (!sure.has(spot)) score.missed.push({ what: far.what, port: `seed ${seed}: ${spot}` });
  }
  const hasMany = new Set(net.things.filter((t) => joins(t) || t.what === 'gateway').map(keyOf));
  for (const [host, links] of Map.groupBy(score.links, (l) => l.hostKey)) if (links.length > 1 && !hasMany.has(host)) score.twice.push(`seed ${seed}: ${host}`);
  return score;
}
