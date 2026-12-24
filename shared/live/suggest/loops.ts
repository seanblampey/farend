// Two ways round between the same gear. Unless it was set up on purpose, traffic goes round and round until nothing else gets through.
import { endKey, lookup, portInfo, templateOf } from '../../lookup.ts';
import type { Device, DeviceKind, Site } from '../../schema.ts';
import { followFrom, isNetworkRun, networkMap, type NetworkMap } from '../../trace.ts';
import { DEVICE_KINDS, listOf } from '../../words.ts';
import { linksOn } from '../network.ts';
import { landsOn, recordedFarEnd, type Socket } from '../paths.ts';
import { portCalled } from '../ports.ts';
import { once } from '../remember.ts';
import { portLive } from '../state.ts';
import { answeringSwitches, type KnownSwitch } from '../switches.ts';
import type { Suggestion } from '../types.ts';
import type { Facts } from './facts.ts';
import { findingId } from './ids.ts';
import { byName, portWords, reasons, sentences } from './say.ts';

/** Each port on these can be a network of its own, so two cables to one of them are often meant. */
const KEEPS_APART = new Set<DeviceKind>(['modem', 'router', 'firewall']);

export const loopFindings = (f: Facts): Suggestion[] => [...circles(f), ...intoThemselves(f)];

/** One more way round than there has to be. `b` is only a device when its port can't be told. */
type Way = { a: Socket; b: Socket | { deviceId: string; portId: null }; isNew: boolean; because: string };
type Circle = { id: string; gear: Set<string>; ports: Socket[] };

/**
 * How much gear to go past while looking for circles, for the cables in the record and again for the ones only a switch knows about.
 * Real circles are a handful of switches each, so this is room for thousands of them. Past that, nobody could read them all anyway.
 */
const MOST_GEAR = 20_000;

/** What joining these two closes: up from each of them to where their ways out meet. null when they don't. */
function circleThrough(map: NetworkMap, a: string, b: string): Circle | null {
  const below: [string[], string[]] = [[], []];
  const at: [string, string] = [a, b];
  while (at[0] !== at[1]) {
    // Whichever is further from the internet goes up a step, so they get to the same place together.
    const i = (map.depth.get(at[0]) ?? -1) >= (map.depth.get(at[1]) ?? -1) ? 0 : 1;
    const up = map.way.get(at[i]);
    if (!up) return null; // they come out at different lines, or have no way out at all
    below[i].push(at[i]);
    at[i] = up.deviceId;
  }
  const gear = new Set([at[0], ...below.flat()]);
  return { id: findingId('loop', ...[...gear].sort()), gear, ports: below.flat().flatMap((id) => { const p = map.way.get(id); return p ? [p.link.a, p.link.b] : []; }) };
}

function circles(f: Facts): Suggestion[] {
  const map = networkMap(f.site);
  const recorded = map.extra.map((k): Way => ({ a: k.a, b: k.b, isNew: false, because: 'The record has cables both ways' }));
  const found = new Map<string, { circle: Circle; ways: Way[] }>();
  for (const ways of [recorded, unrecorded(f)]) {
    let room = MOST_GEAR;
    const between = new Map<string, Circle | null>(); // every cable between the same two closes the same circle
    for (const w of ways) {
      const pair = [w.a.deviceId, w.b.deviceId].sort().join(' ');
      let circle = between.get(pair);
      if (circle === undefined) {
        if (room <= 0) continue;
        circle = circleThrough(map, w.a.deviceId, w.b.deviceId);
        room -= circle?.gear.size ?? 1;
        // 'Other' gear counts as passing traffic along only because nobody knows what it is.
        if (circle && [...circle.gear].some((id) => f.l.device.get(id)?.kind === 'other')) circle = null;
        // One of its ports is dark: that is the same cable, moved, rather than one more.
        if (circle && w.isNew && circle.ports.some((s) => isDark(f, s))) circle = null;
        between.set(pair, circle);
      }
      if (!circle) continue;
      const same = found.get(circle.id);
      if (same) same.ways.push(w); else found.set(circle.id, { circle, ways: [w] });
    }
  }
  return [...found].map(([id, { circle, ways }]) => aboutCircle(f, id, circle, ways));
}

const stateOf = (f: Facts, s: Socket): string => portLive(f.site, f.live, s.deviceId, s.portId).state;
const isDark = (f: Facts, s: Socket): boolean => ['down', 'off'].includes(stateOf(f, s));

/** Cables between gear that passes traffic on, which a switch is certain of and nobody has written down. */
function unrecorded(f: Facts): Way[] {
  const found = new Map<string, Way>();
  for (const h of f.live.hosts) {
    const d = f.deviceOf(h);
    if (!d || !h.online || f.isHidden(h) || !DEVICE_KINDS[d.kind].forwards) continue;
    for (const w of f.placesOf(h)) {
      const a = { deviceId: w.sw.deviceId, portId: w.portId };
      if (w.sight.sure !== 'certain' || a.deviceId === d.id || f.l.cableAt.has(endKey(a.deviceId, a.portId))) continue;
      const b = { deviceId: d.id, portId: landsOn(f.site, f.live, d.id, w) };
      if (b.portId && f.l.cableAt.has(endKey(b.deviceId, b.portId))) continue;
      const cable = [endKey(a.deviceId, a.portId), endKey(b.deviceId, b.portId ?? '')].sort().join('|');
      if (!found.has(cable)) found.set(cable, { a, b: b as Way['b'], isNew: true, because: w.sight.because });
    }
  }
  return [...found.values()];
}

function aboutCircle(f: Facts, id: string, { gear, ports }: Circle, ways: Way[]): Suggestion {
  const names = [...gear].map((x) => f.l.device.get(x) as Device).sort(byName);
  const isSocket = (s: Way['b']): s is Socket => s.portId !== null;
  const states = [...ports, ...ways.flatMap((w) => [w.a, w.b].filter(isSocket))].map((s) => stateOf(f, s));
  const dark = states.some((s) => s === 'down' || s === 'off');
  const isApart = names.some((d) => KEEPS_APART.has(d.kind));
  const inWords = (w: Way): string => `${portWords(f.site, w.a)} to ${isSocket(w.b) ? portWords(f.site, w.b) : f.l.device.get(w.b.deviceId)?.name}`;
  const words = ways.map((w, i) => (i < 3 ? inWords(w) : '')); // only a few of them are said, and there can be thousands
  return {
    id, kind: 'loop', title: names.length === 2 ? `There are two ways round between ${listOf(names.map((d) => d.name))}` : `${listOf(names.map((d) => d.name), 4)} are joined in a circle`,
    detail: sentences(
      `${ways.length === 1 ? 'The second way is' : 'The other ways are'} ${listOf(words)}${ways.every((w) => w.isNew) ? ', which isn’t in the record yet' : ''}.`,
      isApart ? 'That is fine if each cable carries a different network, or one is a spare.' : 'That is fine if it was set up on purpose, as a spare or to share the load.',
      'If it wasn’t, traffic can go round and round until nothing else gets through, so unplug one of them.',
    ),
    because: reasons(...ways.map((w) => w.because), dark && 'One of the ports on the way has no link right now'),
    confidence: dark || isApart ? 'guess' : states.every((s) => s === 'up') ? 'certain' : 'likely', tone: 'look', ops: [], action: '', about: { type: 'port', deviceId: ways[0].a.deviceId, portId: ways[0].a.portId },
  };
}

/** Runs in the record that come back to the gear they started from, by the two ports, seen from both ends. */
const returning = once((site: Site) => {
  const { device } = lookup(site);
  return site.cables.flatMap((c) => [c.a, c.b]).flatMap((e) => {
    const d = e.type === 'port' ? device.get(e.deviceId) : undefined;
    const far = e.type === 'port' && d && DEVICE_KINDS[d.kind].forwards ? recordedFarEnd(site, e) : null;
    return e.type === 'port' && far?.deviceId === e.deviceId && far.portId !== e.portId && isNetworkRun(site, followFrom(site, e)) ? [{ id: e.deviceId, ports: [e.portId, far.portId] }] : [];
  });
});

/** Cables with both ends in the same switch, which is never on purpose. */
function intoThemselves(f: Facts): Suggestion[] {
  const told = new Set<string>();
  const tell = (d: Device, ports: string[], isLive: boolean, because: string): Suggestion[] => {
    const keys = ports.map((p) => endKey(d.id, p));
    if (keys.some((k) => told.has(k))) return [];
    for (const k of keys) told.add(k);
    // The management jack is a network card of its own inside the switch, and a lead from it to one of the switch's own ports is how it is meant to be used.
    if (ports.some((p) => portInfo(f.site, d.id, p)?.group.role === 'management')) return [];
    const names = ports.map((p) => portWords(f.site, { deviceId: d.id, portId: p }));
    return [{
      id: findingId('loop', d.id, ...[...ports].sort()), kind: 'loop', title: `${d.name} is plugged into itself`,
      detail: `${ports.length === 2 ? `One cable goes from ${names[0]} to ${names[1]}` : `The cable in ${names[0]} comes back to the same switch`}. Unplug it: traffic can go round and round until nothing else gets through.`,
      because: [because], confidence: isLive ? 'certain' : 'likely', tone: isLive ? 'fault' : 'look', ops: [], action: '', about: { type: 'port', deviceId: d.id, portId: ports[0] },
    }];
  };
  const recorded = returning(f.site).flatMap(({ id, ports }) => {
    const isLive = ports.every((portId) => stateOf(f, { deviceId: id, portId }) === 'up');
    return tell(f.l.device.get(id) as Device, ports, isLive, isLive ? 'Both ports have a link' : 'The record has both ends in the same switch');
  });
  const seen = [...answeringSwitches(f.site, f.live).values()].flatMap((sw) => ownPorts(f, sw).flatMap(({ ports, because }) => tell(f.l.device.get(sw.deviceId) as Device, ports, true, because)));
  return [...recorded, ...seen];
}

/** Ports on which a switch hears its own voice, in pairs when it says which other port that came from. */
function ownPorts(f: Facts, sw: KnownSwitch): { ports: string[]; because: string }[] {
  const template = templateOf(f.site, f.l.device.get(sw.deviceId) as Device);
  return [...sw.ports].flatMap(([portId, port]) => {
    const back = port.up && linksOn(f.live, sw.view, port).find((k) => k.hostKey === sw.view.hostKey && k.confidence === 'certain');
    if (!back) return [];
    const other = portCalled(template, back.farPort, port.kind);
    return [{ ports: other && other !== portId ? [portId, other] : [portId], because: back.because }];
  });
}
