// Turns what a console said into switches with ports, and into names and places for everything else.
import { isIP } from 'node:net';
import type { DeviceKind, Host, Neighbour, SwitchPort } from '../../shared/schema.ts';
import { DEVICE_KINDS } from '../../shared/words.ts';
import { hostKey } from '../hosts.ts';
import { isGroupMac, sharedBy } from '../net/mac.ts';
import { mayAsk } from '../snmp/allowed.ts';
import { usualMac } from '../snmp/neighbours.ts';
import type { HostHint, Told } from '../switches.ts';
import { type Client, type Gear, type GearPort, MOST, type SiteAnswer } from './model.ts';
import { hasPorts, isOwn, portAt, together, type Wiring, wiringOf } from './wiring.ts';

/** A UniFi device, matched with what the scan calls it. */
type Known = { key: string; mac: string; ip: string };

/** An address other devices could reach it at, or ''. */
const atHome = (ip: string): string => (isIP(ip) && mayAsk(ip) && !/^(0\.|127\.|::1$)/.test(ip) ? ip : '');
/** Gateways that run UniFi Network themselves, so the address people type for the console is theirs. */
const runsConsole = (g: Gear): boolean => /^(UDM|UCG|UDR|UDW|EFG|UX(7|$))/.test(g.model.replaceAll(' ', '-'));

/** Finds each UniFi device among the scan's own. `console` is the address the console answered at, or ''. */
function match(gear: Gear[], hosts: Host[], console: string): Map<Gear, Known> {
  const byMac = new Map(hosts.filter((h) => h.mac).map((h) => [h.mac, h]));
  const byIp = new Map(hosts.flatMap((h) => h.ips.map((ip) => [ip, h] as const)));
  return new Map(gear.map((g) => {
    const isGateway = g.kind === 'router' || g.kind === 'firewall';
    const ip = atHome(g.ip) || (isGateway && runsConsole(g) ? atHome(console) : '');
    const there = g.online && ip ? byIp.get(ip) : undefined;
    // A gateway may use a hardware address on this network that the console never mentions. Anything else at that address could be a different device.
    const host = g.own.map((mac) => byMac.get(mac)).find(Boolean) ?? (there && (isGateway || !there.mac) ? there : undefined);
    if (!host) return [g, { key: hostKey(g.mac, ip), mac: g.mac, ip }];
    return [g, { key: host.key, mac: host.mac || g.mac, ip: host.ips.includes(ip) ? ip : host.ips[0] ?? ip }];
  }));
}

const called = (g: Gear): string => g.name || g.model || 'a UniFi device';
/** 'a Wi-Fi access point' */
const aKind = (kind: DeviceKind): string => { const word = DEVICE_KINDS[kind].one; return kind === 'modem' ? `an ${word}` : `a ${word.startsWith('Wi-Fi') ? word : word.toLowerCase()}`; };

/** What the console calls a port until someone names it. */
const USUAL_NAME = /^(port|q?sfp(\+|28)?|eth|wan|lan|main|secondary)? ?\d*$/i;
const portName = (p: GearPort): string => (p.label && USUAL_NAME.test(p.label) ? p.label.replace(/^[wl]an/i, (x) => x.toUpperCase()) : `Port ${p.idx}`);
const portWords = (g: Gear, idx: number): string => { const p = portAt(g, idx); return !p || p.number ? `port ${idx}` : `port ${portName(p)}`; };

/** 'Tills (20)', when everything on the port is on the same network. */
function networkOn(clients: Client[]): string {
  const [first, ...rest] = clients;
  if (!first || rest.some((c) => c.network !== first.network || c.vlan !== first.vlan)) return '';
  if (!first.vlan) return first.network;
  return first.network ? `${first.network} (${first.vlan})` : `VLAN ${first.vlan}`;
}

/** `room` is how many more addresses there is room for on all the ports together. */
export function viewsOf(site: SiteAnswer, hosts: Host[], console: string, room = { macs: MOST.heardInAll }): { found: Told[]; hints: HostHint[] } {
  const wiring = wiringOf(site);
  const known = match(site.gear, hosts, console);
  const found = site.gear.filter((g) => g.online).map((g): Told => {
    const { mac } = known.get(g)!;
    return { view: hasPorts(g, wiring) ? viewOf(g, wiring, known, room) : null, own: [...new Set([mac, ...g.own])], mac };
  });
  return { found, hints: [...site.gear.map((g) => aboutGear(g, wiring, known)), ...aboutClients(site, known), ...aboutOthers(site, found)] };
}

function viewOf(g: Gear, wiring: Wiring, known: Map<Gear, Known>, room: { macs: number }): Told['view'] {
  const neighbours = new Map(g.ports.map((p) => [p, neighbourOn(g, p, wiring, known)]));
  // Ports that work as one share what they hear. Which of the far ends each one goes to isn't said.
  const shared = new Map<GearPort, { macs: string[]; neighbour: Neighbour | null }>();
  const heardWith = (p: GearPort): { macs: string[]; neighbour: Neighbour | null } => {
    const [first, ...rest] = p.up ? together(g, p).filter((x) => x.up) : [p];
    const had = shared.get(first);
    if (had) return had;
    const macs = rest.length ? [...new Set([first, ...rest].flatMap((x) => wiring.past(g, x.idx)))].slice(0, MOST.heard) : wiring.past(g, first.idx);
    const made = { macs, neighbour: [first, ...rest].map((x) => neighbours.get(x)).find(Boolean) ?? null };
    shared.set(first, made);
    return made;
  };
  const ports = g.ports.map((p): SwitchPort => {
    const { macs, neighbour: others } = heardWith(p);
    const isRoom = macs.length <= room.macs;
    if (isRoom) room.macs -= macs.length;
    return {
      index: p.idx, name: portName(p), alias: USUAL_NAME.test(p.label) ? '' : p.label.slice(0, 200), number: p.number, kind: p.kind, up: p.up, enabled: p.enabled, speed: p.speed, maxSpeed: p.maxSpeed,
      watts: p.watts, poe: p.poe, vlan: wiring.down(g, p.idx).length ? '' : networkOn(wiring.clients(g, p.idx)).slice(0, 80),
      macs: isRoom ? macs : [], neighbour: neighbours.get(p) ?? (others ? { ...others, port: '' } : null), errors: p.errors,
    };
  });
  return { hostKey: known.get(g)!.key, name: called(g), maker: 'Ubiquiti', model: g.model, serial: g.serial, firmware: g.firmware, source: 'unifi', ports };
}

function neighbourOn(g: Gear, p: GearPort, wiring: Wiring, known: Map<Gear, Known>): Neighbour | null {
  if (!p.up) return null;
  const up = wiring.up(g);
  const wires = [...(up?.childPort === p.idx ? [up] : []), ...wiring.down(g, p.idx)];
  const direct = wires.find((w) => w.direct);
  if (direct) {
    const [other, port] = direct.child === g ? [direct.parent, direct.parentPort] : [direct.child, direct.childPort];
    const farPort = portAt(other, port);
    const { mac, ip } = known.get(other)!;
    return { source: 'unifi', name: called(other), port: farPort ? portName(farPort) : '', mac, ip, about: `Ubiquiti ${other.model}`.trim() };
  }
  // A plain switch in between can pass on what the UniFi device past it says about itself.
  const isPassedOn = !!p.lldp?.mac && wires.some((w) => isOwn(w.parent, p.lldp!.mac) || isOwn(w.child, p.lldp!.mac));
  return p.lldp && !isPassedOn ? { source: 'lldp', name: p.lldp.name, port: p.lldp.port, mac: usualMac(wiring.past(g, p.idx))({ mac: p.lldp.mac, ip: '' }), ip: '', about: '' } : null;
}

const NOTHING: Omit<HostHint, 'mac' | 'ip'> = { name: '', source: 'unifi', maker: '', model: '', system: '', kind: null, wifiVia: '', because: '', online: true };

function aboutGear(g: Gear, wiring: Wiring, known: Map<Gear, Known>): HostHint {
  const { mac, ip } = known.get(g)!;
  const up = wiring.up(g);
  return {
    ...NOTHING, mac, ip, name: g.name, maker: 'Ubiquiti', model: g.model, system: g.firmware && `Version ${g.firmware}`, kind: g.kind === 'other' ? null : g.kind, online: g.online,
    wifiVia: up?.radio ? known.get(up.parent)!.key : '', because: g.kind === 'other' ? 'The UniFi console looks after it' : `The UniFi console says it is ${aKind(g.kind)}`,
  };
}

function aboutClients({ gear, clients }: SiteAnswer, known: Map<Gear, Known>): HostHint[] {
  const byMac = new Map(gear.flatMap((g) => g.own.map((mac) => [mac, g] as const)));
  for (const [g, { mac }] of known) byMac.set(mac, g);
  return clients.flatMap((c): HostHint[] => {
    if (byMac.has(c.mac) || isGroupMac(c.mac) || sharedBy(c.mac)) return [];
    const on = c.on ? byMac.get(c.on.mac) : undefined;
    const where = !on ? 'The UniFi console has it on its list'
      : c.wifi ? `The UniFi console says it is on Wi-Fi, through ${called(on)}`
      : c.on?.port ? `The UniFi console says it is on ${portWords(on, c.on.port)} of ${called(on)}`
      : `The UniFi console says it is plugged into ${called(on)}`;
    return [{ ...NOTHING, mac: c.mac, ip: atHome(c.ip), name: c.name, maker: c.maker, wifiVia: c.wifi && on ? known.get(on)!.key : '', because: where.slice(0, 200) }];
  });
}

/** Devices of other makes that announce themselves to a UniFi one. */
function aboutOthers({ gear }: SiteAnswer, found: Told[]): HostHint[] {
  const own = new Set(gear.flatMap((g) => g.own));
  const hints = found.flatMap(({ view }) => (view?.ports ?? []).flatMap(({ name, neighbour: n }): HostHint[] =>
    (n?.source !== 'lldp' || own.has(n.mac) ? [] : [{ ...NOTHING, mac: n.mac, ip: '', name: n.name, source: 'lldp', because: `It announces itself to ${view!.name} on port ${name.replace(/^port /i, '')}`.slice(0, 200) }])));
  return [...new Map(hints.map((h) => [h.mac || h.name, h])).values()]; // the two ends of a pair of ports say the same
}
