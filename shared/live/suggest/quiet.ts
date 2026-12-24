// Watched devices that have stopped answering. When something that carries traffic dies, it gets one finding for everything it took with it.
import { networkPorts } from '../equipment.ts';
import { templateOf } from '../../lookup.ts';
import { offWithout, powerThrough, supplyWords } from '../../power.ts';
import type { Device, DeviceKind, Host } from '../../schema.ts';
import { networkMap } from '../../trace.ts';
import { DEVICE_KINDS, count, listOf } from '../../words.ts';
import { matchIsCertain } from '../match.ts';
import { mainIp } from '../names.ts';
import { networkOf, seenThrough } from '../network.ts';
import { recordedFarEnd } from '../paths.ts';
import { answeringSwitches } from '../switches.ts';
import type { Suggestion } from '../types.ts';
import { comesAndGoes } from '../visitors.ts';
import { moment } from '../when.ts';
import { nameOf, type Facts } from './facts.ts';
import { findingId } from './ids.ts';
import { reliesOn } from './rely.ts';
import { byName, portWords, reasons, sentences } from './say.ts';

/** Often too simple to have an address, so the only sign of trouble is everything on them going at once. */
const MAY_NEVER_ANSWER = new Set<DeviceKind>(['switch', 'access-point', 'other']);
const things = (n: number): string => `${count(n, 'thing')} behind`;
const hasOrHave = (n: number): string => (n === 1 ? 'has' : 'have');

/** The last scan went over things we know and none of them answered, which says more about where it was run from than about them. */
export function sawNothing(f: Facts): boolean {
  const { lastScan, hosts } = f.live;
  if (!lastScan) return false;
  const itself = new Set(lastScan.vantage.networks.map((n) => n.ip));
  const others = hosts.filter((h) => !h.ips.some((ip) => itself.has(ip)));
  const wasAsked = (h: Host): boolean => h.ips.some(f.wasScanned) || Date.parse(h.lastSeen) >= Date.parse(lastScan.startedAt);
  return !others.some((h) => h.online && wasAsked(h)) && (!others.length || others.some(wasAsked));
}

function nothingAnswered(f: Facts): Suggestion {
  const last = f.live.hosts.reduce((t, h) => (Date.parse(h.lastSeen) > Date.parse(t) ? h.lastSeen : t), '1970-01-01T00:00:00.000Z');
  return {
    id: findingId('quiet', 'everything', stampOf(last)), kind: 'quiet', title: 'The last scan saw nothing at all',
    detail: 'Not one address answered. Usually that means the computer running the scan has lost its own connection, or was asked to look at the wrong addresses. Check those, then scan again.',
    because: ['Nothing answered in the last scan'], confidence: 'certain', tone: 'look', ops: [], action: '', about: { type: 'site' },
  };
}

/** The time of the last answer stays put for as long as something is quiet, so it tells one outage from the next. */
const stampOf = (iso: string): string => (Date.parse(iso) || 0).toString(36);

export type Quiet = { device: Device; host: Host };

/** Works out what a device relies on to be reached: from the record, or from what the network last said when nobody wrote it down. */
function chain(f: Facts): (id: string) => string[] {
  const map = networkMap(f.site);
  const hosts = networkOf(f.live).host;
  const isRecorded = (key: string): string | undefined => { const h = hosts.get(key); return h && f.deviceOf(h)?.id; };
  const forwards = (id: string): boolean => { const d = f.l.device.get(id); return d !== undefined && DEVICE_KINDS[d.kind].forwards; };
  const lastKnown = new Map(f.live.links.filter((k) => k.confidence !== 'guess').map((k) => [k.hostKey, isRecorded(k.switchKey)]));
  /** One step towards the internet. `only` means there is no other way for it to go. */
  const step = (id: string): { up: string; only: boolean } | null => {
    const parent = map.parent.get(id);
    if (parent !== undefined) return parent && { up: parent.deviceId, only: false };
    const near = new Set((map.linksOf.get(id) ?? []).map((k) => (k.a.deviceId === id ? k.b.deviceId : k.a.deviceId)));
    const host = f.hostOf(id);
    const up = near.size ? (near.size === 1 ? [...near][0] : undefined) : host && (isRecorded(host.wifiVia) ?? lastKnown.get(host.key));
    return up && up !== id && forwards(up) ? { up, only: true } : null;
  };
  return (id) => {
    const list: string[] = [];
    const passed = new Set([id]);
    let from = id;
    for (let at = step(id); at && !passed.has(at.up); at = step(at.up)) {
      if (at.only) from = at.up;
      if (at.only || reliesOn(f.site, from, at.up)) list.push(at.up);
      passed.add(at.up);
    }
    return list;
  };
}

/** Turns it round: everything that relies on each device. */
function behindEach(relied: Map<string, string[]>): Map<string, string[]> {
  const behind = new Map<string, string[]>();
  for (const [id, list] of relied) for (const up of list) { const others = behind.get(up); if (others) others.push(id); else behind.set(up, [id]); }
  return behind;
}

/** Watched things that went quiet together. */
export type Outage = {
  /** What to look at first. */
  cause: Device;
  /** Its own silence. Undefined when it never answers for itself. */
  first: Quiet | undefined;
  /** Everything else it took with it. */
  others: Quiet[];
  /** Things that rely on it and still answer. */
  stillUp: string[];
  /** Set when it is most likely their power that went. */
  power: PowerCut | null;
};
/** What gets its power from the cause, how many more were behind those, and when they last answered. */
type PowerCut = { fed: Device[]; behind: number; since: string };

/** Things that went within this long of each other went together. A scan of a big network takes minutes. */
const TOGETHER = 20 * 60_000;

/**
 * Things with nothing in common but a power strip or a battery backup, that went quiet together, when nothing else it powers still answers: then it is most likely that.
 * They are made into one group.
 */
function blamePower(f: Facts, groups: Map<string, Quiet[]>, all: Map<string, Quiet>, answering: Set<string>): Map<string, PowerCut> {
  const cuts = new Map<string, PowerCut>();
  const runsFrom = new Map<string, string[]>();
  for (const id of groups.keys()) for (const up of powerThrough(f.site, id)) { const list = runsFrom.get(up); if (list) list.push(id); else runsFrom.set(up, [id]); }
  /** When it went. The last of what was on it, if it never answers for itself. */
  const wentAt = (id: string): string => all.get(id)?.host.lastSeen ?? groups.get(id)!.map((q) => q.host.lastSeen).reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
  // Whatever explains the most comes first, then something that is quiet itself, then whatever is nearest to them.
  const suspects = [...runsFrom].filter(([id]) => !answering.has(id)).sort((a, b) => b[1].length - a[1].length || Number(all.has(b[0])) - Number(all.has(a[0])));
  for (const [id, list] of suspects) {
    const there = [...new Set([id, ...list])].filter((x) => groups.has(x));
    if (there.length < 2) continue;
    const off = new Set(offWithout(f.site, id));
    if ([...off].some((x) => answering.has(x))) continue;
    const went = there.filter((x) => x === id || off.has(x)).map((x) => ({ x, at: wentAt(x) })).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const together = went.filter((w) => Date.parse(went[0].at) - Date.parse(w.at) <= TOGETHER);
    if (together.length < 2) continue;
    const members = together.flatMap(({ x }) => groups.get(x)!);
    const inThere = new Set([...together.map(({ x }) => x), ...members.map((q) => q.device.id)]);
    for (const { x } of together) groups.delete(x);
    groups.set(id, members);
    cuts.set(id, {
      fed: [...off].filter((x) => inThere.has(x)).map((x) => f.l.device.get(x) as Device).sort(byName),
      behind: members.filter((q) => q.device.id !== id && !off.has(q.device.id)).length, since: together.at(-1)!.at,
    });
  }
  return cuts;
}

/** Every silence that matters, by what most likely caused it. Something watched is in each of them. */
export function outages(f: Facts): Outage[] {
  // Something else has taken on its name and address, which is a better story than silence.
  const replaced = new Set([...f.strangers.values()].flatMap((s) => (s.is === 'replacement' ? [s.of.id] : [])));
  const all = new Map<string, Quiet>();
  const answering = new Set<string>();
  for (const device of f.site.devices) {
    const host = f.hostOf(device.id);
    if (!host || f.isHidden(host) || replaced.has(device.id) || comesAndGoes(device, host)) continue;
    if (host.online) answering.add(device.id); else all.set(device.id, { device, host });
  }
  if (![...all.values()].some((q) => q.device.watch)) return [];

  const upFrom = chain(f);
  const relied = new Map([...all.keys()].map((id) => [id, upFrom(id)]));
  const [quietBehind, upBehind] = [behindEach(relied), behindEach(new Map([...answering].map((id) => [id, upFrom(id)])))];
  const isSuspect = (id: string): boolean => !f.hostOf(id) && MAY_NEVER_ANSWER.has((f.l.device.get(id) as Device).kind) && (quietBehind.get(id)?.length ?? 0) > 1 && !upBehind.has(id);

  /** By the device that most likely caused it, or the quiet device itself when nothing else explains it. */
  const groups = new Map<string, Quiet[]>();
  for (const [id, q] of all) {
    const up = relied.get(id) ?? [];
    const alive = up.findIndex((x) => answering.has(x));
    const reach = alive < 0 ? up : up.slice(0, alive);
    const cause = reach.filter((x) => all.has(x)).at(-1) ?? reach.find(isSuspect) ?? id;
    groups.set(cause, [...(groups.get(cause) ?? []), q]);
  }
  const cuts = blamePower(f, groups, all, answering);
  return [...groups].filter(([, members]) => members.some((q) => q.device.watch)).map(([cause, members]) => ({
    cause: f.l.device.get(cause) as Device, first: all.get(cause), stillUp: upBehind.get(cause) ?? [], power: cuts.get(cause) ?? null,
    others: members.filter((q) => q.device.id !== cause).sort((a, b) => byName(a.device, b.device)),
  }));
}

export function quietFindings(f: Facts): Suggestion[] {
  if (sawNothing(f)) return [nothingAnswered(f)];
  return outages(f).map(({ cause, first, others, stillUp, power }) => {
    if (power) return aboutPower(f, cause, power);
    if (first?.device.watch) return aboutOne(f, first, others, stillUp);
    const watched = others.filter((q) => q.device.watch);
    return watched.length === 1 ? aboutOne(f, watched[0], [], [], cause) : aboutMany(f, cause, others, watched);
  });
}

function aboutOne(f: Facts, { device, host }: Quiet, others: Quiet[], stillUp: string[], cause?: Device): Suggestion {
  const names = others.map((q) => q.device.name);
  const link = whatThePortSays(f, device, host);
  const ip = mainIp(host);
  const supply = supplyWords(f.site, device);
  return {
    id: findingId('quiet', host.key, stampOf(host.lastSeen)), kind: 'quiet', title: `${device.name} has stopped answering`,
    detail: sentences(
      `It last answered on ${moment(host.lastSeen)}.`,
      others.length > 0 && `${things(others.length)} it ${hasOrHave(others.length)} gone quiet too${others.length <= 3 ? `: ${listOf(names)}` : ''}.`,
      cause && `${cause.name}, which it relies on, ${f.hostOf(cause.id) ? 'has gone quiet as well, so start there' : 'never answers for itself, and everything else on it is quiet too, so start there'}.`,
      !others.length && stillUp.length > 0 && (device.kind === 'switch' || device.kind === 'access-point') && `${things(stillUp.length)} it still ${stillUp.length === 1 ? 'answers' : 'answer'}, so it is still passing traffic along.`,
      !cause && (link ? link.advice : supply && `Its power comes from ${supply}.`),
    ),
    because: reasons(ip ? `Nothing answers at ${ip}` : 'The last scan couldn’t find it', link?.fact), confidence: matchIsCertain(device, host) ? 'certain' : 'likely',
    tone: 'fault', ops: [], action: '', about: { type: 'device', id: device.id },
  };
}

function aboutMany(f: Facts, cause: Device, members: Quiet[], watched: Quiet[]): Suggestion {
  const earliest = members.reduce((a, b) => (Date.parse(b.host.lastSeen) < Date.parse(a.host.lastSeen) ? b : a));
  const isKnown = f.hostOf(cause.id) !== null;
  return {
    id: findingId('quiet', cause.id, stampOf(earliest.host.lastSeen)), kind: 'quiet', title: `${things(members.length)} ${cause.name} have stopped answering`,
    detail: sentences(
      `${listOf(members.map((q) => q.device.name), 4)} ${members.length === 2 ? 'both' : 'all'} rely on ${cause.name}.`,
      isKnown ? 'It has gone quiet as well, so start there.' : 'It never answers for itself, so start there: check that it has power and that its lead to the rest of the network is in.',
      `The first of them last answered on ${moment(earliest.host.lastSeen)}.`,
    ),
    because: reasons(isKnown ? `${cause.name} is quiet too` : `Everything known to be behind ${cause.name} went quiet`), confidence: isKnown ? 'certain' : 'likely',
    tone: 'fault', ops: [], action: '', about: { type: 'device', id: watched[0].device.id },
  };
}

function aboutPower(f: Facts, cause: Device, { fed, behind, since }: PowerCut): Suggestion {
  const supply = supplyWords(f.site, cause);
  const check = `check that it is on and has power${supply && ` from ${supply}`}`;
  const isKnown = f.hostOf(cause.id) !== null;
  return {
    id: findingId('quiet', cause.id, stampOf(since)), kind: 'quiet', title: `Everything on ${cause.name} has stopped answering`,
    detail: sentences(
      `${listOf(fed.map((d) => d.name), 4)} ${fed.length === 1 ? 'gets its' : fed.length === 2 ? 'both get their' : 'all get their'} power from ${cause.name}.`,
      behind > 0 && `${things(behind)} ${fed.length === 1 ? 'it' : 'them'} ${hasOrHave(behind)} gone quiet too.`,
      isKnown ? `${cause.name} has gone quiet as well, so start there: ${check}.` : `Start with ${cause.name}: ${check}.`,
      `They last answered on ${moment(since)}.`,
    ),
    because: [`Nothing on ${cause.name} answers`, 'They went quiet at about the same time'], confidence: isKnown ? 'certain' : 'likely', tone: 'fault', ops: [], action: '', about: { type: 'device', id: cause.id },
  };
}

/** Whether the switch at the other end of its cable still has a link, which tells a dead device from a sulking one. */
function whatThePortSays(f: Facts, d: Device, itself: Host): { fact: string; advice: string } | null {
  const ends = networkPorts(templateOf(f.site, d)).flatMap((p) => {
    const far = recordedFarEnd(f.site, { deviceId: d.id, portId: p.id });
    const sw = far && answeringSwitches(f.site, f.live).get(far.deviceId);
    const port = sw?.ports.get(far?.portId ?? '');
    return far && sw && port ? [{ port, seen: seenThrough(f.live, sw.view, port), name: portWords(f.site, far) }] : [];
  });
  const [end] = ends.filter((e) => e.port.up).concat(ends);
  if (!end) return null;
  // Gear that passes traffic on shows what is behind it on the same port, so there that proves nothing.
  if (end.port.up && end.seen.length && !end.seen.includes(itself) && !DEVICE_KINDS[d.kind].forwards) {
    const fact = `${end.name} sees ${nameOf(f, end.seen[0])} instead`;
    return { fact, advice: `${fact}, so somebody may have moved its lead.` };
  }
  if (end.port.up) return { fact: `${end.name} still has a link`, advice: `${end.name} still has a link, so it is plugged in and has power. Try restarting it.` };
  if (!end.port.enabled) return { fact: `${end.name} is turned off`, advice: `${end.name} has been turned off on the switch.` };
  const supply = supplyWords(f.site, d);
  return { fact: `${end.name} has no link`, advice: `${end.name} has no link, so check its ${supply ? `cable, and its power from ${supply}` : 'power and its cable'}.` };
}
