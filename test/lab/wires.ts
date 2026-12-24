// Builds private networks out of nothing, with Linux network namespaces: real network stacks, real ARP, real broadcasts,
// and no cable to the outside. Everything here lives inside one unshared namespace and disappears when it ends.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname } from 'node:path';

const sh = (cmd: string, args: string[], input = ''): string => {
  try { return execFileSync(cmd, args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 28 }); }
  catch (e) { throw new Error(`${cmd} ${args.join(' ')}\n${String((e as { stderr?: string }).stderr ?? e).slice(0, 1500)}\n${input.split('\n').slice(0, 5).join('\n')}`); }
};
/** Many `ip` commands at once, inside a box or, with '', in the lab itself. */
const ip = (box: string, lines: string[]): void => { if (lines.length) sh('ip', [...(box ? ['-n', box] : []), '-batch', '-'], lines.join('\n')); };

/** Refuses to go on unless this process is sealed in: a brand new network has a loopback and nothing else. */
export function assertSealed(): void {
  const links = (JSON.parse(sh('ip', ['-j', 'link'])) as { ifname: string }[]).map((l) => l.ifname);
  const addresses = Object.keys(networkInterfaces()).filter((n) => n !== 'lo');
  if (process.env.FAREND_LAB !== 'sealed' || links.join() !== 'lo' || addresses.length || sh('ip', ['route']).trim()) {
    throw new Error('This is not a sealed network, so the lab will not start. Run it with: node test/lab/run.ts');
  }
}

let resolvers = '/run/resolv.conf';

/** A place where `ip netns` can keep its handles, and a list of name servers of our own. Nothing outside the lab sees either. */
export function openLab(): void {
  const real = realpathSync('/etc/resolv.conf'); // often a link into /run, which is about to be covered over
  sh('mount', ['-t', 'tmpfs', 'none', '/run']);
  mkdirSync('/run/netns', { recursive: true });
  if (real.startsWith('/run/')) { resolvers = real; mkdirSync(dirname(real), { recursive: true }); }
  nameServers([]);
  if (resolvers !== real) sh('mount', ['--bind', resolvers, real]);
  ip('', ['link set lo up']);
}

export type Plug = {
  /** Which wire it is plugged into. Wires are made when first used. */
  wire: string;
  /** What the adapter is called inside, 'eth0'. */
  as: string;
  /** '10.20.0.7/24', or several. */
  ip: string[];
  mac?: string;
  /** For an adapter that carries several networks on one cable. */
  vlans?: { id: number; ip: string }[];
};

let serial = 0;
const wires = new Set<string>();
const boxes = new Set<string>();

function wire(name: string): void {
  if (wires.has(name)) return;
  wires.add(name);
  // The bridge itself has no address: the lab only carries packets, it never takes part.
  ip('', [`link add ${name} type bridge mcast_snooping 0 forward_delay 0 stp_state 0 vlan_filtering 1`, `link set ${name} addrgenmode none`, `link set ${name} up`]);
}

/** Lets a port carry these VLANs as well as ordinary traffic. */
const carry = (port: string, vlans: number[]): void => { for (const v of vlans) sh('bridge', ['vlan', 'add', 'dev', port, 'vid', String(v)]); };

export const setting = (box: string, path: string, value: string | number): void => { sh('ip', ['netns', 'exec', box, 'sh', '-c', `echo ${value} > /proc/sys/${path}`]); };

/** A computer, router or shelf of devices, with its own network stack. */
export function addBox(name: string): void {
  sh('ip', ['netns', 'add', name]);
  boxes.add(name);
  ip(name, ['link set lo up']);
}

/** Returns the name of the lab's end of the cable. */
export function plugIn(box: string, p: Plug): string {
  wire(p.wire);
  const [near, far] = [`v${++serial}`, `w${serial}`];
  ip('', [`link add ${near} type veth peer name ${far}`, `link set ${near} addrgenmode none`, `link set ${near} master ${p.wire}`, `link set ${near} up`, `link set ${far} netns ${box}`]);
  ip(box, [`link set ${far} name ${p.as}`, ...(p.mac ? [`link set ${p.as} address ${p.mac}`] : []), `link set ${p.as} up`, ...p.ip.map((a) => `addr add ${a} brd + dev ${p.as}`)]);
  carry(near, (p.vlans ?? []).map((v) => v.id));
  for (const v of p.vlans ?? []) ip(box, [`link add link ${p.as} name ${p.as}.${v.id} type vlan id ${v.id}`, `link set ${p.as}.${v.id} up`, `addr add ${v.ip} brd + dev ${p.as}.${v.id}`]);
  return near;
}

/** An adapter with nothing on the end of it, such as docker0 or a VPN that is not connected. */
export const addDummy = (box: string, name: string, address: string): void => ip(box, [`link add ${name} type dummy`, `link set ${name} up`, `addr add ${address} brd + dev ${name}`]);

export const route = (box: string, to: string, via: string, dev = ''): void => ip(box, [`route add ${to}${via ? ` via ${via}` : ''}${dev ? ` dev ${dev}` : ''}`]);

/** Keeps whatever is behind this box's cable apart from everyone else who is kept apart, as guest Wi-Fi does. */
export const isolate = (port: string): void => { sh('bridge', ['link', 'set', 'dev', port, 'isolated', 'on']); };

export type Seat = { ip: string; mac: string; also?: string[]; /** Can send from these too, but nobody who asks who has them gets an answer. */ poses?: string[]; /** Switched off: answers nothing at all, not even ARP. */ away?: boolean };

/** Sits many devices on one wire, each with its own hardware address, all played from one box. */
export function seatCrowd(box: string, on: { wire: string; bits: number; gateway?: string; vlan?: number }, seats: Seat[]): string {
  wire(on.wire);
  const trunk = `t${++serial}`;
  const plain = `trunk${serial}`;
  const seat = on.vlan ? `${plain}.${on.vlan}` : plain;
  ip('', [`link add ${trunk} type veth peer name ${plain}`, `link set ${trunk} addrgenmode none`, `link set ${trunk} master ${on.wire}`, `link set ${trunk} up`, `link set ${plain} netns ${box}`]);
  if (on.vlan) carry(trunk, [on.vlan]);
  // Each adapter answers only for its own address, and answers leave by the adapter they belong to.
  for (const [k, v] of Object.entries({ arp_ignore: 1, arp_announce: 2, rp_filter: 0 })) for (const which of ['all', 'default']) setting(box, `net/ipv4/conf/${which}/${k}`, v);
  setting(box, 'net/ipv6/conf/default/disable_ipv6', 1);
  const lines = [`link set ${plain} up`, ...(on.vlan ? [`link add link ${plain} name ${seat} type vlan id ${on.vlan}`, `link set ${seat} up`] : [])];
  seats.forEach((s, i) => {
    const [dev, table] = [`s${serial}x${i}`, serial * 2000 + i + 1000];
    lines.push(`link add link ${seat} name ${dev} address ${s.mac} type macvlan mode bridge${process.env.FAREND_LAB_OWN_KERNEL === '1' ? ' bcqueuelen 200000' : ''}`, `link set ${dev} up`);
    if (s.away) lines.push(`link set ${dev} arp off`);
    for (const a of [s.ip, ...(s.also ?? [])]) {
      lines.push(`addr add ${a}/${on.bits} brd + dev ${dev}`, `rule add from ${a} lookup ${table}`);
    }
    for (const a of s.poses ?? []) lines.push(`addr add ${a}/32 dev lo`);
    lines.push(`route add ${network(s.ip, on.bits)} dev ${dev} src ${s.ip} table ${table}`);
    if (on.gateway && on.gateway !== s.ip) lines.push(`route add default via ${on.gateway} dev ${dev} table ${table}`);
  });
  ip(box, lines);
  return trunk;
}

/** Lets a box speak to its neighbours, so that it has them in its table. */
export const greet = (box: string, addresses: string[]): void => { sh('ip', ['netns', 'exec', box, 'sh', '-c', `${addresses.map((a) => `ping -c 1 -W 1 ${a} & `).join('')}wait`]); };

/** Pulls out the cable of whatever has this address in a crowd. */
export function unplug(box: string, address: string): void {
  const [{ ifname }] = JSON.parse(sh('ip', ['-n', box, '-j', 'addr', 'show', 'to', address])) as { ifname: string }[];
  ip(box, [`link set ${ifname} down`]);
}

/** '10.20.0.7', 24 -> '10.20.0.0/24' */
export function network(address: string, bits: number): string {
  const n = address.split('.').reduce((a, b) => a * 256 + Number(b), 0);
  const size = 2 ** (32 - bits);
  const base = Math.floor(n / size) * size;
  return `${[24, 16, 8, 0].map((s) => Math.floor(base / 2 ** s) % 256).join('.')}/${bits}`;
}

/** Firewall rules and counters, in nftables' own words. */
export const rules = (box: string, text: string): void => { sh('ip', ['netns', 'exec', box, 'nft', '-f', '-'], text); };

/** What each named counter has seen: { industrial: 0, ... } */
export function counters(box: string): Record<string, number> {
  const all = JSON.parse(sh('ip', ['netns', 'exec', box, 'nft', '-j', 'list', 'counters'])) as { nftables: { counter?: { name: string; packets: number } }[] };
  return Object.fromEntries(all.nftables.flatMap((x) => (x.counter ? [[x.counter.name, x.counter.packets]] : [])));
}

/** Packets this box has sent on all its cables. */
export const sent = (box: string): number =>
  (JSON.parse(sh('ip', ['-n', box, '-j', '-s', 'link'])) as { ifname: string; stats64: { tx: { packets: number } } }[]).filter((l) => l.ifname !== 'lo').reduce((n, l) => n + l.stats64.tx.packets, 0);

/** The name servers programs in this lab are told to use. */
export function nameServers(list: string[]): void {
  writeFileSync(resolvers, list.map((s) => `nameserver ${s}\n`).join('') + 'options timeout:1 attempts:1\n');
}

/** Clears everything away between networks. */
export function unplugAll(): void {
  for (const b of boxes) sh('ip', ['netns', 'del', b]);
  ip('', [...wires].map((w) => `link del ${w}`));
  boxes.clear(); wires.clear();
}
