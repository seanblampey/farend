// Asks everything on the network about itself over SNMP, and the switches among them what is plugged into each port.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ipToInt } from '../../shared/addresses.ts';
import type { Host, NewCredential } from '../../shared/schema.ts';
import { count, listOf } from '../../shared/words.ts';
import { isGroupMac, sharedBy } from '../net/mac.ts';
import { eachLimit } from '../net/timing.ts';
import type { HostHint, Told } from '../switches.ts';
import { mayAsk, TOO_FAR } from './allowed.ts';
import { type Answer, type Door, doorsFor, knock } from './knock.ts';
import { makerOf } from './makers.ts';
import { INTERFACES, IP_TO_INTERFACE } from './oids.ts';
import { describe, systemWords } from './others.ts';
import { bridgeMac, passesTrafficOn, readSwitch, type SwitchAnswer } from './read.ts';
import { type Device, type DeviceOptions, SnmpProblem, withDevice } from './session.ts';
import { asMac, asNumber } from './values.ts';

/** How hard to push. Gentle suits old or busy gear. */
const PACE = {
  normal: { atOnce: 48, knock: [700, 1200], reading: 8, timeout: 2000, patience: 60_000 },
  gentle: { atOnce: 12, knock: [1200, 2500], reading: 2, timeout: 4000, patience: 120_000 },
} as const satisfies Record<string, { atOnce: number; knock: [number, number]; reading: number; timeout: number; patience: number }>;
/** Each login being tried holds a socket open, and there are only so many. */
const MOST_SOCKETS = 192;
/** Most unknown addresses worth adding to a scan from one network's switches. */
const MOST_STRANGERS = 1000;
/** A port with more than this behind it leads to a whole other part of the network, not to things we missed. */
const CROWD = 8;
/** The most to keep of what all the switches say together. The network of a big campus has about a tenth of it. */
const MOST_KEPT = { macs: 1_000_000, arp: 250_000, heard: 25_000 };

export type SnmpAnswers = { found: Told[]; hints: HostHint[]; problems: string[] };
type Asked = Answer & { host: Host; ip: string };

const NOTHING: Omit<HostHint, 'mac' | 'ip'> = { name: '', source: 'snmp', maker: '', model: '', system: '', kind: null, wifiVia: '', because: '', online: true };

/** Only an address the scan was sent to. A device known by nothing but an IPv6 address is a router somewhere else. */
const addressOf = (h: Host): string => h.ips.find((ip) => isIP(ip) === 4 && mayAsk(ip)) ?? '';
/** A device with several addresses is known by the same one on every scan: one whose hardware address we saw, then the lowest. */
const steadier = (a: Asked, b: Asked): number => Number(!a.host.mac) - Number(!b.host.mac) || (ipToInt(a.ip) ?? Infinity) - (ipToInt(b.ip) ?? Infinity) || a.ip.localeCompare(b.ip);

export async function askSnmp(input: {
  hosts: Host[]; credentials: NewCredential[]; speed: 'gentle' | 'normal'; signal?: AbortSignal; onProgress?: (progress: number, note: string) => void;
}): Promise<SnmpAnswers> {
  const { signal, onProgress } = input;
  const pace = PACE[input.speed];
  const doors = doorsFor(input.credentials);
  const hosts = input.hosts.flatMap((host) => { const ip = host.online ? addressOf(host) : ''; return ip ? [{ host, ip }] : []; });

  const answered: Asked[] = [];
  const refusals = new Map<string, string[]>();
  let done = 0;
  await eachLimit(hosts, Math.max(4, Math.min(pace.atOnce, Math.floor(MOST_SOCKETS / doors.length))), signal, async ({ host, ip }) => {
    const { answer, refused } = await knock(ip, doors, [...pace.knock], { signal });
    if (answer) answered.push({ ...answer, host, ip });
    for (const saved of refused) refusals.set(saved, [...refusals.get(saved) ?? [], ip]);
    onProgress?.(0.4 * (++done / hosts.length), answered.length ? `${count(answered.length, 'device')} will answer questions` : `Asking ${count(hosts.length, 'device')} about themselves`);
  });

  const out: SnmpAnswers = { found: [], hints: [], problems: loginProblems(input.credentials, answered, refusals, hosts.length) };
  const devices = sameDevice(answered, (a) => (bridgeMac(a.nature) ? `${bridgeMac(a.nature)} ${a.hello.name}` : ''), (a) => a);
  const read: Read[] = [];
  const room = { ...MOST_KEPT };
  done = 0;
  await eachLimit(devices, pace.reading, signal, async ([main, ...aliases]) => {
    const one = await readOne(main, { signal, timeout: pace.timeout, patience: pace.patience });
    if (one.answer) keepWithin(one.answer, room);
    read.push({ main, aliases, ...one });
    onProgress?.(0.4 + 0.6 * (++done / devices.length), `Heard from ${main.hello.name || main.ip}`);
  });
  read.sort((a, b) => steadier(a.main, b.main));

  // Routers often have no bridge address to tell them by, so one may have been read twice.
  for (const [first, ...rest] of sameDevice(read, (r) => (r.answer?.own.length ? `${[...r.answer.own].sort().join()} ${r.main.hello.name}` : ''), (r) => r.main)) {
    add(out, first, [...first.aliases, ...rest.flatMap((r) => [r.main, ...r.aliases])]);
  }
  out.hints.push(...strangers(input.hosts, out, read));
  return out;
}

type Read = { main: Asked; aliases: Asked[]; answer: SwitchAnswer | null; mac: string; problem: string };

/** Leaves out whatever there is no more room for, and takes the rest off the room there is. */
export function keepWithin(answer: SwitchAnswer, room: typeof MOST_KEPT): void {
  const keep = <T>(what: keyof typeof MOST_KEPT, list: T[]): T[] => { const some = list.slice(0, room[what]); room[what] -= some.length; return some; };
  answer.arp = keep('arp', answer.arp);
  answer.heard = keep('heard', answer.heard);
  for (const p of answer.view?.ports ?? []) p.macs = keep('macs', p.macs);
}

/** Groups things that turn out to be one device, the steadiest address first. An empty key means it can't be told. */
function sameDevice<T>(list: T[], key: (x: T) => string, asked: (x: T) => Asked): T[][] {
  const groups = Map.groupBy(list, (x) => key(x) || Symbol('on its own'));
  return [...groups.values()].map((g) => [...g].sort((a, b) => steadier(asked(a), asked(b))));
}

async function readOne(a: Asked, options: DeviceOptions): Promise<Pick<Read, 'answer' | 'mac' | 'problem'>> {
  let mac = a.host.mac;
  try {
    return await withDevice(a.ip, a.door.login, options, async (device) => {
      mac ||= await macBehind(device, a.ip);
      const answer = passesTrafficOn(a.hello, a.nature) ? await readSwitch(device, a.hello, a.nature, a.host.key) : null;
      return { answer, mac: mac || (answer?.own[0] ?? ''), problem: '' };
    });
  } catch (e) {
    if (!(e instanceof SnmpProblem)) throw e;
    return { answer: null, mac, problem: `${a.hello.name || a.ip} answered at first and then stopped, so Farend could not read its ports.` };
  }
}

/** On the far side of a router we can't see hardware addresses, but the device itself knows which one goes with its IP address. */
async function macBehind(device: Device, ip: string): Promise<string> {
  if (isIP(ip) !== 4) return '';
  const index = asNumber((await device.get([`${IP_TO_INTERFACE}.${ip}`])).get(`${IP_TO_INTERFACE}.${ip}`));
  return index === null ? '' : asMac((await device.get([`${INTERFACES.mac}.${index}`])).get(`${INTERFACES.mac}.${index}`));
}

function add(out: SnmpAnswers, { main, answer, mac, problem }: Read, aliases: Asked[]): void {
  const view = answer?.view ?? null;
  const kind = answer?.kind ?? null;
  const said = describe(main.hello, main.nature);
  const about = {
    ...NOTHING, name: main.hello.name, maker: view?.maker || said.maker, model: view?.model || said.model,
    system: view ? systemWords(view.firmware && `Version ${view.firmware}`, view.serial) : said.system, kind: kind ?? said.kind,
    because: view ? `It told us about its ${count(view.ports.length, 'port')}` : kind === 'access-point' ? 'It has Wi-Fi radios and one network port' : said.because,
  };
  out.hints.push({ ...about, mac, ip: main.ip });
  for (const a of aliases) out.hints.push({ ...about, mac: a.host.mac, ip: a.ip, because: `It is another address of ${main.hello.name || main.ip}` });
  if (answer) {
    out.found.push({ view, own: [...new Set([...answer.own, ...aliases.map((a) => a.host.mac)].filter(Boolean))], mac });
    out.problems.push(...answer.problems);
  }
  if (problem) out.problems.push(problem);
}

/** What the switches know about everything else: neighbours that announced themselves, and addresses they have heard that the scan missed. */
function strangers(hosts: Host[], out: SnmpAnswers, read: Read[]): HostHint[] {
  const hints: HostHint[] = [];
  const onPort = (name: string): string => `on port ${name.replace(/^port\s*/i, '')}`;
  const known = new Set([...hosts.map((h) => h.mac), ...out.hints.map((h) => h.mac), ...out.found.flatMap((f) => f.own)].filter(Boolean));
  const noMac = new Set(hosts.filter((h) => !h.mac).flatMap((h) => h.ips));
  const ipOf = new Map<string, string>();
  for (const { answer, main } of read) {
    const called = main.hello.name || main.ip;
    const own = new Set(answer?.own);
    const ports = new Map(answer?.view?.ports.map((p) => [p.index, p.name]));
    for (const { ip, mac } of answer?.arp ?? []) {
      if (!mayAsk(ip) || isGroupMac(mac) || sharedBy(mac)) continue;
      if (!ipOf.has(mac)) ipOf.set(mac, ip);
      if (noMac.has(ip)) hints.push({ ...NOTHING, mac, ip, because: `${called} remembers its hardware address`, online: false });
    }
    for (const { neighbour: n, kind, index } of answer?.heard ?? []) {
      if ((!n.mac && !n.ip && !n.name) || own.has(n.mac)) continue; // a cable can bring a switch's own voice back to it
      hints.push({ ...NOTHING, mac: n.mac, ip: n.ip, name: n.name, source: 'lldp', kind, maker: makerOf('', n.about), because: `It announces itself to ${called} ${onPort(ports.get(index) ?? '')}` });
      if (n.mac) known.add(n.mac);
    }
  }
  const strange = new Map<string, HostHint>();
  for (const { view } of out.found) {
    for (const p of view?.ports ?? []) {
      if (!p.up || p.macs.length > CROWD) continue;
      for (const mac of p.macs) {
        if (known.has(mac) || strange.has(mac) || isGroupMac(mac) || sharedBy(mac) || strange.size >= MOST_STRANGERS) continue;
        strange.set(mac, { ...NOTHING, mac, ip: ipOf.get(mac) ?? '', because: `${view!.name || 'A switch'} hears it ${onPort(p.name)}` });
      }
    }
  }
  return [...hints, ...strange.values()];
}

function loginProblems(credentials: NewCredential[], answered: Asked[], refusals: Map<string, string[]>, asked: number): string[] {
  if (!asked) return [];
  return credentials.filter((c) => c.type !== 'unifi').flatMap(({ name }) => {
    const turnedAway = refusals.get(name) ?? [];
    if (turnedAway.length) return [`${count(turnedAway.length, 'device')} answered but would not accept the saved login “${name}”: ${listOf(turnedAway)}. Check its name, its passwords and the way it scrambles them.`];
    return answered.some((a) => a.door.saved === name) ? [] : [`Nothing here accepted the saved login “${name}”. Check that SNMP is turned on where you expected it to work.`];
  });
}

/* ------------------------------------------------------------------ trying one login */

/** Reads '10.20.0.2', 'core-switch.local' or either with ':1161' after it. */
async function readAddress(typed: string): Promise<{ ip: string; port?: number } | { message: string }> {
  const m = /^\[?([^\]]+?)\]?(?::(\d{1,5}))?$/.exec(isIP(typed.trim()) ? `[${typed.trim()}]` : typed.trim());
  const [name, port] = [m?.[1] ?? '', m?.[2] ? Number(m[2]) : undefined];
  if (!/^[\w.:%-]+$/.test(name) || (port !== undefined && (port < 1 || port > 65_535))) return { message: 'Type the address of a switch, such as 10.0.0.2.' };
  const found = isIP(name) ? [name] : (await lookup(name, { all: true }).catch(() => [])).map((a) => a.address);
  if (!found.length) return { message: `Farend can’t find anything called ${name}. Try its IP address instead.` };
  const ip = found.find((x) => isIP(x) === 4 && mayAsk(x)) ?? found.find(mayAsk);
  return ip ? { ip, port } : { message: TOO_FAR };
}

export async function testSnmp(credential: Extract<NewCredential, { type: 'snmp-community' | 'snmp-v3' }>, address: string): Promise<{ ok: boolean; message: string }> {
  const at = await readAddress(address);
  if ('message' in at) return { ok: false, message: at.message };
  const doors: Door[] = doorsFor([credential], false);
  const { answer, refused } = await knock(at.ip, doors, [1500, 3000], { port: at.port });
  if (refused.length) return { ok: false, message: 'It answered, but would not accept that name and password.' };
  if (!answer) {
    return { ok: false, message: credential.type === 'snmp-v3'
      ? `Nothing answered at ${at.ip}. Check the address, and that SNMP version 3 is turned on there.`
      : `Nothing answered at ${at.ip}. Either SNMP is turned off there, or it uses a different community. Capitals matter.` };
  }
  const { hello, nature, door } = answer;
  const said = describe(hello, nature);
  const called = hello.name || at.ip;
  const read = passesTrafficOn(hello, nature)
    ? await withDevice(at.ip, door.login, { port: at.port, timeout: 2000, patience: 12_000 }, (d) => readSwitch(d, hello, nature, 'test')).catch((e: unknown) => { if (e instanceof SnmpProblem) return null; throw e; })
    : null;
  if (!read?.view) return { ok: true, message: `Connected to ${withModel(called, said.maker, said.model)}. It isn’t a switch, so it can’t say where cables go.` };
  const { view } = read;
  const sees = view.ports.some((p) => p.macs.length || p.neighbour);
  const learns = sees ? 'can see which devices are on them' : read.problems.length ? 'but it would not say which devices are on them' : 'but hasn’t heard any devices on them yet';
  return { ok: true, message: `Connected to ${withModel(called, view.maker, view.model)}. It listed ${count(view.ports.length, 'port')}${sees ? ' and ' : ', '}${learns}.` };
}

/** 'Bar switch (Ubiquiti USW-Lite-8-PoE)' */
function withModel(called: string, maker: string, model: string): string {
  const what = model.toLowerCase().startsWith(maker.toLowerCase()) ? model : `${maker} ${model}`.trim();
  return what && what !== called ? `${called} (${what})` : called;
}
