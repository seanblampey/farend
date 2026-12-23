// Looks at a network and reports what is on it. Runs with an ordinary user account: no admin rights needed.
//
// There are eight steps, always in the same order. A step that goes wrong is marked as such, and the rest carry on with
// whatever there is.
import { type Advice, type Host, type NetworkChoice, type NewCredential, ScanReport, SeenLink, type Stage, type StageId, SwitchView, type Vantage } from '../shared/schema.ts';
import { newId, nowIso } from '../shared/make.ts';
import { count } from '../shared/words.ts';
import { adviseOn } from './fingerprint/advice.ts';
import { type Book, openBook } from './fingerprint/book.ts';
import { tryDoors } from './fingerprint/doors.ts';
import { type OnFound, type Roster, openRoster } from './fingerprint/roster.ts';
import { askNames } from './names/index.ts';
import { clean } from './names/text.ts';
import { type TargetPlan, inPlan, intToIp, isLoopback, planTargets, touchesNetwork } from './net/addresses.ts';
import { ScanError } from './net/errors.ts';
import type { Gateway } from './net/gateway.ts';
import { type Grouped, isHere } from './net/group.ts';
import { type Adapter, chooseNetworks, gatewayOn, isTunnel } from './net/interfaces.ts';
import { type Ended, type Move, skip, trackProgress } from './net/progress.ts';
import { type Swept, sweep } from './net/sweep.ts';
import { type System, realSystem } from './net/system.ts';
import { checkStopped, orStop, pause } from './net/timing.ts';
import { askSwitches } from './switches.ts';
import { workOutLinks } from './topology.ts';

export { ScanError };
/** Checks one saved login. `address` is required for SNMP and ignored for UniFi, which carries its own. */
export { testCredential } from './switches.ts';

export type ScanOptions = {
  targets: string[];
  speed: 'gentle' | 'normal';
  services: boolean;
  /** Logins for asking switches what is plugged in. Never logged and never put in the report. */
  credentials: NewCredential[];
  signal?: AbortSignal;
  onStages?: (stages: Stage[]) => void;
  /** Called as each device turns up, with the best name so far, and again when there is a better one. */
  onFound?: OnFound;
  /** Allow addresses that belong to the public internet. Off unless the person running Farend turned it on. */
  allowPublic?: boolean;
  /** Called when a step goes wrong and the scan carries on without it. For a log, not for people. */
  onProblem?: (step: StageId, problem: unknown) => void;
};

/** The parts of a scan that tests swap for pretend ones. */
export type Parts = { system: System; askSwitches: typeof askSwitches; workOutLinks: typeof workOutLinks };

/** Networks this machine is connected to, best guess first. */
export async function listNetworks(system: System = realSystem()): Promise<NetworkChoice[]> {
  return chooseNetworks(await system.adapters(), await system.gateways().catch(() => []));
}

/** Runs all eight steps. Rejects with ScanError (plain message) for bad targets, or an AbortError when stopped. */
export const runScan = (options: ScanOptions): Promise<ScanReport> => scanWith(options, { system: realSystem(), askSwitches, workOutLinks });

/* ------------------------------------------------------------------ one scan */

/** What a scan knows as it goes along. Each step reads what came before and adds its own. */
type Scan = {
  o: ScanOptions;
  parts: Parts;
  plan: TargetPlan;
  startedAt: string;
  roster: Roster;
  adapters: Adapter[];
  gateways: Gateway[];
  /** The networks this computer is on that are being looked at. */
  here: Adapter[];
  asked: Swept['asked'];
  pingMissing: boolean;
  /** When the first address was called. */
  began: number;
  grouped: Grouped;
  ipv6: Map<string, string[]>;
  book: Book | null;
  hosts: Host[];
  switches: SwitchView[];
  links: SeenLink[];
  problems: string[];
  advice: Advice[];
};

const STEPS: [id: StageId, sorry: string, work: (s: Scan, move: Move) => Promise<Ended>][] = [
  ['network', 'Couldn’t read this computer’s network settings', findNetworks],
  ['sweep', 'Couldn’t call every address', callEveryone],
  ['addresses', 'Couldn’t read hardware addresses', readAddresses],
  ['names', 'Couldn’t finish asking for names', askForNames],
  ['services', 'Couldn’t finish looking for open doors', lookForDoors],
  ['switches', 'Couldn’t finish asking the switches', askTheSwitches],
  ['cables', 'Couldn’t work out the cables', matchCables],
  ['kinds', 'Couldn’t work out what everything is', describeEverything],
];

export async function scanWith(o: ScanOptions, parts: Parts): Promise<ScanReport> {
  checkStopped(o.signal);
  const s: Scan = {
    o, parts, plan: planTargets(o.targets, o.allowPublic), startedAt: nowIso(), roster: openRoster(parts.system, o.onFound),
    adapters: [], gateways: [], here: [], asked: { near: 0, far: 0, tunnel: 0 }, pingMissing: false, began: 0,
    grouped: { devices: [], standIns: [], turnedAway: 0 }, ipv6: new Map(), book: null, hosts: [], switches: [], links: [], problems: [], advice: [],
  };
  const progress = trackProgress(o);
  try {
    for (const [id, sorry, work] of STEPS) await progress.step(id, sorry, (move) => work(s, move));
    return ScanReport.parse({
      id: newId('scan'), startedAt: s.startedAt, finishedAt: nowIso(), vantage: vantage(s), stages: progress.stages(),
      hosts: s.hosts.slice(0, 20_000), switches: s.switches.slice(0, 1000), links: s.links.slice(0, 50_000), advice: s.advice.slice(0, 32),
    });
  } finally { progress.close(); }
}

/* Small questions several steps ask. */
const near = (s: Scan): Adapter[] => s.here.filter((a) => !isTunnel(a));
const wayOut = (s: Scan, a: Adapter): string => gatewayOn(a.cidr, s.adapters, s.gateways);
const regroup = (s: Scan): Grouped => (s.grouped = s.roster.regroup(s.gateways.map((g) => g.ip), s.asked.far + s.asked.tunnel));
const readArp = async (s: Scan): Promise<Map<string, string>> => new Map((await s.parts.system.readArp(s.o.signal)).map((e) => [e.ip, e.mac]));
const isLocal = (s: Scan): boolean => s.plan.ranges.every((r) => isLoopback(intToIp(r.from)) && isLoopback(intToIp(r.to)));

/** Where the scan was run from. For a network further away, that is the adapter leading there. */
function vantage(s: Scan): Vantage {
  const best = chooseNetworks(s.adapters, s.gateways)[0]?.adapter;
  const from = s.here.length ? s.here : s.adapters.filter((a) => a.name === best);
  return {
    machine: clean(s.parts.system.machine, 120), targets: s.plan.labels.slice(0, 256),
    networks: from.slice(0, 32).map((a) => ({ adapter: clean(a.name, 80), ip: a.ip, cidr: a.cidr, gateway: wayOut(s, a) })),
  };
}

/** Keeps whatever fits the report. Switches say odd things, and one odd thing must not cost us the rest. */
function whatFits<T>(s: Scan, step: StageId, shape: { safeParse(x: unknown): { success: true; data: T } | { success: false; error: unknown } }, list: T[]): T[] {
  return list.flatMap((x) => {
    const read = shape.safeParse(x);
    if (read.success) return [read.data];
    s.o.onProblem?.(step, read.error);
    return [];
  });
}

/* ------------------------------------------------------------------ the eight steps */

async function findNetworks(s: Scan): Promise<Ended> {
  const { parts: { system }, plan, o: { signal } } = s;
  s.adapters = await system.adapters(signal);
  s.here = s.adapters.filter((a) => touchesNetwork(plan, a.cidr));
  s.gateways = await system.gateways(signal);
  const names = [...new Set(s.here.map((a) => a.cidr))];
  if (names.length) return { note: `On ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}` };
  return { note: isLocal(s) ? 'This computer itself' : 'Reached through a router' };
}

async function callEveryone(s: Scan, move: Move): Promise<Ended> {
  const { parts: { system }, plan, roster, o: { speed, signal } } = s;
  s.began = performance.now();
  const { answers, asked, pingMissing } = await sweep({
    system, plan, adapters: s.here, speed, signal, onAnswer: roster.see,
    onProgress: (part, note) => move(part, plan.big ? `${note}. A range this big takes a while.` : note),
  });
  for (const [ip, a] of answers) roster.answers.set(ip, a);
  Object.assign(s, { asked, pingMissing });
  return { note: `${[...answers.values()].filter(isHere).length.toLocaleString('en-AU')} answered` };
}

async function readAddresses(s: Scan): Promise<Ended> {
  const { parts: { system }, roster, o: { signal } } = s;
  regroup(s);
  if (!near(s).length) return skip('Can’t be seen from here');
  const table = await readArp(s);
  for (const a of roster.answers.values()) a.mac ||= table.get(a.ip) ?? '';
  const ours = new Set(near(s).map((a) => a.name));
  // Addresses starting with fe80 only mean something on the cable they are used on.
  for (const e of await system.readIpv6(signal).catch(() => [])) if (ours.has(e.adapter) && !/^fe[89ab]/i.test(e.ip)) s.ipv6.set(e.mac, [...s.ipv6.get(e.mac) ?? [], e.ip].slice(0, 8));
  const known = regroup(s).devices.filter((d) => d.mac);
  const makers = new Set(known.map(roster.makerOf).filter(Boolean)).size;
  return { note: `${count(known.length, 'hardware address', 'hardware addresses')}${makers ? `, ${count(makers, 'maker')}` : ''}` };
}

async function askForNames(s: Scan, move: Move): Promise<Ended> {
  const { parts: { system }, plan, roster, o: { speed, signal } } = s;
  const { late } = await askNames({
    system, live: regroup(s).devices.flatMap((d) => d.ips), wanted: (ip) => inPlan(ip, plan), adapters: near(s), gateways: [...new Set(near(s).map((a) => wayOut(s, a)).filter(Boolean))],
    speed, signal, onClue: roster.hear, onProgress: move,
  });
  // Asleep during the sweep, awake now.
  const table = late.length ? await readArp(s).catch(() => new Map<string, string>()) : null;
  for (const ip of late) roster.answers.set(ip, { ip, mac: table?.get(ip) ?? '', rtt: null, signs: new Set(['spoke']) });
  const { devices } = regroup(s);
  return devices.length ? { note: `${devices.filter(roster.nameOf).length} of ${count(devices.length, 'device')} gave a name` } : skip('Nobody to ask');
}

async function lookForDoors(s: Scan, move: Move): Promise<Ended> {
  const { parts: { system }, roster, o: { speed, signal, services } } = s;
  if (!services) return skip('You chose to leave this out');
  const hosts = regroup(s).devices.flatMap((d) => (d.ips.length ? [{ ip: d.ips[0], maker: roster.makerOf(d), near: d.mac !== '' }] : []));
  if (!hosts.length) return skip('Nobody to visit');
  const found = await tryDoors({ system, hosts, speed, signal, onClue: roster.hear, onProgress: move });
  return { note: `${count(new Set(found.map((c) => c.ip)).size, 'device')} with something open` };
}

/** Long enough for any computer to notice that a neighbour it remembers has gone: it waits 5 s, then asks 3 more times. */
const FORGETS = 9000;

/** Leaves out devices this computer only remembered and that never said a word, unless they are still there after all. */
async function checkQuietOnes(s: Scan): Promise<void> {
  const quiet = regroup(s).devices.filter((d) => d.doubtful).flatMap((d) => d.ips);
  if (!quiet.length) return;
  await pause(Math.max(0, s.began + FORGETS * s.parts.system.patience - performance.now()), s.o.signal);
  const table = await readArp(s).catch(() => null);
  if (table) for (const ip of quiet) if (table.has(ip)) s.roster.answers.get(ip)?.signs.add('arp'); else s.roster.answers.delete(ip);
  regroup(s);
}

async function askTheSwitches(s: Scan, move: Move): Promise<Ended> {
  const { parts: { system, askSwitches }, plan, roster, o: { credentials, speed, signal, onProblem } } = s;
  await checkQuietOnes(s);
  const book = s.book = openBook({
    found: s.grouped.devices, clues: roster.clues, ipv6: s.ipv6, called: (ip) => inPlan(ip, plan), gateways: s.gateways.map((g) => g.ip), machine: system.machine,
    own: new Map(s.adapters.filter((a) => a.mac).map((a) => [a.mac, a.ip])), makerOf: roster.makerOf, onProblem: (e) => onProblem?.('kinds', e),
  });
  const hosts = book.hosts(s.startedAt);
  if (!hosts.length && !credentials.length) return skip('Nobody to ask');
  const told = await orStop(askSwitches({ hosts, credentials, speed, signal, onProgress: move }), signal);
  s.problems = told.problems;
  book.hear(told.hints);
  s.switches = book.seat(whatFits(s, 'switches', SwitchView, told.switches));
  const [everyone, described] = [book.entries(), book.hosts(s.startedAt)];
  const total = everyone.filter((e) => e.online).length;
  everyone.forEach((e, i) => { if (e.online) roster.introduce(described[i], e.keys, total); });
  const ports = s.switches.reduce((n, v) => n + v.ports.filter((p) => p.up).length, 0);
  return { note: s.switches.length ? `${count(s.switches.length, 'switch', 'switches')}, ${count(ports, 'port')} in use` : 'None would say' };
}

async function matchCables(s: Scan): Promise<Ended> {
  if (!s.book || !s.switches.length) return skip('Needs a switch that answers');
  const hosts = s.book.hosts(s.startedAt);
  const keys = new Set(hosts.map((h) => h.key));
  s.links = whatFits(s, 'cables', SeenLink, s.parts.workOutLinks(hosts, s.switches)).filter((l) => keys.has(l.switchKey) && keys.has(l.hostKey));
  return { note: `${count(s.links.length, 'device')} matched to a port` };
}

async function describeEverything(s: Scan): Promise<Ended> {
  const { parts: { system }, plan, grouped, asked, pingMissing, problems } = s;
  s.hosts = s.book?.hosts(s.startedAt) ?? [];
  const own = new Set(s.book?.entries().filter((e) => e.self).flatMap((e) => [...e.keys]));
  s.advice = adviseOn({
    platform: process.platform, inside: system.inside, addresses: s.adapters.map((a) => a.ip),
    networks: s.here.map((a) => ({ cidr: a.cidr, ip: a.ip, gateway: wayOut(s, a), tunnel: isTunnel(a) })), targets: plan.labels, loopback: isLocal(s) && !s.here.length, big: plan.big,
    asked, pingMissing, standIns: grouped.standIns, turnedAway: grouped.turnedAway, hosts: s.hosts, own, asking: s.switches.length, problems,
  });
  return { note: `${s.hosts.filter((h) => h.kind !== 'other').length} of ${count(s.hosts.length, 'device')} recognised` };
}
