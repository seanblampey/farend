// What a pretend device is like, in plain data that can be written to a file and played by play.ts.
import { readFileSync } from 'node:fs';
import type { Announcement, Description, Fact } from '../../discovery/net/testing/packets.ts';
import type { SimSwitch, SnmpOptions } from '../sim/snmp-switch.ts';
import type { UnifiOptions } from '../sim/unifi-console.ts';

export type Web = {
  title?: string; server?: string; secure?: boolean; status?: number; headers?: Record<string, string>; body?: string; certificate?: string;
  /** Takes the question and never answers. */
  never?: boolean;
  /** Answers with a page that has no end. */
  endless?: boolean;
};

export type Thing = {
  ip: string; mac: string; also?: string[];
  /** Ignores ping, as Windows computers do. */
  quiet?: boolean;
  /** Has a firewall that lets nothing in. Only ARP gives it away. */
  deaf?: boolean;
  /** Switched off: not even ARP. */
  away?: boolean;
  /** This computer has only just spoken to it, so it is still in its table of neighbours. 'left' has been unplugged since. */
  met?: 'stayed' | 'left';
  /** Answers questions to everyone from these addresses as well, though none of them is its own. */
  poses?: string[];
  /** The address it gives for itself in what it says, when that is not the truth. */
  claims?: string;
  web?: Record<number, Web>;
  /** Ports that speak first, and what they say. */
  says?: Record<number, string>;
  /** Ports that open and wait. */
  open?: number[];
  /** Ports that drip a byte at a time for ever. */
  drips?: number[];
  /** Its own name on mDNS, without '.local'. */
  host?: string;
  mdns?: Omit<Announcement, 'host' | 'ip'>[];
  netbios?: string;
  upnp?: Description & { port: number; server?: string };
  wsd?: { types: string; scopes?: string; computer?: string };
  ubiquiti?: Fact[];
  mikrotik?: Fact[];
  snmp?: { box: SimSwitch } & Pick<SnmpOptions, 'communities' | 'users' | 'versions' | 'quirks'>;
  /** Runs UniFi Network, on port 443. */
  unifi?: Pick<UnifiOptions, 'mode' | 'sites' | 'key'>;
  /** Passes a TCP port on to something listening on the lab's own loopback. */
  relay?: { port: number; to: number }[];
  /** Is a name server that knows these addresses: { '10.20.0.2': 'sbc-core.example' }. */
  names?: Record<string, string>;
  /** Sends broken packets to anyone who asks its name. */
  rubbish?: boolean;
};

/** Reads things back from a file, raw bytes included. */
export const readThings = (path: string): Thing[] =>
  JSON.parse(readFileSync(path, 'utf8'), (_k, v) => (v && v.type === 'Buffer' && Array.isArray(v.data) ? Buffer.from(v.data) : v)) as Thing[];

/** What the player saw, handed back at the end. */
export type Seen = { requests: string[]; printed: number; questions: number; writes: number; errors: string[] };
