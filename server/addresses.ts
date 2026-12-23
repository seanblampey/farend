// Works out which addresses this Farend can be opened at, for the start message, the settings page and QR codes.
import { existsSync } from 'node:fs';
import { hostname, networkInterfaces, type NetworkInterfaceInfo } from 'node:os';
import type { FastifyRequest } from 'fastify';
import { isLocalName, isThisComputer } from './ip.ts';

export type Adapters = () => NodeJS.Dict<NetworkInterfaceInfo[]>;

/**
 * This computer's own network adapters. A Docker container with a network of its own (it is named after its id, not after
 * the computer) has addresses that mean nothing to anyone outside it, so there it lists none.
 */
export const ourAdapters: Adapters = () => {
  const isInOwnNetwork = ['/.dockerenv', '/run/.containerenv'].some((f) => existsSync(f)) && /^[0-9a-f]{12}$/.test(hostname());
  return isInOwnNetwork ? {} : networkInterfaces();
};

// Made by Docker, virtual machines and the like. Nothing else on the network can reach these.
const INSIDE_ONLY = /^(docker|br-|veth|virbr|vmnet|vboxnet|cni|flannel|podman|lxc|lxd)|vEthernet|WSL|VirtualBox|VMware|Hyper-V/i;
// Real sockets and Wi-Fi come before VPNs, because most people want the address on their own network.
const REAL = /^(en|eth|wl|ww|usb|bond|br\d)|ethernet|wi-?fi|wlan/i;

const EVERYWHERE = new Set(['0.0.0.0', '::', '*']);

export function listAddresses(o: { host: string; port: number; adapters: Adapters }): string[] {
  const at = (host: string): string => `http://${host.includes(':') ? `[${host}]` : host}:${o.port}`;
  if (isThisComputer(o.host) || o.host === 'localhost') return [at('localhost')];
  if (!EVERYWHERE.has(o.host)) return [at(o.host)];
  const found = Object.entries(o.adapters()).flatMap(([name, list]) => (INSIDE_ONLY.test(name) ? [] : (list ?? []).filter((x) => x.family === 'IPv4' && !x.internal && !x.address.startsWith('169.254.')).map((x) => ({ name, address: x.address }))));
  found.sort((a, b) => Number(REAL.test(b.name)) - Number(REAL.test(a.name)));
  return [...found.map((x) => at(x.address)), at('localhost')];
}

const isForThisComputer = (url: string): boolean => isLocalName(new URL(url).host);
/** Addresses other devices could use, best first. */
export const reachable = (addresses: string[]): string[] => addresses.filter((a) => !isForThisComputer(a));

/** The start of the links we hand out: what the person set, or how they got here, or our best address when 'here' is this very computer. */
export function linkBase(req: FastifyRequest, publicUrl: string, addresses: string[]): string {
  if (publicUrl) return publicUrl.replace(/\/+$/, '');
  try {
    const here = new URL(`${req.protocol}://${req.host}`);
    if (!isLocalName(here.host)) return here.origin;
    return reachable(addresses)[0] ?? here.origin;
  } catch {
    return addresses[0]; // they sent something that isn't an address at all
  }
}
