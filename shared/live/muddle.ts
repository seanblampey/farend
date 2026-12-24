// Muddles up copies of a site and its live picture for tests, because real records and real networks are wrong in ways nobody thinks of.
// The same number always gives the same muddle, so a failure can be looked at again.
import { findModel, standIn } from '../library/index.ts';
import { portsOf, templateOf } from '../lookup.ts';
import { placeEnd, portEnd } from '../make.ts';
import { applyOps, OpError } from '../ops.ts';
import type { CableEnd, DeviceKind, Host, Op, Site, SiteLive, SwitchPort, SwitchView, Template } from '../schema.ts';
import { DEVICE_KINDS } from '../words.ts';
import { host, seenLink } from './test-kit.ts';

type Dice = { under: (n: number) => number; chance: (p: number) => boolean; pick: <T>(list: readonly T[]) => T };
/** Small repeatable random numbers (the well-known mulberry32 steps). */
export function dice(seed: number): Dice {
  let t = seed * 2654435761;
  const next = (): number => { t = (t + 0x6d2b79f5) | 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  return { under: (n) => Math.floor(next() * n), chance: (p) => next() < p, pick: (list) => list[Math.floor(next() * list.length)] };
}

const KINDS = Object.keys(DEVICE_KINDS) as DeviceKind[];
const macOf = (n: number): string => `00:00:5e:00:53:${n.toString(16).padStart(2, '0')}`;
const NAMES = ['till-3', 'printer', 'Office printer', 'localhost', '', 'barrel-hub.sbc.local', 'Unknown', 'NVR', 'cam', 'PANEL A', '10.20.0.9', 'music'];

function anyEnd(site: Site, d: Dice): CableEnd {
  if (d.chance(0.15)) return placeEnd(d.pick(['Wall by the tanks', 'Behind the bar', 'Somewhere']));
  const at = d.pick(site.devices);
  const ports = [...portsOf(templateOf(site, at)).keys()];
  return ports.length ? portEnd(at.id, d.pick(ports), at.kind === 'patch-panel' && d.chance(0.5) ? 'back' : 'front') : placeEnd('Nowhere');
}

/** Things people get wrong, or do and never write down. */
const RECORD: ((s: Site, d: Dice) => Op | Op[])[] = [
  (s, d) => ({ op: 'device.remove', id: d.pick(s.devices).id }),
  (s, d) => ({ op: 'device.update', id: d.pick(s.devices).id, patch: { [d.pick(['mac', 'ip', 'hostname', 'serial', 'link'] as const)]: '' } }),
  (s, d) => ({ op: 'device.update', id: d.pick(s.devices).id, patch: { ip: d.pick(s.devices).ip } }),
  (s, d) => ({ op: 'device.update', id: d.pick(s.devices).id, patch: { mac: d.pick(s.devices).mac } }),
  (s, d) => ({ op: 'device.update', id: d.pick(s.devices).id, patch: { name: d.pick(s.devices).name, hostname: d.pick(NAMES) } }),
  (s, d) => ({ op: 'device.update', id: d.pick(s.devices).id, patch: { watch: d.chance(0.5), status: d.pick(['confirmed', 'to-confirm', 'flagged'] as const), flag: 'Check it' } }),
  (s, d) => ({ op: 'cable.remove', id: d.pick(s.cables).id }),
  (s, d) => ({ op: 'cable.remove', id: d.pick(s.cables).id }),
  (s, d) => ({ op: 'cable.update', id: d.pick(s.cables).id, patch: { [d.pick(['a', 'b'] as const)]: anyEnd(s, d) } }),
  (s, d) => ({ op: 'cable.update', id: d.pick(s.cables).id, patch: { [d.pick(['a', 'b'] as const)]: anyEnd(s, d) } }),
  (s, d) => ({ op: 'cable.add', cable: { ...d.pick(s.cables), id: `extra-${d.under(1e9)}`, a: anyEnd(s, d), b: anyEnd(s, d) } }),
  (s, d) => { const at = d.pick(s.devices); return { op: 'device.update', id: at.id, patch: { templateId: d.pick(Object.values(s.templates).filter((t) => t.kind === at.kind)).id } }; },
  // A switch with sockets that share a port. Its ports have the same ids as the everyday drawings, so cables stay put.
  (s, d) => { const t = d.pick(Object.values(s.templates).filter((x) => x.kind === 'switch')); return { op: 'template.put', template: { ...(findModel('D-Link', portsOf(t).size > 40 ? 'DGS-1210-52' : 'DGS-1210-28') as Template), id: t.id } }; },
  // What Farend writes down when it has no name for something, and may not know what it is either.
  ...[0, 0.5, 1].map((unknown) => (s: Site, d: Dice): Op[] => {
    const at = d.pick(s.devices);
    const is = d.chance(unknown) ? standIn('other') : null;
    return [...(is ? [{ op: 'template.put' as const, template: is }] : []), { op: 'device.update', id: at.id, patch: { name: `${DEVICE_KINDS[is ? 'other' : at.kind].one} at ${at.ip || '10.20.0.9'}`, hostname: d.chance(0.5) ? '' : at.hostname, serial: '', ...(is && { kind: 'other' as const, templateId: is.id }) } }];
  }),
  (s, d) => { const at = d.pick(s.devices); return { op: 'port.update', deviceId: at.id, portId: d.pick([...portsOf(templateOf(s, at)).keys(), 'lan-1']), patch: { off: d.chance(0.7) } }; },
];

/** One of those, which the record may refuse. */
export const anyChange = (site: Site, d: Dice): Op[] => [d.pick(RECORD)(site, d)].flat();

const change = <T>(list: T[], i: number, p: Partial<T>): T[] => list.map((x, n) => (n === i ? { ...x, ...p } : x));
const withHost = (l: SiteLive, d: Dice, p: (h: Host) => Partial<Host>): SiteLive => { const i = d.under(l.hosts.length); return l.hosts.length ? { ...l, hosts: change(l.hosts, i, p(l.hosts[i])) } : l; };
const withPort = (l: SiteLive, d: Dice, p: (x: SwitchPort, v: SwitchView) => Partial<SwitchPort>): SiteLive => {
  if (!l.switches.length) return l;
  const v = d.under(l.switches.length);
  const { ports } = l.switches[v];
  const i = d.under(ports.length);
  return { ...l, switches: change(l.switches, v, { ports: change(ports, i, p(ports[i], l.switches[v])) }) };
};
const someMac = (l: SiteLive, d: Dice): string => d.pick([...l.hosts.map((h) => h.mac).filter(Boolean), macOf(d.under(256))]);

/** Somebody moved a few leads on one switch: what was in each of these ports is now in the next one round. */
export function repatch(l: SiteLive, d: Dice): SiteLive {
  if (!l.switches.length) return l;
  const v = d.pick(l.switches);
  const ports = v.ports.filter((p) => p.kind === 'rj45');
  const moved = [...new Set(Array.from({ length: 2 + d.under(5) }, () => d.pick(ports)))];
  /** By the port something was in, the port it is in now. */
  const now = new Map(moved.map((p, i) => [p, moved[(i + 1) % moved.length]]));
  const was = new Map([...now].map(([from, to]) => [to, from]));
  const index = new Map([...now].map(([from, to]) => [from.index, to.index]));
  const name = new Map([...now].map(([from, to]) => [from.name, to.name]));
  const called = (s: string): string => name.get(s) ?? s;
  const itsMac = l.hosts.find((h) => h.key === v.hostKey)?.mac;
  return {
    ...l,
    switches: l.switches.map((x) => ({
      ...x, ports: x.ports.map((p) => {
        if (x !== v) return p.neighbour && p.neighbour.mac === itsMac ? { ...p, neighbour: { ...p.neighbour, port: called(p.neighbour.port) } } : p;
        const { up, speed, macs, neighbour, watts, errors } = was.get(p) ?? p;
        return { ...p, up, speed, macs, neighbour, watts, errors };
      }),
    })),
    links: l.links.map((k) => (k.switchKey === v.hostKey ? { ...k, portIndex: index.get(k.portIndex) ?? k.portIndex } : k.hostKey === v.hostKey ? { ...k, farPort: called(k.farPort) } : k)),
  };
}

/** Things that happen on a network, and ways that scans come back odd. */
const NETWORK: ((l: SiteLive, d: Dice) => SiteLive)[] = [
  repatch, repatch, repatch,
  (l, d) => withHost(l, d, () => ({ online: false, lastSeen: new Date(Date.parse('2026-12-22T00:00:00.000Z') + d.under(1e8)).toISOString() })),
  (l, d) => withHost(l, d, () => ({ online: d.chance(0.5) })),
  (l, d) => withHost(l, d, () => ({ ips: d.chance(0.3) ? [] : [`10.20.0.${1 + d.under(250)}`] })),
  (l, d) => withHost(l, d, () => ({ mac: d.chance(0.3) ? '' : macOf(d.under(256)) })),
  (l, d) => withHost(l, d, () => ({ name: d.pick(NAMES), names: [] })),
  (l, d) => withHost(l, d, () => ({ kind: d.pick(KINDS), privateMac: d.chance(0.3), confidence: d.under(100) / 100 })),
  (l, d) => withHost(l, d, () => ({ maker: d.pick(['Ubiquiti', 'Sample Things', '']), model: d.pick(['US-8-60W', 'UAP-AC-PRO', 'BarrelMate 4', '']), system: d.pick(['Serial number: AB12345', '', 'OS 4']) })),
  (l, d) => withHost(l, d, () => ({ wifiVia: d.pick(l.hosts).key })),
  (l, d) => {
    const n = d.under(256);
    const p = { mac: d.chance(0.8) ? macOf(n) : '', ips: d.chance(0.8) ? [`10.20.0.${1 + d.under(250)}`] : [], name: d.pick(NAMES), kind: d.pick(KINDS), privateMac: d.chance(0.3) };
    const h = host({ ...p, key: `new-${n}` });
    return l.hosts.some((x) => x.key === h.key || (h.mac && x.mac === h.mac)) ? l : { ...withPort(l, d, (x) => (h.mac && d.chance(0.7) ? { up: true, macs: [h.mac] } : x)), hosts: [...l.hosts, h] };
  },
  (l, d) => { const macs = Array.from({ length: d.under(4) }, () => someMac(l, d)); return withPort(l, d, () => ({ macs, up: macs.length > 0 || d.chance(0.5) })); },
  (l, d) => withPort(l, d, () => ({ macs: [someMac(l, d)], up: true, neighbour: null })),
  (l, d) => withPort(l, d, () => ({ up: d.chance(0.5), enabled: d.chance(0.7), speed: d.pick([10, 100, 1000, 2500, null]), maxSpeed: d.pick([100, 1000, 10000, null]) })),
  (l, d) => withPort(l, d, (x) => ({ neighbour: { source: 'lldp', name: d.pick(NAMES), mac: someMac(l, d), ip: '', port: d.pick(['Port 3', 'eth0', '', 'sfp1']), about: '' }, up: x.up })),
  (l, d) => (l.switches.length ? { ...l, switches: l.switches.filter((_, i) => i !== d.under(l.switches.length)) } : l),
  (l, d) => ({ ...l, switches: l.switches.map((v) => ({ ...v, ports: v.ports.map((p) => (d.chance(0.5) ? { ...p, number: null, name: `ge-0/0/${p.index - 1}` } : p)) })) }),
  (l, d) => ({ ...l, links: l.links.filter(() => d.chance(0.6)) }),
  (l, d) => {
    if (!l.switches.length || !l.hosts.length) return l;
    const v = d.pick(l.switches);
    return { ...l, links: [...l.links, seenLink(v.hostKey, d.pick(v.ports).index, d.pick(l.hosts).key, { confidence: d.pick(['certain', 'likely', 'guess'] as const), farPort: d.pick(['Port 1', 'Port 9', 'eth0', '']) })] };
  },
  (l, d) => ({ ...l, hidden: [...l.hidden, d.pick(l.hosts).key] }),
  (l, d) => ({ ...l, lastScan: l.lastScan && d.chance(0.8) ? { ...l.lastScan, vantage: { ...l.lastScan.vantage, targets: d.pick([[], ['10.99.0.0/24'], ['10.20.0.1-90']]) } } : null }),
];

/** Up to `most` changes to each. What the record would refuse is left out, as it would be on the page. */
export function muddle(site: Site, live: SiteLive, seed: number, most = 12): { site: Site; live: SiteLive } {
  const d = dice(seed);
  let [s, l] = [site, live];
  for (let n = d.under(most + 1); n > 0; n--) {
    try { s = applyOps(s, anyChange(s, d)).site; } catch (e) { if (!(e instanceof OpError)) throw e; }
  }
  for (let n = d.under(most + 1); n > 0; n--) l = d.pick(NETWORK)(l, d);
  return { site: s, live: l };
}
