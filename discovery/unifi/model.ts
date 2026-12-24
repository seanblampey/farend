// What a UniFi console knows, in one shape whichever half of it said so.
import { findModel } from '../../shared/library/index.ts';
import type { DeviceKind, Poe, PortKind } from '../../shared/schema.ts';
import { modelName } from './models.ts';

/**
 * The most of each thing that is read. The biggest switch has 54 ports, and the biggest places have a few thousand devices, so real
 * consoles never come near it. Whoever answers at a console's address can say anything, though.
 */
export const MOST = { sites: 1000, gear: 5000, clients: 50_000, ports: 256, portsInAll: 100_000, addresses: 512, heard: 4096, heardInAll: 1_000_000, announced: 64, lags: 128 };

/** The first of each, in the same order. */
export function onceEach<T>(list: T[], key: (x: T) => unknown): T[] {
  const seen = new Set<unknown>();
  return list.filter((x) => { const k = key(x); return !seen.has(k) && !!seen.add(k); });
}

export type GearPort = {
  idx: number;
  /** As printed on the front, or null when the console doesn't number its ports. */
  number: number | null;
  /** As the console shows it: 'Port 3', 'SFP+ 1', or whatever someone typed. '' when it doesn't say. */
  label: string;
  kind: PortKind; up: boolean; enabled: boolean;
  speed: number | null; maxSpeed: number | null;
  poe: Poe;
  /** Null when it is powering something and nobody says how much. */
  watts: number | null;
  errors: number | null;
  /** Every hardware address heard on it, on consoles that still say. */
  heard: string[];
  lldp: { mac: string; name: string; port: string } | null;
  /** The first of the ports it works as one with, or null. */
  group: number | null;
};

/** How a UniFi device reaches the rest of the network. */
export type Uplink = {
  /** The device it goes through, or '' when the console doesn't know that one, and that device's port. */
  to: string; port: number | null;
  /** Its own port. */
  from: number | null;
  /** Over the air, so there is no cable. */
  radio: boolean;
};

export type Gear = {
  mac: string;
  /** Every hardware address it uses, the main one first. */
  own: string[];
  ip: string; name: string; model: string; firmware: string; serial: string; online: boolean;
  kind: DeviceKind;
  ports: GearPort[];
  uplink: Uplink | null;
  /** Its own list of which UniFi devices are on which port. */
  below: { port: number; mac: string }[];
};

export type Client = {
  mac: string; ip: string; name: string; maker: string;
  /** The switch and port, or the access point, it is on. */
  on: { mac: string; port: number | null } | null;
  wifi: boolean;
  /** An access point has heard it. Consoles call things wired for a while after they leave the Wi-Fi. */
  wasOnWifi: boolean;
  network: string; vlan: number | null;
};

export type SiteAnswer = { gear: Gear[]; clients: Client[] };

/** Consoles call these switches or access points too, because they have a network port or a radio. */
const NOT_NETWORK: [RegExp, DeviceKind][] = [[/^UPS\b/i, 'ups'], [/^USP\W(PDU|plug|strip)/i, 'pdu'], [/^USP\WRPS/i, 'other'], [/^(U5G|UCI)\b/i, 'modem']];

/** The library knows most models. For one it hasn't met, go by its name, then by what the console says it does. */
export function whatItIs(code: string, does: 'gateway' | 'switch' | 'access-point' | 'other'): { model: string; kind: DeviceKind } {
  const model = modelName(code);
  return { model, kind: findModel('Ubiquiti', model)?.kind ?? NOT_NETWORK.find(([r]) => r.test(model))?.[1] ?? (does === 'gateway' ? 'router' : does) };
}

/** Fastest speed for each kind of socket, by the names both halves use. */
const SOCKETS: Record<string, [PortKind, number]> = {
  RJ45: ['rj45', 1000], GE: ['rj45', 1000], FE: ['rj45', 100], '2P5GE': ['rj45', 2500], '5GE': ['rj45', 5000], '10GE': ['rj45', 10_000],
  SFP: ['sfp', 1000], SFPPLUS: ['sfp', 10_000], 'SFP+': ['sfp', 10_000], SFP28: ['sfp', 25_000], 'QSFP+': ['qsfp', 40_000], QSFP28: ['qsfp', 100_000],
};
export function socketOf(said: string, label = ''): { kind: PortKind; top: number | null } {
  const known = SOCKETS[said.toUpperCase()];
  if (known) return { kind: known[0], top: known[1] };
  const words = `${said} ${label}`;
  return { kind: /qsfp/i.test(words) ? 'qsfp' : /sfp/i.test(words) ? 'sfp' : 'rj45', top: null };
}
