// Which of a device's many "interfaces" are sockets you can put a cable in, and which number is printed beside each.
import type { PortKind } from '../../shared/schema.ts';
import { INTERFACES, LAG_GROUP, STACK } from './oids.ts';
import type { Device } from './session.ts';
import { asMac, asNumber, asText } from './values.ts';
import { walk, walkAll } from './walk.ts';

export type Interface = {
  index: number;
  /** Short name such as 'Gi1/0/17', and the longer description. */
  name: string; about: string;
  alias: string; type: number; mac: string;
  enabled: boolean; up: boolean;
  /** The part that holds it isn't fitted. */
  missing: boolean;
  /** Mb/s it says it runs at, even when nothing is plugged in. Null when it doesn't say. */
  speed: number | null;
  errors: number | null;
};

const ETHERNET = new Set([6, 7, 26, 62, 69, 117]);
const GROUP = 161; // several ports working as one
const FASTEST = 800_000;

function speedOf(fast: number | null, slow: number | null): number | null {
  const mbps = fast ? (fast > FASTEST ? fast / 1e6 : fast) : slow === 4_294_967_295 ? 10_000 : (slow ?? 0) / 1e6; // the older counter stops at 4.3 Gb
  return mbps >= 1 && mbps <= FASTEST ? Math.round(mbps) : null;
}

export async function readInterfaces(device: Device): Promise<Interface[]> {
  const c = await walkAll(device, INTERFACES, 4096);
  // Cut off before it said which ports are up: showing them all as empty would be wrong.
  if (device.done && c.state.size < c.type.size) return [];
  const rows = new Set([...c.type.keys(), ...c.about.keys(), ...c.name.keys()].map(Number).filter(Number.isSafeInteger));
  return [...rows].sort((a, b) => a - b).map((index) => {
    const row = String(index);
    const [bad, sent] = [asNumber(c.errorsIn.get(row)), asNumber(c.errorsOut.get(row))];
    const state = asNumber(c.state.get(row));
    return {
      index, name: asText(c.name.get(row), 120), about: asText(c.about.get(row)), alias: asText(c.alias.get(row)),
      type: asNumber(c.type.get(row)) ?? 0, mac: asMac(c.mac.get(row)),
      enabled: asNumber(c.enabled.get(row)) !== 2, up: state === 1, missing: state === 6,
      speed: speedOf(asNumber(c.fastSpeed.get(row)), asNumber(c.speed.get(row))),
      errors: bad === null && sent === null ? null : (bad ?? 0) + (sent ?? 0),
    };
  });
}

/* ------------------------------------------------------------------ telling sockets from the rest */

/** Things that call themselves network ports but exist only in software, or are radios, or are wired up inside the box. */
const NOT_A_SOCKET = /^(vlan|vl\d|vif|svi|lo(opback)?[ _-]?\d*$|null|nu\d|tun|tu\d|gre|erspan|sit\d|ip6|ppp|wg\d|tap|veth|docker|br(-\w+|\d+|idge\w*)$|virbr|bond|lag|link aggregate|trk|trunk|po\d|port-?channel|eth-trunk|bridge-aggregation|bundle|ae\d|irb|vme|switch\d+$|cpu|dummy|ifb|teql|miireg|imq|wlan|wifi|wl[ps]?\d|ath\d|rai?\d|vap|uap\d|radio|appgig|ap\d\/|bluetooth|stack|unrouted|internal-data|eobc|usb|control)/i;
const GROUP_NAME = /^(po\d|port-?channel|trk|lag|link aggregate|bond|ae\d|eth-trunk|bridge-aggregation|bundle)/i;

/** Everything a device calls its interfaces. */
export const namesOf = (all: Interface[]): Set<string> => new Set(all.flatMap((i) => [i.name, i.about]));

export function isSocket(i: Interface, names: ReadonlySet<string>, bridged: ReadonlySet<number>): boolean {
  // A few cheap switches call their ports 'other'. Being in the bridge table gives them away.
  if (i.missing || !(ETHERNET.has(i.type) || (i.type <= 1 && bridged.has(i.index)))) return false;
  if ([i.name, i.about].some((n) => NOT_A_SOCKET.test(n))) return false;
  if (/^qsfp\w*?-?\d+-[2-9]$/i.test(i.name)) return false; // the other lanes of a QSFP socket already counted
  // 'eth0.10' is a VLAN riding on eth0, not another socket.
  const parent = /^(.+)\.\d+$/.exec(i.name || i.about)?.[1];
  return !parent || !names.has(parent);
}

/** Which ports work as one: the member's index to the group's. */
export async function readGroups(device: Device, all: Interface[]): Promise<Map<number, number>> {
  const groups = new Set(all.filter((i) => i.type === GROUP || GROUP_NAME.test(i.name) || GROUP_NAME.test(i.about)).map((i) => i.index));
  const out = new Map<number, number>();
  for (const [row, value] of await walk(device, LAG_GROUP, 4096)) if (groups.has(Number(value))) out.set(Number(row), Number(value));
  if (groups.size) {
    for (const row of (await walk(device, STACK, 8192)).keys()) {
      const [upper, lower] = row.split('.').map(Number);
      if (groups.has(upper) && !groups.has(lower) && !out.has(lower)) out.set(lower, upper);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ the front of the box */

/** Sockets named for a job, not a number. */
const NAMED = /^(wan|dmz|mgmt|management|m-?gig|meth|oob|ha|aux|console|service|me\d|fxp|em\d|ma\d)/i;

/** 'Gi2/0/17' is number 17 on '2/0'. Works for '17', 'A1', 'Port 17 on Unit 2', 'Slot: 0 Port: 17 Gigabit' and 'ge-0/0/16' too. */
export function readNumber(i: Pick<Interface, 'name' | 'about'>): { on: string; number: number | null } {
  if (NAMED.test(i.name) || NAMED.test(i.about)) return { on: '', number: null };
  for (const text of [i.about, i.name]) {
    const m = /\bport\s*[:#]?\s*(\d{1,4})\b(?!\s*[/:]\s*\d)/i.exec(text);
    if (m) return { on: /\b(?:unit|slot|switch)\s*[:#]?\s*(\d+)/i.exec(text)?.[1] ?? '', number: Number(m[1]) };
  }
  for (const text of [i.name, i.about]) {
    const bare = text.replace(/^\d+GE(?=\d+\/)/i, '').replace(/^q?sfp(plus|28|56|dd)?-?/i, '').replace(/^(\d+)-1$/, '$1');
    const m = /^.*?((?:[A-Z]|\d+(?:[/:.]\d+)*[/:.])?)(\d+)$/.exec(bare);
    if (m) return { on: m[1].replace(/[/:.]$/, ''), number: Number(m[2]) };
  }
  return { on: '', number: null };
}

/** What the name says about speed and socket. Copper that runs faster than a gigabit has names of its own. */
const NAMED_SPEEDS: [RegExp, number, PortKind | null][] = [
  [/^(four-?hundred|400ge)/i, 400_000, 'qsfp'], [/^(two-?hundred|200ge)/i, 200_000, 'qsfp'], [/^(hundred|hu\d|hge|100ge|qsfp28)/i, 100_000, 'qsfp'],
  [/^(forty|fo\d|fge|40g|qsfp)/i, 40_000, 'qsfp'], [/^(twenty-?five|twe\d|wge|25ge|sfp28)/i, 25_000, 'sfp'],
  [/^(ten-?gig|te\d|xge|xgig|xe-|10g|sfp-?sfpplus|sfp\+)|\d 10g\b/i, 10_000, 'sfp'],
  [/^(five-?gig|fi\d)/i, 5000, 'rj45'], [/^(two-?gig|tw\d|2\.5g|smartrate|multige|mge-)/i, 2500, 'rj45'],
  [/^(gig|gi\d|ge[-\d]|g\d)|\d gigabit\b/i, 1000, null], [/^(fast|fa\d|fe[-\d])/i, 100, 'rj45'], [/^sfp/i, 1000, 'sfp'],
];

export type Socket = Interface & { kind: PortKind; number: number | null; on: string; maxSpeed: number | null };

export type Clues = {
  /** Ports that can power things. Fibre can't, so these are always copper. */
  poe: ReadonlySet<number>;
  /** Ports whose parts list mentions SFP. */
  sfp: ReadonlySet<number>;
  /** Everything in the bridge table. */
  bridged: ReadonlySet<number>;
};

export function readSockets(all: Interface[], clues: Clues): Socket[] {
  const names = namesOf(all);
  const sockets = all.filter((i) => isSocket(i, names, clues.bridged)).map((i) => {
    const named = NAMED_SPEEDS.find(([re]) => re.test(i.name) || re.test(i.about));
    return { ...i, ...readNumber(i), named: named?.[1] ?? null, namedKind: named?.[2] ?? null };
  });
  const bySlot = Map.groupBy(sockets, (s) => s.on);
  // Cisco's 'Fa0' or 'Gi0/0', on its own beside a full set, is the management port round the back.
  for (const s of sockets) if (s.number === 0 && bySlot.get(s.on)!.length === 1 && sockets.length > 8) s.number = null;
  const out = sockets.map((s) => {
    const words = `${s.name} ${s.about}`;
    const mates = bySlot.get(s.on)!;
    const kind = ((): PortKind => {
      if (/qsfp|\bcfp/i.test(words)) return 'qsfp';
      if (/sfp|xfp|gbic|fib(er|re)|optic/i.test(words)) return 'sfp';
      if (clues.poe.has(s.index)) return 'rj45';
      if (s.namedKind) return s.namedKind;
      if (clues.sfp.has(s.index)) return 'sfp';
      if ((s.speed ?? 0) >= 40_000) return 'qsfp';
      if ((s.speed ?? 0) >= 10_000) return 'sfp';
      return isAddOn(s, bySlot) || isAtTheEnd(s, mates) ? 'sfp' : 'rj45';
    })();
    return { ...s, kind };
  });
  const alike = (s: { kind: PortKind; on: string }): string => `${s.kind} ${s.on}`;
  const proven = new Map([...Map.groupBy(out, alike)].map(([key, some]) => [key, provenSpeed(some)]));
  return out.map(({ named, namedKind: _, ...s }) => {
    const max = Math.max(named ?? proven.get(alike(s)) ?? 0, s.up ? s.speed ?? 0 : 0);
    return { ...s, maxSpeed: max || null };
  });
}

/** 'Gi1/1/1' beside 'Gi1/0/1' to 'Gi1/0/48' is on a small add-on card, and those take SFPs. */
function isAddOn(s: { on: string }, bySlot: Map<string, unknown[]>): boolean {
  const [unit, slot] = s.on.split('/');
  return slot === '1' && (bySlot.get(`${unit}/0`)?.length ?? 0) >= 8;
}

/** Most switches have 8, 16, 24 or 48 copper ports and then 2 or 4 SFPs, numbered on from them. */
function isAtTheEnd(s: { name: string; number: number | null }, mates: { number: number | null }[]): boolean {
  if (s.number === null || mates.length > 64 || /^eth/i.test(s.name)) return false; // routers name theirs eth0, ether1, and mostly have none
  const numbers = new Set(mates.map((m) => m.number).filter((n) => n !== null));
  const extra = numbers.size % 8;
  if (numbers.size < 10 || (extra !== 2 && extra !== 4)) return false;
  return s.number > [...numbers].sort((a, b) => a - b)[numbers.size - extra - 1];
}

/** With no speed in the name, go by what the ports beside it manage. Faster than a gigabit needs half of them to agree, as a few ports are often special. */
function provenSpeed(alike: { speed: number | null; up: boolean }[]): number | null {
  const speeds = alike.map((x) => x.speed ?? 0).filter((n) => n >= 1000).sort((a, b) => b - a);
  const fast = speeds.filter((n) => n > 1000);
  if (fast.length >= 2 && fast.length * 2 >= speeds.length) return fast[Math.ceil(speeds.length / 2) - 1] ?? 1000;
  return speeds.length >= 2 ? 1000 : null;
}
