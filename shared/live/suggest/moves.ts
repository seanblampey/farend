// Devices that are now on another port. Two that swapped, or several that shuffled along, make one finding.
import { endKey, lookup, otherEnd, portInfo } from '../../lookup.ts';
import { placeEnd, portEnd } from '../../make.ts';
import type { Cable, Device, DeviceKind, Host, Op, Site } from '../../schema.ts';
import { DEVICE_KINDS, listOf } from '../../words.ts';
import { recordedFarEnd, type Socket } from '../paths.ts';
import type { Suggestion } from '../types.ts';
import { socketOf, type Facts, type Place } from './facts.ts';
import { findingId } from './ids.ts';
import { endAt, looseEnd, moveEnd } from './leads.ts';
import { byName, portWords, reasons, sentences } from './say.ts';

/** A recorded run between one of a device's sockets and other gear, straight through any patch panels. */
export type Attachment = { mine: string; far: Socket; panels: string[] };

export type Move = {
  host: Host;
  device: Device;
  at: Place;
  /** The recorded run it has left, or null when it could be one of several. */
  from: Attachment | null;
  /** Why we think it has left. */
  left: string;
  /** Set when the device's own end is in another socket too. */
  alsoTo: string | null;
};

/** The cable to change in the record, or why that can't be done with one press. */
type Fix = { cable: Cable; end: 'a' | 'b' } | { problem: string };
type Worked = Move & { fix: Fix };

const keyOf = (s: Socket): string => endKey(s.deviceId, s.portId);
const target = (m: Move): string => keyOf(socketOf(m.at));
const oldJack = (m: Move): string | null => m.from && keyOf(m.from.far);

export function moveFindings(f: Facts, moves: Move[]): Suggestion[] {
  const leaving = new Map(moves.flatMap((m) => { const key = oldJack(m); return key ? [[key, m] as const] : []; }));
  const left = new Set(moves);
  const groups: Move[][] = [];
  for (const m of moves) {
    if (!left.delete(m)) continue;
    // Whoever left the port this one went to belongs in the same story, and so does whoever took the port it left.
    const group = [m];
    for (const x of group) {
      const next = [leaving.get(target(x)), ...moves.filter((y) => target(y) === oldJack(x))];
      for (const y of next) if (y && left.delete(y)) group.push(y);
    }
    groups.push(group.sort((a, b) => byName(a.device, b.device)));
  }
  return groups.map((group) => finding(f, group.map((m) => ({ ...m, fix: fixFor(f, m, leaving) }))));
}

/** Gear people plug leads in and out of at the rack. */
const PATCHED = new Set<DeviceKind>(['switch', 'router', 'firewall', 'modem']);

/** Close enough together that the same short lead could reach either. */
function areTogether(site: Site, a: Device, b: Device): boolean {
  const l = lookup(site);
  const spot = (d: Device) => (d.place.type === 'rack' ? { rack: d.place.rackId, room: l.rack.get(d.place.rackId)?.roomId ?? null } : { rack: null, room: d.place.roomId });
  const [x, y] = [spot(a), spot(b)];
  return a.id === b.id || (x.rack !== null && x.rack === y.rack) || (x.room !== null && x.room === y.room);
}

function fixFor(f: Facts, m: Move, leaving: Map<string, Move>): Fix {
  const { device, at, from } = m;
  if (!from) return { problem: `${device.name} has more than one cable in the record and there is no telling from here which one moved, so follow them and change the right one.` };
  const was = f.l.device.get(from.far.deviceId) as Device;
  const cable = f.l.cableAt.get(keyOf(from.far)) as Cable;
  if (!PATCHED.has(was.kind)) return { problem: `The record has it plugged in behind ${was.name}, so follow its cable to see what changed.` };
  // Through a patch panel only the short lead at the switch end moves. The cable in the wall stays where it is.
  const end = endAt(cable, from.far);
  const other = otherEnd(cable, from.far);
  const anchor = (from.panels.length && other.type === 'port' && f.l.device.get(other.deviceId)) || was;
  const now = f.l.device.get(at.sw.deviceId) as Device;
  if (now.id !== was.id && !areTogether(f.site, anchor, now)) return { problem: `${now.name} is nowhere near ${anchor.name}, so ${device.name} itself has probably been moved. Follow its cable and write down where it goes now.` };
  const isCopper = (s: Socket): boolean => portInfo(f.site, s.deviceId, s.portId)?.kind === 'rj45';
  if (isCopper(from.far) !== isCopper(socketOf(at)) || (m.alsoTo && from.panels.length)) return { problem: 'It can’t be the same cable, so follow the new one and write it down.' };
  if (m.alsoTo && f.l.cableAt.has(endKey(device.id, m.alsoTo))) return { problem: `The record has something else in ${portWords(f.site, { deviceId: device.id, portId: m.alsoTo })}, so follow both cables.` };
  const inTheWay = f.l.cableAt.has(target(m)) && !leaving.has(target(m)) && whatIsInTheWay(f, m);
  return inTheWay ? { problem: inTheWay } : { cable, end };
}

function whatIsInTheWay(f: Facts, m: Move): string {
  const at = socketOf(m.at);
  const stops = looseEnd(f.site, at);
  if (stops) {
    const where = stops.type === 'words' ? `“${stops.text}”` : portWords(f.site, stops.at);
    return `The record already has a lead in that port, which stops at ${where}. Either ${m.device.name} is plugged in at the end of that one now, or its own lead was moved. Follow it to see which.`;
  }
  const far = recordedFarEnd(f.site, at);
  const there = far && f.l.device.get(far.deviceId);
  if (!there) return 'The record already has a cable in that port, so follow it and change whichever is wrong.';
  const its = f.hostOf(there.id);
  return `The record has ${there.name} in that port${its?.online === false ? ', and it has gone quiet' : ', and no switch can say where it is now'}. Sort that one out first.`;
}

const canFix = (m: Worked): m is Move & { fix: Exclude<Fix, { problem: string }> } => !('problem' in m.fix);

/** Moves the leads one at a time, never putting one where another still is. */
function opsFor(f: Facts, group: Worked[]): Op[] {
  const ops: Op[] = [];
  const todo = group.filter(canFix);
  if (todo.length < group.length) return [];
  const taken = new Set(todo.map((m) => oldJack(m) as string));
  const put = (m: (typeof todo)[number]): void => {
    const [to, other] = [portEnd(m.at.sw.deviceId, m.at.portId), m.fix.end === 'a' ? 'b' : 'a'] as const;
    ops.push(moveEnd(m.fix.cable, m.fix.end, to, m.alsoTo ? { [other]: portEnd(m.device.id, m.alsoTo) } : {}));
    taken.delete(oldJack(m) as string);
  };
  while (todo.length) {
    const i = todo.findIndex((m) => !taken.has(target(m)));
    if (i >= 0) { put(todo.splice(i, 1)[0]); continue; }
    // They have all swapped round in a circle, so one has to be held out of the way first.
    const [first] = todo;
    ops.push(moveEnd(first.fix.cable, first.fix.end, placeEnd('Being moved')));
    taken.delete(oldJack(first) as string);
  }
  return ops;
}

function finding(f: Facts, group: Worked[]): Suggestion {
  const [first] = group;
  const ops = opsFor(f, group);
  const names = group.map((m) => m.device.name);
  const here = (m: Move): string => portWords(f.site, socketOf(m.at));
  const passesOn = DEVICE_KINDS[first.device.kind].forwards && first.device.kind !== 'access-point' && first.device.kind !== 'phone';
  const swapped = group.length === 2 && target(first) === oldJack(group[1]) && target(group[1]) === oldJack(first);
  const problems = group.flatMap((m) => ('problem' in m.fix ? [m.fix.problem] : []));
  return {
    id: findingId('moved', ...group.map((m) => `${m.device.id}:${m.at.sw.deviceId}:${m.at.portId}`).sort()), kind: 'moved',
    title: swapped ? `${listOf(names)} have swapped ports` : group.length > 1 ? `${listOf(names)} have moved to different ports`
      : passesOn ? `The lead to ${names[0]} has moved to ${here(first)}` : `${names[0]} has moved to ${here(first)}`,
    detail: sentences(
      ...group.map((m) => recordedAt(f, m, group.length > 1)),
      ...problems,
      ops.length > 0 && (group.some((m) => m.from?.panels.length) ? 'Only the lead at the switch end changes. The cable in the wall stays as it is.' : `${group.length > 1 ? 'The leads keep' : 'The lead keeps'} everything else written about ${group.length > 1 ? 'them' : 'it'}.`),
    ),
    because: reasons(...group.flatMap((m) => [m.at.sight.because, m.left])), confidence: group.every((m) => m.at.sight.sure === 'certain') ? 'certain' : 'likely',
    tone: 'look', ops, action: ops.length ? 'Update the record' : '', about: { type: 'device', id: first.device.id },
  };
}

function recordedAt(f: Facts, m: Move, isOneOfMany: boolean): string {
  const now = portWords(f.site, socketOf(m.at));
  if (!m.from) return isOneOfMany ? `${m.device.name} is now on ${now}.` : '';
  const was = portWords(f.site, m.from.far);
  return isOneOfMany ? `${m.device.name} was on ${was} and is now on ${now}.` : `The record has it on ${was}.`;
}
