// Which networks this computer is on, and which one a person most likely wants to scan.
import type { NetworkInterfaceInfo } from 'node:os';
import type { NetworkChoice } from '../../shared/schema.ts';
import { inCidr, ipToInt, maskBits, cidrOf, sizeOf } from './addresses.ts';
import type { Gateway } from './gateway.ts';

export type AdapterType = NetworkChoice['type'];
export type Adapter = {
  name: string;
  ip: string;
  /** The network it is on, e.g. '10.0.0.0/24'. */
  cidr: string;
  /** '' for tunnels, which have none. */
  mac: string;
  type: AdapterType;
};

// Checked in order, because 'vEthernet' also looks like 'Ethernet' and 'br-lan' looks like one of Docker's bridges.
const NAMES: [AdapterType, RegExp][] = [
  ['wired', /^(br-lan|br\d+|vmbr\d+)$/i],
  ['virtual', /^(docker|br-|veth|virbr|vmnet|vboxnet|vnet|lxc|lxd|incus|cni|flannel|cali|podman|kube|dummy|ifb|waydroid|bridge1\d\d)|vethernet|vmware|virtualbox|hyper-v|\bwsl\b|virtual|npcap|\* \d+$/i],
  ['vpn', /^(wg|tun|tap|utun|ppp|ipsec|zt|feth|proton|mullvad|nebula|gpd|wt\d)|tailscale|wireguard|zerotier|openvpn|vpn|nordlynx|anyconnect|hamachi|netbird|warp|forti|tap-windows/i],
  ['wifi', /^(wl|ath\d|ra\d)|wi-?fi|wireless|drahtlos|sans fil|inal[aá]mbric|sem fio|senza fili|無線|无线|무선|беспровод/i],
  ['wired', /^(eth|en[opsxd\d]|em\d|p\d+p\d|bond|team|usb|lan)|ethernet|local area|réseau local|área local|以太网|イーサネット|이더넷|локальн/i],
];

export const adapterType = (name: string): AdapterType => NAMES.find(([, looksLike]) => looksLike.test(name))?.[0] ?? 'other';

/** Tunnels carry no hardware addresses, so there is no ARP table to read behind them. */
export const isTunnel = (a: Adapter): boolean => a.mac === '';

/** On a Mac 'en0' can be a cable or Wi-Fi. 'networksetup -listallhardwareports' knows which. */
export function parseHardwarePorts(text: string): Set<string> {
  return new Set([...text.matchAll(/^Hardware Port: (?:Wi-Fi|AirPort)\s*\nDevice: (\S+)/gm)].map((m) => m[1]));
}

export function readAdapters(list: NodeJS.Dict<NetworkInterfaceInfo[]>, wifi: Set<string> = new Set()): Adapter[] {
  return Object.entries(list).flatMap(([label, infos = []]) => infos.flatMap((i) => {
    const cidr = i.family === 'IPv4' && !i.internal ? cidrOf(i.address, i.netmask) : '';
    if (!cidr) return [];
    const name = label.replace(/:\d+$/, ''); // 'eth0:1' is a second address on eth0
    const mac = /^(00[:-]?){6}$/.test(i.mac) ? '' : i.mac.toLowerCase();
    const type = wifi.has(name) ? 'wifi' : adapterType(name);
    return [{ name, ip: i.address, cidr, mac, type: type === 'other' && !mac ? 'vpn' as const : type }];
  }));
}

const ORDER: AdapterType[] = ['wired', 'wifi', 'other', 'vpn', 'virtual'];
const LIKELY: Record<AdapterType, number> = { wired: 50, wifi: 45, other: 20, vpn: 8, virtual: 0 };
const HAS_WAY_OUT = 35;
const LAST_RESORT = -200;

export const isSelfAssigned = (cidr: string): boolean => cidr.startsWith('169.254.');

/** The router on a network, or ''. */
export function gatewayOn(cidr: string, adapters: Adapter[], gateways: Gateway[]): string {
  const here = (g: Gateway): boolean => adapters.some((a) => a.cidr === cidr && (a.name === g.adapter || a.ip === g.local));
  // A cloud server on a /32 reaches its router even though it is "outside" the network.
  const reachable = gateways.filter((g) => inCidr(g.ip, cidr) || (maskBits(cidr) === 32 && here(g)));
  return (reachable.find(here) ?? reachable[0])?.ip ?? '';
}

/** Best guess first. Exactly one is suggested. */
export function chooseNetworks(adapters: Adapter[], gateways: Gateway[]): NetworkChoice[] {
  const once = new Map<string, Adapter>();
  for (const a of [...adapters].sort((x, y) => ORDER.indexOf(x.type) - ORDER.indexOf(y.type))) if (!once.has(a.cidr)) once.set(a.cidr, a);
  const scored = [...once.values()].map((a) => {
    const gateway = gatewayOn(a.cidr, adapters, gateways);
    const size = sizeOf(a.cidr);
    // A self-assigned address means nobody is handing any out, so there is usually little to find.
    const alone = isSelfAssigned(a.cidr) || size === 1;
    const choice: NetworkChoice = { adapter: a.name, ip: a.ip, cidr: a.cidr, gateway, size, type: isSelfAssigned(a.cidr) ? 'other' : a.type, suggested: false };
    return { choice, score: LIKELY[a.type] + (gateway ? HAS_WAY_OUT : 0) + (alone ? LAST_RESORT : 0) };
  });
  scored.sort((x, y) => y.score - x.score || (ipToInt(x.choice.ip) ?? 0) - (ipToInt(y.choice.ip) ?? 0));
  return scored.map(({ choice }, i) => ({ ...choice, suggested: i === 0 }));
}
