// Everything the scanner needs to know from the computer it runs on, in one object, so tests can hand it a pretend one.
import { getServers } from 'node:dns';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { endianness, hostname, networkInterfaces, release } from 'node:os';
import { isLoopback, isPrivateIp } from '../../shared/addresses.ts';
import { makerOf } from '../fingerprint/makers.ts';
import { type ArpEntry, parseLinuxArp, parseLinuxHeard, parseLinuxNeighbours, parseMacArp, parseWindowsArp } from './arp.ts';
import { findCommand, run } from './command.ts';
import { type Gateway, parseLinuxRoutes, parseMacRouteGet, parseMacRoutes, parseWindowsRoutes } from './gateway.ts';
import { type Adapter, parseHardwarePorts, parseWindowsDrivers, readAdapters } from './interfaces.ts';
import { type Ping, realPing } from './ping.ts';

export type System = {
  /** This computer's own name. */
  machine: string;
  /** Running somewhere that may have a small network of its own: Docker or Podman, or the Linux inside Windows. */
  inside: '' | 'container' | 'wsl';
  /** The address messages leave from, or '' to let the computer choose. Pretend networks never leave the computer. */
  home: string;
  adapters(signal?: AbortSignal): Promise<Adapter[]>;
  gateways(signal?: AbortSignal): Promise<Gateway[]>;
  /** IPv4 neighbours that have answered this computer. */
  readArp(signal?: AbortSignal): Promise<ArpEntry[]>;
  readIpv6(signal?: AbortSignal): Promise<ArpEntry[]>;
  /** How many ms ago each of those neighbours last answered. Left out, or null, when this computer can't say. */
  lastHeard?(signal?: AbortSignal): Promise<Map<string, number> | null>;
  /** null when this computer can't ping, or this account isn't allowed to. */
  ping(): Promise<Ping | null>;
  /** Who made the device with this hardware address, or ''. */
  maker(mac: string): string;
  /** Name servers worth asking who an address belongs to: '10.0.0.1', or '10.0.0.1:5300' for an unusual port. */
  resolversFor(ip: string): string[];
  /** The port to really use, because pretend devices live on other port numbers. 0 when nothing there would ever answer.
   *  An ip of '' means a port we listen on ourselves, and there 0 means any free one. */
  port(ip: string, port: number, proto: 'tcp' | 'udp'): number;
  /** Addresses that reach every device at once, or null to ask devices one at a time only. */
  groups: { mdns: string; ssdp: string } | null;
  /** Multiplies every wait. 1 on real networks; less for tests, where answers are instant. */
  patience: number;
};

const text = async (file: string | null, args: string[], signal?: AbortSignal): Promise<string> => (file ? (await run(file, args, { signal })).text : '');
const command = (name: string, args: string[]) => (signal?: AbortSignal): Promise<string> => text(findCommand(name), args, signal);
const readOr = (path: string): Promise<string> => readFile(path, 'utf8').catch(() => '');

/** Names lie about Wi-Fi often enough that it is worth asking the system. */
async function wifiAdapters(signal?: AbortSignal): Promise<Set<string>> {
  if (process.platform === 'linux') return new Set(Object.keys(networkInterfaces()).filter((n) => existsSync(`/sys/class/net/${n}/wireless`) || existsSync(`/sys/class/net/${n}/phy80211`)));
  if (process.platform === 'darwin') return parseHardwarePorts(await command('networksetup', ['-listallhardwareports'])(signal));
  return new Set();
}

const readDrivers = async (signal?: AbortSignal): Promise<Map<string, string>> => parseWindowsDrivers(process.platform === 'win32' ? await command('route', ['print', '-4'])(signal) : '');

async function readGateways(signal?: AbortSignal): Promise<Gateway[]> {
  if (process.platform === 'linux') return parseLinuxRoutes(await readOr('/proc/net/route'), endianness() === 'LE');
  if (process.platform === 'win32') return parseWindowsRoutes(await command('route', ['print', '-4'])(signal));
  const found = parseMacRoutes(await command('netstat', ['-rn', '-f', 'inet'])(signal));
  return found.length ? found : parseMacRouteGet(await command('route', ['-n', 'get', 'default'])(signal));
}

async function readArp(signal?: AbortSignal): Promise<ArpEntry[]> {
  if (process.platform === 'linux') return parseLinuxArp(await readOr('/proc/net/arp'));
  return process.platform === 'win32' ? parseWindowsArp(await command('arp', ['-a'])(signal)) : parseMacArp(await command('arp', ['-an'])(signal));
}

const readIpv6 = async (signal?: AbortSignal): Promise<ArpEntry[]> =>
  (process.platform === 'linux' ? parseLinuxNeighbours(await command('ip', ['-6', 'neigh'])(signal)) : []);

async function lastHeard(signal?: AbortSignal): Promise<Map<string, number> | null> {
  const heard = parseLinuxHeard(process.platform === 'linux' ? await command('ip', ['-4', '-s', 'neigh'])(signal) : '');
  return heard.size ? heard : null; // the small 'ip' that many containers have can't say
}

/** The name servers this computer uses, but only ones on private addresses: nothing about the network is ever sent out to the internet. */
export function privateResolvers(servers: string[]): string[] {
  return servers.filter((s) => {
    if (/^\[?(::1|fe[89ab][0-9a-f]:|f[cd][0-9a-f]{2}:)/i.test(s)) return true;
    return isPrivateIp(s.replace(/:\d+$/, ''));
  });
}

export function realSystem(): System {
  let ping: Promise<Ping | null> | null = null;
  const resolvers = privateResolvers(getServers());
  return {
    machine: hostname(),
    inside: existsSync('/.dockerenv') || existsSync('/run/.containerenv') ? 'container' : process.platform === 'linux' && /microsoft/i.test(release()) ? 'wsl' : '',
    home: '',
    adapters: async (signal) => readAdapters(networkInterfaces(), await wifiAdapters(signal), await readDrivers(signal)),
    gateways: readGateways,
    readArp,
    readIpv6,
    lastHeard,
    ping: () => (ping ??= realPing()),
    maker: makerOf,
    // Nobody else can name this computer's own loopback addresses.
    resolversFor: (ip) => (isLoopback(ip) ? [] : resolvers),
    port: (_ip, port) => port,
    groups: { mdns: '224.0.0.251', ssdp: '239.255.255.250' },
    patience: 1,
  };
}
