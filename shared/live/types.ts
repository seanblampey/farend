// What comes out of comparing the record with the network. Everyone else gets these from ../live.ts.
import type { Host, Op, SeenLink, SwitchPort } from '../schema.ts';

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

export type PortLive = {
  /** 'off' is switched off on purpose; 'unknown' means nobody has told us. */
  state: 'up' | 'down' | 'off' | 'unknown';
  /** Linked, but slower than both ends should manage. */
  slow: boolean;
  /** Delivering power over the cable right now. */
  powering: boolean;
  port: SwitchPort | null;
  /** The recorded port that says all this: this one on a switch, or else the one that sees it. */
  from: { deviceId: string; portId: string } | null;
  /** Hosts the switch can see through this port. */
  seen: Host[];
  link: SeenLink | null;
};

export type DeviceLive = {
  /** 'quiet' answered before and does not now; 'unknown' has never been matched to anything on the network. */
  state: 'up' | 'quiet' | 'unknown';
  host: Host | null;
};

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

/** A handover note in plain sentences, for the top of a site. Pieces with `to` are links, and those with `list` open the devices or cables that nobody has confirmed. */
export type Sentence = { tone: 'good' | 'plain' | 'look' | 'fault'; parts: (string | { text: string; to: Target } | { text: string; list: 'devices' | 'cables' })[] };
