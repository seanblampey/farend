// Step 7 of a scan: from what every switch has learned, works out what is plugged into each port.
//
// A switch remembers which hardware addresses it has heard on each port. One address on a port means that device is on it.
// Many mean the port leads to another switch, an access point, or a phone with a computer behind it.
//
// To tell which port of one switch faces another, compare what both have heard. If the first hears two things on different
// ports it sits between them, so if the second hears them both on one port, that port faces the first.
//
// One thing can fool it, and nothing here can notice: a plain switch says nothing about itself, so with a single thing
// talking on it, it looks exactly like a cable.
import type { DeviceKind, Host, Neighbour, SeenLink, SwitchPort, SwitchView } from '../shared/schema.ts';
import { isGroupMac, isPrivateMac, sharedBy } from './net/mac.ts';
import { portFinder, shortName } from './snmp/neighbours.ts';

/** Something with ports that told us what it has heard. */
type Switch = {
  key: string; host: Host | undefined; mac: string; groups: Group[];
  /** Where it hears each address. Null when that is more than one place. */
  at: Map<string, Group | null>;
  /** Some of what it hears on every port. */
  sample: string[];
  /** Which way every other switch is. Null when we looked and couldn't tell. */
  toward: Map<Switch, Group | null>;
  /** A UniFi console lists what is past each port of a switch, but can say nothing about the side facing the rest of the network. */
  looksOneWay: boolean;
  /** That side, when it is clear which port it is. */
  outward: Group | null;
  /** Finds a port by what others call it. */
  portNamed: (name: string) => SwitchPort | undefined;
  /** It remembers who announced themselves. One that takes no notice of announcements hands them on instead. */
  hearsNames: boolean;
};
/** A port, or several that work as one. */
type Group = {
  sw: Switch; ports: SwitchPort[]; macs: Set<string>;
  /** The first few of those addresses: enough to compare with what another switch hears. */
  sample: string[];
  /** The switches we asked that are somewhere past here. */
  past: Set<Switch>;
};
type Claim = { group: Group; port: SwitchPort; host: Host; farPort: string; confidence: SeenLink['confidence']; because: string };

type Network = {
  switches: Switch[]; asked: Map<Host, Switch>; byMac: Map<string, Host>; byKey: Map<string, Host>;
  /** Everywhere each address is heard. */
  heardAt: Map<string, Group[]>;
  /** Who announced themselves on each port. Null for somebody we can't place. */
  said: Map<SwitchPort, Host | null>;
  /** The few switches that hear the most others. */
  middle: Switch[];
  /** How many more addresses to look up before giving up on comparing switches. Only an enormous network gets there. */
  patience: number;
};

export function workOutLinks(hosts: Host[], switches: SwitchView[]): SeenLink[] {
  const net = openNetwork(hosts, switches);
  findDirections(net);
  const groups = net.switches.flatMap((s) => s.groups);
  const claims = new Map<SwitchPort, Claim>();
  const put = (list: Claim[]): void => { for (const c of list) if (!claims.has(c.port)) claims.set(c.port, c); };

  // What devices say about themselves comes first, then what the tables show.
  for (const g of groups) for (const port of g.ports) put(announced(g, port, net));
  for (const c of [...claims.values()]) put(otherEnd(c, net));
  for (const g of groups) put(fromTables(g, net).filter((c) => !net.said.has(c.port)));

  return settle([...claims.values()], net).map(({ group, port, host, farPort, confidence, because }) =>
    ({ switchKey: group.sw.key, portIndex: port.index, hostKey: host.key, farPort: farPort.slice(0, 120), confidence, because: because.slice(0, 300) }));
}

/* ------------------------------------------------------------------ who is who */

function openNetwork(hosts: Host[], views: SwitchView[]): Network {
  const byKey = new Map(hosts.map((h) => [h.key, h]));
  const byMac = new Map(hosts.filter((h) => h.mac).map((h) => [h.mac, h]));
  // When two devices have had the same address, it belongs to the one that is there now.
  const byIp = new Map([...hosts].sort((a, b) => Number(a.online) - Number(b.online)).flatMap((h) => h.ips.map((ip) => [ip, h] as const)));
  const byName = new Map<string, Host | null>();
  for (const h of hosts) for (const name of new Set([h.name, ...h.names.map((n) => n.name)].map(shortName).filter(Boolean))) byName.set(name, byName.has(name) ? null : h);
  const who = (n: Neighbour): Host | null => byMac.get(n.mac) ?? byIp.get(n.ip) ?? (n.mac ? null : byName.get(shortName(n.name))) ?? null;

  const switches = views.map((v) => readSwitch(v, byKey.get(v.hostKey))).filter((s) => s.groups.some((g) => g.macs.size || g.ports.some((p) => p.neighbour)));
  const heardAt = new Map<string, Group[]>();
  for (const s of switches) for (const [mac, g] of s.at) if (g) { const list = heardAt.get(mac); if (list) list.push(g); else heardAt.set(mac, [g]); }
  return {
    switches, byKey, byMac, heardAt, middle: [], patience: 5_000_000,
    asked: new Map(switches.flatMap((s) => (s.host ? [[s.host, s] as const] : []))),
    said: new Map(switches.flatMap((s) => s.groups.flatMap((g) => g.ports.flatMap((p) => (p.neighbour ? [[p, who(p.neighbour)] as const] : []))))),
  };
}

function readSwitch(view: SwitchView, host: Host | undefined): Switch {
  const isUnifi = view.source === 'unifi';
  const sw: Switch = {
    key: view.hostKey, host, mac: host?.mac ?? '', groups: [], at: new Map(), sample: [], toward: new Map(),
    looksOneWay: isUnifi && !GATEWAYS.has(host?.kind ?? 'other') && view.ports.some((p) => p.up && !p.macs.length), outward: null, hearsNames: isUnifi || view.ports.some((p) => p.neighbour), portNamed: portFinder(view.ports.filter((p) => p.up)),
  };
  const known = new Map<string, Group>();
  for (const port of view.ports) {
    if (!port.up) continue;
    const macs = new Set(port.macs.filter((mac) => mac !== sw.mac && !isGroupMac(mac) && !sharedBy(mac)));
    // Ports that work as one have heard exactly the same things, or lead to the same device on the side a console says nothing about.
    const far = isUnifi ? port.neighbour?.mac : '';
    const alike = macs.size ? [...macs].sort().join() : far && `to ${far}`;
    const twin = alike ? known.get(alike) : undefined;
    if (twin) { twin.ports.push(port); continue; }
    const g: Group = { sw, ports: [port], macs, sample: [...macs].slice(0, 20), past: new Set() };
    sw.groups.push(g);
    if (alike) known.set(alike, g);
  }
  for (const g of sw.groups) for (const mac of g.macs) sw.at.set(mac, sw.at.has(mac) ? null : g);
  sw.sample = sw.groups.flatMap((g) => g.sample);
  if (sw.looksOneWay) {
    const blank = sw.groups.filter((g) => !g.macs.size);
    sw.outward = blank.find((g) => g.ports[0].neighbour?.source === 'unifi') ?? (blank.length === 1 ? blank[0] : null);
  }
  return sw;
}

/** Whether the rest of the network could be on this port, where the console says nothing about it. */
const isBlind = (g: Group): boolean => g.sw.looksOneWay && !g.macs.size && (g.sw.outward ?? g) === g;

/* ------------------------------------------------------------------ which way switches face each other */

/** In a big table a few odd ones are only things that moved, or were forgotten, while the switches were being asked. */
const few = (of: number, share = 0.05): number => (of >= 20 ? Math.floor(of * share) : 0);

function face(a: Switch, b: Switch, g: Group | null | undefined): void {
  if (!g || a === b || a.toward.get(b)) return;
  a.toward.set(b, g);
  g.past.add(b);
}

function findDirections(net: Network): void {
  const { switches, asked, said } = net;
  // Hearing another switch on a port settles it. So does its announcement, which often says which of its own ports it came from,
  // unless neither end hears anything: a spare cable between switches carries announcements but no traffic.
  for (const b of switches) for (const g of net.heardAt.get(b.mac) ?? []) face(g.sw, b, g);
  for (const a of switches) for (const g of a.groups) for (const p of g.ports) {
    const b = asked.get(said.get(p)!);
    const far = b && groupOf(b, b.portNamed(p.neighbour!.port));
    if (!b || (!g.macs.size && g !== a.outward && !far?.macs.has(a.mac))) continue;
    if (a.looksOneWay && !g.macs.size) a.outward ??= g;
    face(a, b, g);
    face(b, a, far);
  }
  // With one side known, what both have heard tells the other. The switches in the middle of the network hear the most others.
  const inOrder = [...switches].sort((a, b) => b.toward.size - a.toward.size);
  net.middle = inOrder.slice(0, 8);
  for (const a of inOrder) for (const [b, g] of [...a.toward]) if (g) way(b, a, net);
  // Where switches have a network of their own, they may not hear each other at all.
  for (const a of inOrder.filter((s) => !s.toward.size)) for (const b of switches) if (a !== b) way(a, b, net);

  // An announcement that came through another switch says nothing about this cable.
  for (const s of switches) for (const g of s.groups) for (const p of g.ports) { const host = said.get(p); if (host && isBeyond(g, host, net)) said.delete(p); }
}

/** The port of one switch that faces another. */
function way(a: Switch, b: Switch, net: Network): Group | null {
  const known = a.toward.get(b);
  if (known !== undefined) return known;
  // A third switch that hears them on different ports is between them, so both face each other the way they face it.
  const between = net.middle.find((c) => { const [x, y] = [c.toward.get(a), c.toward.get(b)]; return x && y && x !== y; });
  if (between) { face(a, b, a.toward.get(between)); face(b, a, b.toward.get(between)); }
  if (!a.toward.get(b)) compare(a, b, net);
  // Whatever a console doesn't list past a switch is on the side it says nothing about. A switch where only one port hears
  // anything isn't on the way to the rest of the network, so the console may just not know of it.
  for (const [x, y] of [[a, b], [b, a]]) if (y.toward.get(x) && !x.at.has(y.mac) && y.groups.filter((g) => g.macs.size).length > 1) face(x, y, x.outward);
  for (const [x, y] of [[a, b], [b, a]]) if (!x.toward.has(y)) x.toward.set(y, null);
  return a.toward.get(b) ?? null;
}

/**
 * Finds the ports two switches face each other with. Anything both have heard is past the facing port of at least one of
 * them, and usually only one pair of ports fits that for everything.
 */
function compare(a: Switch, b: Switch, net: Network): void {
  type Port = Group | null; // null stands for a port that has heard none of these
  const cells = new Map<Port, Map<Port, number>>();
  for (const { sample } of a.sample.length < b.sample.length ? [a, b] : [b, a]) {
    const [knownA, knownB] = [a.toward.get(b), b.toward.get(a)];
    if ((knownA && knownB) || net.patience < sample.length) return;
    net.patience -= sample.length;
    for (const mac of sample) {
      const ga = a.at.get(mac);
      const gb = ga && b.at.get(mac);
      if (!gb) continue;
      const row = cells.get(ga) ?? new Map<Port, number>();
      cells.set(ga, row.set(gb, (row.get(gb) ?? 0) + 1));
    }
    const [rows, cols] = [new Map<Port, number>([[null, 0]]), new Map<Port, number>([[null, 0]])];
    for (const [ga, row] of cells) for (const [gb, n] of row) { rows.set(ga, (rows.get(ga) ?? 0) + n); cols.set(gb, (cols.get(gb) ?? 0) + n); }
    const [total, most] = [[...rows.values()].reduce((x, y) => x + y), Math.max(...cols.values())];

    let least = few(total);
    let fits: [Port, Port][] = [];
    for (const ga of knownA ? [knownA] : rows.keys()) {
      const left = total - (rows.get(ga) ?? 0);
      if (left - most > least) continue;
      for (const gb of knownB ? [knownB] : cols.keys()) {
        const misfits = left - (cols.get(gb) ?? 0) + (cells.get(ga)?.get(gb) ?? 0);
        if (misfits < least) { least = misfits; fits = []; }
        if (misfits === least) fits.push([ga, gb]);
      }
    }
    if (new Set(fits.map(([ga]) => ga)).size === 1) face(a, b, fits[0][0]);
    if (new Set(fits.map(([, gb]) => gb)).size === 1) face(b, a, fits[0][1]);
  }
}

/** Whether a device is on the far side of a switch past this port, rather than on the cable itself. */
function isBeyond(g: Group, host: Host, net: Network): boolean {
  const itself = net.asked.get(host);
  for (const s of isBlind(g) ? net.switches : g.past) {
    if (s === itself || s === g.sw) continue;
    const [there, back] = [itself ? s.toward.get(itself) : s.at.get(host.mac), s.toward.get(g.sw)];
    if (there && back && there !== back) return true;
  }
  // On the cable itself, whatever it says would go past us or past the first switch along, so one of us would know it.
  const first = !itself && g.past.size ? nearest(g, net) : null;
  const back = first && way(first, g.sw, net);
  return !!back && !back.sw.hearsNames && !g.macs.has(host.mac) && !back.sw.at.has(host.mac) && !between(g, back, net).both;
}

/** The switch that all the others past a port are on the far side of, when there is one. */
function nearest(g: Group, net: Network): Switch | null {
  const all = [...g.past];
  let first = all.reduce((x, y) => (y.toward.size > x.toward.size ? y : x));
  const isBehindFirst = (s: Switch): boolean => { const [there, back] = [way(first, s, net), way(first, g.sw, net)]; return !!there && !!back && there !== back; };
  for (const s of all) if (s !== first && !isBehindFirst(s)) first = s;
  return all.every((s) => s === first || isBehindFirst(s)) ? first : null;
}

const groupOf = (sw: Switch, port: SwitchPort | undefined): Group | undefined => port && sw.groups.find((g) => g.ports.includes(port));

/* ------------------------------------------------------------------ what sort of thing was heard */

/** Virtual machines and containers. Their addresses begin the same way because the software that runs them makes them up. */
const VIRTUAL = /^(00:50:56|00:0c:29|00:05:69|00:15:5d|52:54:00|bc:24:11|00:16:3e|08:00:27|00:1c:42|02:42):/;
/** Not on anyone's Wi-Fi, nor plugged into the back of a desk phone. */
const OWN_CABLE = new Set<DeviceKind>(['router', 'firewall', 'switch', 'access-point', 'server', 'storage', 'recorder', 'ups', 'pdu', 'phone']);
/** Often get their power from the switch, down the same cable. */
const TAKES_POWER = new Set<DeviceKind>(['access-point', 'phone', 'camera']);
/** Never do. */
const HAS_PLUG = new Set<DeviceKind>(['computer', 'laptop', 'printer', 'tv', 'server', 'storage', 'recorder', 'ups', 'pdu']);
/** Only the internet is past these. */
const GATEWAYS = new Set<DeviceKind>(['router', 'firewall', 'modem']);
/** Several of its cables can end at switches we asked. */
const HAS_MANY = new Set<DeviceKind>(['switch', ...GATEWAYS]);
/** Join other devices to a port, the most likely first. */
const JOINS_OTHERS: Set<DeviceKind>[] = [new Set(['switch']), GATEWAYS, new Set(['access-point']), new Set(['phone'])];

type Heard = { mac: string; host: Host | undefined; sort: 'real' | 'virtual' | 'wireless' };

/** The access point whose cable this device's traffic goes down, or the device itself when it isn't known to be on Wi-Fi. */
function onCable(host: Host, net: Network): Host {
  let h = host;
  for (let hops = 0; h.wifiVia && hops < 8; hops++) h = net.byKey.get(h.wifiVia) ?? h; // one access point can reach the rest through another
  return h;
}

/** Everything heard on a port, apart from what is known to be on the Wi-Fi of something else there. */
const listen = (g: Group, net: Network): Heard[] => [...g.macs].flatMap((mac): Heard[] => {
  const host = net.byMac.get(mac);
  const cable = host && onCable(host, net);
  return cable && cable !== host && g.macs.has(cable.mac) ? [] : [{ mac, host, sort: sortOf(mac, host) }];
});

const sortOf = (mac: string, host: Host | undefined): Heard['sort'] => {
  if (host?.wifiVia || host?.kind === 'mobile') return 'wireless';
  return VIRTUAL.test(mac) ? 'virtual' : isPrivateMac(mac) ? 'wireless' : 'real'; // phones and laptops make up an address for each Wi-Fi network
};

const hasOwnCable = (h: Heard): boolean => !!h.host && OWN_CABLE.has(h.host.kind);
/** A PoE port with no watts given is powering something too: its switch just doesn't say how much. Idle ones are given as 0. */
const isPowering = (g: Group): boolean => g.ports.some((p) => p.poe !== 'none' && p.watts !== 0);
const portWords = (p: SwitchPort): string => (p.number !== null ? `port ${p.number}` : `port ${p.name.replace(/^port\s*/i, '')}`);
const called = (s: Switch): string => s.host?.name || s.host?.ips[0] || 'Another switch';

/** Things on the cable between two ports: heard by both ends coming from the other, or by one end when the other has never heard of them. */
function between(a: Group, b: Group, net: Network): { both: number; one: number } {
  // Things on Wi-Fi move about, so they prove nothing.
  const isSteady = (mac: string): boolean => sortOf(mac, net.byMac.get(mac)) !== 'wireless';
  const [small, large] = a.macs.size < b.macs.size ? [a, b] : [b, a];
  const both = [...small.macs].filter((mac) => large.sw.at.get(mac) === large && small.sw.at.get(mac) === small && isSteady(mac)).length;
  const unknown = (from: Group, { sw, macs }: Group): number => {
    if (sw.looksOneWay && macs.size) return 0; // things further up, which a console doesn't list
    const strange = [...from.macs].filter((mac) => mac !== sw.mac && !sw.at.has(mac) && isSteady(mac)).length;
    return strange && Math.max(0, strange - few([...from.macs].filter(isSteady).length, sw.looksOneWay ? 0.01 : 0.05));
  };
  return { both: Math.max(0, both - few(small.macs.size, 0.01)), one: unknown(a, b) + unknown(b, a) };
}

/* ------------------------------------------------------------------ what devices say about themselves */

function announced(group: Group, port: SwitchPort, net: Network): Claim[] {
  const host = net.said.get(port);
  if (!host) return [];
  const { source, port: farPort } = port.neighbour!;
  const claim = (confidence: Claim['confidence'], because: string): Claim[] => [{ group, port, host, farPort, confidence, because }];
  if (host === group.sw.host) return claim('certain', `The switch hears its own voice on ${portWords(port)}, so the cable comes back to it`);
  const heard = `The switch hears it announce itself on ${portWords(port)}`;
  switch (isOnTheEnd(group, host, port.neighbour!, net)) {
    case 'yes': return claim('certain', source === 'unifi' ? 'The UniFi console says these are plugged into each other' : heard);
    case 'probably': return claim('likely', `${heard}, so it should be what joins the other devices there to it`);
    default: return claim('guess', `${heard}, but other devices are on the same cable, so there may be a small switch in between`);
  }
}

/** Whether a device that announced itself is on the end of the cable. Not if something else is there too, and not because of it. */
function isOnTheEnd(g: Group, host: Host, { source, port }: Neighbour, net: Network): 'yes' | 'probably' | 'no' {
  const other = net.asked.get(host);
  if (other) {
    const far = groupOf(other, other.portNamed(port)) ?? way(other, g.sw, net);
    if (!far) return 'yes';
    // When both ends have the rest of the network on this side, it is in between.
    const blind = [g, far].filter(isBlind).length;
    if (blind === 2 && source !== 'unifi') return 'no';
    const { both, one } = between(g, far, net);
    return both || (blind && one) ? 'no' : 'yes';
  }
  if (HAS_MANY.has(host.kind)) return 'yes';
  if (isBlind(g) && source !== 'unifi' && host.kind !== 'other') return 'no'; // the rest of the network isn't past a phone
  if (isPowering(g) && TAKES_POWER.has(host.kind)) return 'yes';
  const others = listen(g, net).filter((h) => h.sort === 'real' && h.host !== host);
  const isAlone = !g.past.size && (host.kind === 'access-point' || others.length <= (host.kind === 'phone' ? 1 : 0)) && !others.some(hasOwnCable);
  if (isAlone) return 'yes';
  return host.kind === 'other' ? 'probably' : 'no'; // switches nearly always say that they are one
}

/** When one switch hears another announce itself, that settles it for both ends of the cable. */
function otherEnd({ group, port, host, farPort, confidence, because }: Claim, net: Network): Claim[] {
  const { sw } = group;
  const other = net.asked.get(host);
  if (confidence !== 'certain' || !sw.host || !other || other === sw) return [];
  const facing = sw.toward.get(other) === group ? other.toward.get(sw) : null;
  // Go by the name it gave its own port, unless what has been heard there says otherwise.
  const named = other.portNamed(farPort);
  const far = groupOf(other, named) ?? facing;
  const back = named ?? (far?.ports.length === 1 ? far.ports[0] : undefined);
  if (!far || !back || (far !== facing && far.macs.size) || net.said.has(back)) return [];
  return [{ group: far, port: back, host: sw.host, farPort: port.name, confidence, because: port.neighbour!.source === 'unifi' ? because : `${called(sw)} hears this switch announce itself on its ${portWords(port)}` }];
}

/* ------------------------------------------------------------------ what the tables show */

function fromTables(g: Group, net: Network): Claim[] {
  if (g.past.size) return towardSwitches(g, net);
  const claims = onTheEdge(g, net);
  if (claims[0]?.confidence !== 'likely') return claims;
  const { host } = claims[0];
  // Every other switch should hear this device where it hears us, unless the device has another cable over there.
  const doubter = net.heardAt.get(host.mac)?.find((there) => {
    // If it hears something else on that port, which we hear on a different one from this, we are between the two: that port faces us.
    if (there.sw === g.sw || there.sample.some((mac) => { const here = g.sw.at.get(mac); return here && here !== g; })) return false;
    const back = way(there.sw, g.sw, net);
    return back !== there && !(back && HAS_MANY.has(host.kind) && way(g.sw, there.sw, net));
  });
  if (g.past.size) return towardSwitches(g, net); // looking into it has shown that this port leads to a switch after all
  return doubter ? claims.map((c) => ({ ...c, confidence: 'guess', because: `${c.because}. ${called(doubter.sw)} hears it too, so it may be further away` })) : claims;
}

const claimsOn = (group: Group, host: Host | undefined, confidence: Claim['confidence'], because: (p: SwitchPort) => string, farPort = ''): Claim[] =>
  (host && host !== group.sw.host ? group.ports.map((port) => ({ group, port, host, farPort, confidence, because: because(port) })) : []);
const isJoining = (p: SwitchPort): string => `Several devices are heard on ${portWords(p)}, and this is the one most likely to be joining them to it`;

/** A port that leads to other switches we asked. */
function towardSwitches(g: Group, net: Network): Claim[] {
  const next = nearest(g, net);
  const far = next && way(next, g.sw, net);
  if (next && far && nearest(far, net) === g.sw) {
    const { both, one } = between(g, far, net);
    if (!both && !one) return claimsOn(g, next.host, 'likely', (p) => `${called(next)} is the first switch past ${portWords(p)}, and nothing else is on the cable between them`, far.ports.length === 1 ? far.ports[0].name : '');
  }
  if (next && !far && listen(g, net).every((h) => h.host === next.host || (next.looksOneWay && next.at.has(h.mac)))) {
    return claimsOn(g, next.host, 'likely', (p) => (g.macs.size === 1 ? `The switch hears only this device on ${portWords(p)}` : `Everything else heard on ${portWords(p)} is plugged into ${called(next)}`));
  }
  // Something is in between. If exactly one switch that wouldn't answer was heard there, that could be it.
  const middle = listen(g, net).filter((h) => h.host?.kind === 'switch' && !net.asked.has(h.host) && !isBeyond(g, h.host, net));
  if (middle.length === 1) return claimsOn(g, middle[0].host, 'guess', isJoining);
  return claimsOn(g, next?.host, 'guess', (p) => `${called(next!)} is somewhere past ${portWords(p)}, but there may be a small switch in between`);
}

/** A port with no switch that we asked past it. */
function onTheEdge(g: Group, net: Network): Claim[] {
  const heard = listen(g, net);
  const [real, wireless] = [heard.filter((h) => h.sort === 'real'), heard.filter((h) => h.sort === 'wireless')];
  const [first] = heard;

  if (real.length === 1 && isPowering(g) && HAS_PLUG.has(real[0].host?.kind ?? 'other')) {
    return claimsOn(g, real[0].host, 'guess', (p) => `The switch hears this device on ${portWords(p)}, but it is powering something there too, so there may be a phone in between`);
  }
  if (heard.length === 1 && !first.host?.wifiVia) {
    if (first.sort === 'real') return claimsOn(g, first.host, 'likely', (p) => (g.macs.size === 1 ? `The switch hears only this device on ${portWords(p)}` : `Everything else heard on ${portWords(p)} is on its Wi-Fi`));
    if (first.sort === 'virtual') return claimsOn(g, first.host, 'guess', (p) => `The switch hears only this virtual machine on ${portWords(p)}, so the computer it runs on should be what is plugged in`);
    return first.host?.kind === 'mobile' ? [] : claimsOn(g, first.host, 'guess', (p) => `The switch hears only this device on ${portWords(p)}, but it uses a made-up address, which usually means Wi-Fi`);
  }
  if (real.length === 1) {
    const [{ host }] = real;
    if (!wireless.length) return claimsOn(g, host, 'likely', (p) => `Everything else heard on ${portWords(p)} is a virtual machine, so this is the only thing there with a socket`);
    if (host && ['access-point', 'router', 'modem'].includes(host.kind)) return claimsOn(g, host, 'likely', (p) => `Everything else heard on ${portWords(p)} is a phone or something like it, so it will be on this one’s Wi-Fi`);
    return claimsOn(g, host, 'guess', (p) => `This is the only thing heard on ${portWords(p)} that isn’t likely to be on Wi-Fi`);
  }

  const joiners = JOINS_OTHERS.map((kinds) => real.filter((h) => h.host && kinds.has(h.host.kind)));
  const best = joiners.find((list) => list.length) ?? [];
  if (best.length !== 1) return [];
  const host = best[0].host!;
  if (isPowering(g) && real.filter(hasOwnCable).length === 1) {
    if (host.kind === 'access-point') return claimsOn(g, host, 'likely', (p) => `The switch is powering something on ${portWords(p)}, and this is the access point heard there. The rest will be on its Wi-Fi`);
    if (host.kind === 'phone' && real.length === 2) return claimsOn(g, host, 'likely', (p) => `The switch is powering something on ${portWords(p)}, and this is the phone heard there. The other device will be plugged into the phone`);
  }
  return claimsOn(g, host, 'guess', isJoining);
}

/* ------------------------------------------------------------------ making the answers agree */

const SURE = { certain: 0, likely: 1, guess: 2 };

/** Nothing is plugged in twice. When two ports claim the same device the better claim wins, and neither does when they are as good as each other. */
function settle(claims: Claim[], net: Network): Claim[] {
  const surest = (list: Claim[]): Claim[] => { const best = Math.min(...list.map((c) => SURE[c.confidence])); return list.filter((c) => SURE[c.confidence] === best); };
  return [...Map.groupBy(claims, (c) => c.host)].flatMap(([host, about]) => {
    const hasMany = net.asked.has(host) || HAS_MANY.has(host.kind);
    const running = hasMany ? about : surest(about);
    // A server with two network cards says so itself, by naming each of its sockets.
    const isNamed = running.every((c) => c.farPort && c.confidence === 'certain');
    const sockets = Map.groupBy(running, (c) => (hasMany ? c.farPort.toLowerCase() || c.group : isNamed ? c.farPort.toLowerCase() : ''));
    return [...sockets.values()].map(surest).filter((rivals) => rivals.every((c) => c.group === rivals[0].group)).flat();
  });
}
