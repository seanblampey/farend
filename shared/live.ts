// Where the written record meets what the network says right now.
// STUB: signatures are final, bodies are being built. See docs/DESIGN.md.
import type { Host, Op, ScanReport, SeenLink, Site, SiteLive, SwitchPort, SwitchView, Template } from './schema.ts';

/** Something on screen a person can jump to. */
export type Target =
  | { type: 'site' }
  | { type: 'rack'; id: string }
  | { type: 'device'; id: string }
  | { type: 'port'; deviceId: string; portId: string }
  | { type: 'cable'; id: string }
  | { type: 'host'; key: string };

export type HostMatch = {
  /** deviceId to the host on the network that is that device. */
  host: Map<string, Host>;
  /** host key to the deviceId it is recorded as. */
  device: Map<string, string>;
};

/** Pairs recorded devices with hosts on the network: by hardware address, then IP address, then name. Never pairs one host with two devices. */
export function matchHosts(_site: Site, _live: SiteLive): HostMatch {
  return { host: new Map(), device: new Map() };
}

/** What a recorded switch says about itself, when it has been asked. */
export function switchFor(_site: Site, _live: SiteLive, _deviceId: string): SwitchView | null { return null; }

/** Lines up a switch's own list of ports with the ports printed on the equipment: portId to SwitchPort. */
export function matchPorts(_template: Template, _view: SwitchView): Map<string, SwitchPort> { return new Map(); }

export type PortLive = {
  /** 'off' is switched off on purpose; 'unknown' means nobody has told us. */
  state: 'up' | 'down' | 'off' | 'unknown';
  /** Linked, but slower than both ends should manage. */
  slow: boolean;
  /** Delivering power over the cable right now. */
  powering: boolean;
  port: SwitchPort | null;
  /** Hosts the switch can see through this port. */
  seen: Host[];
  link: SeenLink | null;
};
export function portLive(_site: Site, _live: SiteLive, _deviceId: string, _portId: string): PortLive {
  return { state: 'unknown', slow: false, powering: false, port: null, seen: [], link: null };
}

export type DeviceLive = {
  /** 'quiet' answered before and does not now; 'unknown' has never been matched to anything on the network. */
  state: 'up' | 'quiet' | 'unknown';
  host: Host | null;
};
export function deviceLive(_site: Site, _live: SiteLive, _deviceId: string): DeviceLive { return { state: 'unknown', host: null }; }

export type Suggestion = {
  /** The same finding keeps the same id between scans, so a 'no' sticks. */
  id: string;
  kind:
    | 'new-device' // on the network, not in the record
    | 'new-cable' // a switch proves a connection nobody wrote down
    | 'different-far-end' // the record says one thing, the switch sees another
    | 'moved' // the same device is now on another port
    | 'slow-link' // linked slower than it should be
    | 'quiet' // a watched device has stopped answering
    | 'new-address' // same hardware, new IP address
    | 'details' // the network knows a serial, model or name the record is missing
    | 'loop'; // two ways round between the same gear
  /** One plain sentence: 'Till 3 has stopped answering'. */
  title: string;
  /** What the record says against what the network says. */
  detail: string;
  because: string[];
  confidence: 'certain' | 'likely' | 'guess';
  tone: 'fault' | 'look' | 'tidy';
  /** What saying yes does to the record. Empty when there is nothing to change, only something to fix. */
  ops: Op[];
  /** The button's words: 'Add to the record', 'Update the record'. '' when ops is empty. */
  action: string;
  about: Target;
};
/** Everything worth a person's attention, most important first. Leaves out dismissed ones and hidden hosts. */
export function suggestions(_site: Site, _live: SiteLive): Suggestion[] { return []; }

/** Folds a finished scan into what we already knew: keeps first-seen dates, marks the silent as offline. */
export function mergeScan(live: SiteLive, report: ScanReport): SiteLive {
  const { hosts, switches, links, ...lastScan } = report;
  return { ...live, hosts, switches, links, lastScan };
}

/** A handover note in plain sentences, for the top of a site. Pieces with `to` are links. */
export type Sentence = { tone: 'good' | 'plain' | 'look' | 'fault'; parts: (string | { text: string; to: Target })[] };
export function handover(_site: Site, _live: SiteLive, _now: string): Sentence[] { return []; }
