// What the switches prove about cables, set against what is written down: cables nobody recorded, and far ends that are not what the record says.
import { endKey, templateOf } from '../../lookup.ts';
import { portEnd } from '../../make.ts';
import type { Device, Host } from '../../schema.ts';
import { networkMap } from '../../trace.ts';
import { DEVICE_KINDS } from '../../words.ts';
import { SILENT } from '../match.ts';
import { seenThrough, sightOn } from '../network.ts';
import { devicesPast, landsOn, recordedFarEnd, socketsFor, type Socket } from '../paths.ts';
import { answeringSwitches } from '../switches.ts';
import type { Suggestion } from '../types.ts';
import { CARRIED } from '../visitors.ts';
import { nameOf, promise, socketOf, type Facts, type Place } from './facts.ts';
import { findingId, idFor } from './ids.ts';
import { endAt, join, leadIn, looseEnd, moveEnd, type LooseEnd } from './leads.ts';
import { moveFindings, type Attachment, type Move } from './moves.ts';
import { portWords, reasons, sentences } from './say.ts';
import { isRightThere } from './strangers.ts';

/** A recorded device proved to be on a port where the record does not have it. */
type Surprise = { host: Host; device: Device; at: Place; /** Its socket on that end, when it can only be one. */ mine: string | null };

const jackOf = (s: Surprise): string => endKey(s.at.sw.deviceId, s.at.portId);

export function cableFindings(f: Facts): Suggestion[] {
  const moves: Move[] = [];
  const others = new Map<string, Surprise[]>();
  const settled = new Set<string>();
  const found = f.live.hosts.flatMap((h) => surprisesAbout(f, h)).sort((a, b) => (jackOf(a) < jackOf(b) ? -1 : 1));
  // When both ends of a cable are switches, both can report it. One finding is enough.
  const cableOf = (s: Surprise): string => [jackOf(s), s.mine ? endKey(s.device.id, s.mine) : s.device.id].sort().join('|');
  for (const s of found) {
    const told = whatHappened(f, s);
    if (!told) continue;
    const cable = cableOf(s);
    if (told === 'new') others.set(cable, [...(others.get(cable) ?? []), s]);
    else if (!settled.has(cable)) { settled.add(cable); moves.push({ host: s.host, device: s.device, at: s.at, ...told }); }
  }
  for (const m of moves) if (m.alsoTo) f.promised.add(endKey(m.device.id, m.alsoTo));
  // When the recorded device has moved away from a port, saying so is enough. What took its place can wait its turn.
  const left = new Set(moves.flatMap((m) => (m.from ? [endKey(m.from.far.deviceId, m.from.far.portId)] : [])));
  const aboutOthers = (sides: Surprise[]): Suggestion | null => {
    for (const s of sides) { const wrong = !left.has(jackOf(s)) && otherFarEnd(f, s); if (wrong) return wrong; }
    const fresh = sides.flatMap((s) => { const near = looseEnd(f.site, socketOf(s.at)); return near ? [{ s, near, far: itsEnd(f, s) }] : []; });
    const best = fresh.find((x) => x.far) ?? fresh[0];
    return best ? newCable(f, best.s, best.near, best.far) : null;
  };
  return [...moveFindings(f, moves), ...[...others].flatMap(([cable, sides]) => {
    const found = settled.has(cable) ? null : aboutOthers(sides);
    if (found) promise(f, found.ops); // so the next one picks another socket
    return found ?? [];
  })];
}

function surprisesAbout(f: Facts, host: Host): Surprise[] {
  const device = f.deviceOf(host);
  if (!device || !host.online || f.isHidden(host) || host.wifiVia || CARRIED.has(device.kind) || SILENT.has(device.kind)) return [];
  const odd = f.placesOf(host).filter((w) => w.sw.deviceId !== device.id && !devicesPast(f.site, socketOf(w)).has(device.id) && isRightThere(f, w));
  const certain = odd.filter((w) => w.sight.sure === 'certain');
  const found = (certain.length ? certain : odd).map((at) => ({ host, device, at, mine: landsOn(f.site, f.live, device.id, at) }));
  if (certain.length || found.length < 2) return found;
  // Two likely places can't both be right, so neither counts. Unless it has a socket for each, and the ports have heard just the same things because they work as one.
  const heard = (w: Place): string => [w.sw.deviceId, ...[...w.port.macs].sort()].join(' ');
  const sockets = found.flatMap((s) => s.mine ?? []);
  return new Set(odd.map(heard)).size === 1 && new Set(sockets).size === sockets.length ? found : [];
}

/** Every recorded run from this device to gear that could be, or could lead to, a switch. */
function attachmentsOf(f: Facts, id: string): Attachment[] {
  return (networkMap(f.site).linksOf.get(id) ?? []).map((k): Attachment => (k.a.deviceId === id ? { mine: k.a.portId, far: k.b, panels: k.panels } : { mine: k.b.portId, far: k.a, panels: k.panels }))
    .filter(({ far }) => DEVICE_KINDS[(f.l.device.get(far.deviceId) as Device).kind].forwards);
}

type Still = { is: 'here' | 'unsure' } | { is: 'gone'; because: string };

/** Whether a device is still where the record has it. */
function isStillAt(f: Facts, host: Host, at: Socket): Still {
  const sw = answeringSwitches(f.site, f.live).get(at.deviceId);
  const port = sw?.ports.get(at.portId);
  if (!sw || !port) return { is: 'unsure' };
  const words = portWords(f.site, at);
  if (!port.up) return { is: 'gone', because: `${words} has no link` };
  const seen = seenThrough(f.live, sw.view, port);
  if (seen.includes(host)) return { is: 'here' };
  if (!seen.length && !port.macs.length) return { is: 'unsure' };
  return { is: 'gone', because: seen[0] ? `${words} sees ${nameOf(f, seen[0])} instead` : `${words} sees something else` };
}

/** 'new' for a cable the record has never had, the recorded run that must have moved, or null when it is best to say nothing. */
function whatHappened(f: Facts, { host, device, at, mine }: Surprise): 'new' | Pick<Move, 'from' | 'left' | 'alsoTo'> | null {
  const all = attachmentsOf(f, device.id).map((a) => ({ ...a, still: isStillAt(f, host, a.far) }));
  const certain = at.sight.sure === 'certain';
  const { parent } = networkMap(f.site);
  const toSwitch = all.filter((a) => a.far.deviceId === at.sw.deviceId);
  // The recorded run this one could be: in the same socket, or to the same switch, or towards the internet rather than to what hangs off the device itself.
  const here = mine ? all.filter((a) => a.mine === mine) : toSwitch.length ? toSwitch : all.filter((a) => parent.get(a.far.deviceId)?.deviceId !== device.id);
  const gone = here.flatMap((a) => (a.still.is === 'gone' ? [{ ...a, left: a.still.because }] : []));
  if (gone.length) return { from: gone.length === 1 ? gone[0] : null, left: gone[0].left, alsoTo: null };
  if (!here.length) {
    // Both ends of the cable between two switches can be moved at once.
    const between = toSwitch.flatMap((a) => (a.still.is === 'gone' ? [{ ...a, left: a.still.because }] : []));
    return mine && between.length === 1 ? { from: between[0], left: between[0].left, alsoTo: mine } : 'new';
  }
  if (here.some((a) => a.still.is === 'here')) return certain && !mine ? 'new' : null;
  // Nobody can say whether it has left. Being sure it is here is enough, and so is knowing that this port does not lead back to where it was.
  const leadsElsewhere = (a: Attachment): boolean => a.far.deviceId === at.sw.deviceId
    || [...at.sw.ports.keys()].some((p) => p !== at.portId && devicesPast(f.site, { deviceId: at.sw.deviceId, portId: p }).has(a.far.deviceId));
  return certain || here.every(leadsElsewhere) ? { from: here.length === 1 ? here[0] : null, left: '', alsoTo: null } : null;
}

const isFurther = (e: LooseEnd): boolean => e.type === 'words' || e.isFurther;

/** Where the cable arrives: the end of a run already started from the device, or a free socket on it. `isSure` when it can't be any other. */
function itsEnd(f: Facts, s: Surprise): { end: LooseEnd; isSure: boolean } | null {
  // A switch that answers can at least rule out ports with no link, and ports where it sees something else.
  const sw = answeringSwitches(f.site, f.live).get(s.device.id);
  const isPossible = (portId: string): boolean => { const p = sw?.ports.get(portId); return !sw || (p !== undefined && p.up && !sightOn(f.live, sw.view, p)); };
  const sockets = s.mine ? [s.mine] : socketsFor(templateOf(f.site, s.device), s.at.port.kind).map((p) => p.id).filter(isPossible);
  const isTaken = (e: LooseEnd): boolean => f.promised.has(e.type === 'words' ? e.cable.id : endKey(e.at.deviceId, e.at.portId, e.at.side));
  const ends = sockets.flatMap((portId) => looseEnd(f.site, { deviceId: s.device.id, portId }) ?? []).filter((e) => !isTaken(e));
  const started = ends.filter(isFurther);
  const end = started.length === 1 ? started[0] : ends.find((e) => !isFurther(e));
  return end ? { end, isSure: sockets.length === 1 || isFurther(end) } : null;
}

function newCable(f: Facts, s: Surprise, near: LooseEnd, far: ReturnType<typeof itsEnd>): Suggestion {
  const { device, at } = s;
  const here = portWords(f.site, socketOf(at));
  const mine = s.mine && { deviceId: device.id, portId: s.mine };
  const stops = (e: LooseEnd): string => (e.type === 'words' ? `“${e.text}”` : portWords(f.site, e.at));
  const op = far && join(near, far.end, idFor('c', `${jackOf(s)} ${device.id}`, (id) => f.l.cable.has(id)), {
    ...leadIn(at.port), ...(!far.isSure && { notes: `The network can’t tell which port this is in on ${device.name}. Check that end.` }),
  });
  return {
    id: findingId('new-cable', at.sw.deviceId, at.portId, device.id), kind: 'new-cable', title: `${device.name} is plugged into ${here}`,
    detail: sentences(
      isFurther(near) ? `The record follows the cable from ${here} as far as ${stops(near)} and stops there.` : 'The record has nothing in that port.',
      far && isFurther(far.end) && `It follows the one from ${device.name} as far as ${stops(far.end)}.`,
      op && !far.isSure && `The network can’t tell which port it is in on ${device.name}, so this puts it in ${stops(far.end)} until somebody checks.`,
      !far && (mine ? `${looseEnd(f.site, mine) ? 'The network also' : 'It'} has a different cable in ${portWords(f.site, mine)}, so one of the two is out of date.` : `There is no telling which port it is in on ${device.name}, so follow the cable and write it down.`),
      far && !op && 'Follow both to see how they meet, and join them up in the record.',
    ),
    because: reasons(at.sight.because), confidence: at.sight.sure, tone: 'tidy', ops: op ? [op] : [], action: op ? 'Add to the record' : '', about: { type: 'port', ...socketOf(at) },
  };
}

function otherFarEnd(f: Facts, s: Surprise): Suggestion | null {
  const { device, at } = s;
  const recorded = recordedFarEnd(f.site, socketOf(at));
  const there = recorded && f.l.device.get(recorded.deviceId);
  const its = there && f.hostOf(there.id);
  if (!recorded || !there || !its || f.isHidden(its) || seenThrough(f.live, at.sw.view, at.port).includes(its)) return null;
  const here = portWords(f.site, socketOf(at));
  const cable = f.l.cableAt.get(jackOf(s));
  // One cable, straight from the switch, to something with no cable of its own: then only the far end can be written down wrongly.
  const isDirect = cable && f.l.cableAt.get(endKey(recorded.deviceId, recorded.portId)) === cable && !f.l.cablesOf.get(device.id)?.length;
  const free = isDirect ? itsEnd(f, s)?.end : undefined;
  const op = cable && free?.type === 'jack' ? moveEnd(cable, endAt(cable, recorded), portEnd(free.at.deviceId, free.at.portId)) : null;
  return {
    id: findingId('different-far-end', at.sw.deviceId, at.portId, device.id), kind: 'different-far-end', title: `${here} goes to ${device.name}, not ${there.name}`,
    detail: sentences(
      `The record has ${there.name} on the far end, but the switch sees ${device.name} there.`,
      its.online ? `${there.name} still answers, though no switch can say which port it is on now.` : `${there.name} has gone quiet.`,
      op ? `If ${device.name} has taken its place, this puts it on the far end of that cable in the record.` : 'Follow the cable and change whichever end is wrong.',
    ),
    because: reasons(at.sight.because), confidence: at.sight.sure, tone: 'look', ops: op ? [op] : [], action: op ? 'Update the record' : '', about: { type: 'port', ...socketOf(at) },
  };
}
