// Following cables: from a port to its far end, and from any device back to the internet.
import type { PortInfo } from './faceplate.ts';
import { endKey, isPanel, lookup, otherEnd, portInfo, portName, portsOf, templateOf, whichPort, type PortRef, type Side } from './lookup.ts';
import type { Cable, Site, Template } from './schema.ts';
import { DEVICE_KINDS, isPowerPort } from './words.ts';

export type Step =
  | { type: 'port'; deviceId: string; portId: string; side: Side }
  | { type: 'cable'; cableId: string };

export type RunEnd =
  | { type: 'port'; deviceId: string; portId: string }
  | { type: 'place'; text: string }
  | { type: 'internet'; text: string }
  /** The run stops at a jack with nothing in it. */
  | { type: 'open'; deviceId: string; portId: string; side: Side }
  /** The cables go round in a circle through patch panels. */
  | { type: 'loop' };

export type Run = {
  /** Every jack and cable in order, starting at the port asked about. */
  steps: Step[];
  cables: string[];
  /** Patch panels passed through on the way. */
  panels: string[];
  end: RunEnd;
};

/** Follows whatever is plugged into a port, straight through any patch panels, to the far end. */
export function followFrom(site: Site, from: PortRef): Run {
  const l = lookup(site);
  const run: Run = { steps: [], cables: [], panels: [], end: { type: 'loop' } };
  let at = { deviceId: from.deviceId, portId: from.portId, side: from.side ?? ('front' as Side) };
  const seen = new Set<string>();
  for (;;) {
    const key = endKey(at.deviceId, at.portId, at.side);
    if (seen.has(key)) return run;
    seen.add(key);
    run.steps.push({ type: 'port', ...at });
    const cable = l.cableAt.get(key);
    if (!cable) { run.end = { type: 'open', ...at }; return run; }
    run.steps.push({ type: 'cable', cableId: cable.id });
    run.cables.push(cable.id);
    const far = otherEnd(cable, at);
    if (far.type !== 'port') { run.end = far; return run; }
    run.steps.push({ type: 'port', deviceId: far.deviceId, portId: far.portId, side: far.side });
    if (!isPanel(l.device.get(far.deviceId))) { run.end = { type: 'port', deviceId: far.deviceId, portId: far.portId }; return run; }
    seen.add(endKey(far.deviceId, far.portId, far.side));
    run.panels.push(far.deviceId);
    at = { deviceId: far.deviceId, portId: far.portId, side: far.side === 'front' ? 'back' : 'front' };
  }
}

/** The whole run a cable or port belongs to, from one real end to the other. */
export function wholeRun(site: Site, of: { cableId: string } | PortRef): Run {
  const l = lookup(site);
  let start: PortRef;
  if ('cableId' in of) {
    const c = l.cable.get(of.cableId);
    const e = c && [c.a, c.b].find((x) => x.type === 'port');
    if (!e || e.type !== 'port') return { steps: [], cables: [], panels: [], end: { type: 'loop' } };
    start = e;
  } else start = of;
  // Walk away from the cable first to find the near end, then follow back through the full length.
  const d = l.device.get(start.deviceId);
  if (!isPanel(d)) return followFrom(site, start);
  const back = followFrom(site, { ...start, side: (start.side ?? 'front') === 'front' ? 'back' : 'front' });
  if (back.end.type === 'port') return followFrom(site, { deviceId: back.end.deviceId, portId: back.end.portId });
  if (back.end.type === 'loop') return back;
  // The near end is not a port we know: start from here and stitch the two halves together.
  const ahead = followFrom(site, start);
  const behind = [...back.steps].reverse();
  return { steps: [...behind, ...ahead.steps], cables: [...[...back.cables].reverse(), ...ahead.cables], panels: [...new Set([...[...back.panels].reverse(), start.deviceId, ...ahead.panels])], end: ahead.end };
}

export type FarEnd = {
  /** 'Taproom access point', 'Wall jack behind the bar', 'Internet', or '' when nothing is plugged in. */
  title: string;
  /** 'port 1, through Patch panel A port 17' or ''. */
  detail: string;
  deviceId: string | null;
  portId: string | null;
  run: Run;
};

/** What is on the far end of a port, in words. */
export function farEnd(site: Site, ref: PortRef): FarEnd {
  const run = followFrom(site, ref);
  const l = lookup(site);
  const through = run.steps.filter((s): s is Extract<Step, { type: 'port' }> => s.type === 'port' && isPanel(l.device.get(s.deviceId)) && s.deviceId !== ref.deviceId)
    .filter((s, i, all) => all.findIndex((x) => x.deviceId === s.deviceId && x.portId === s.portId) === i)
    .map((s) => `${l.device.get(s.deviceId)?.name} port ${portName(site, s.deviceId, s.portId)}`);
  const via = through.length ? `through ${through.join(', then ')}` : '';
  const e = run.end;
  if (e.type === 'port') {
    const d = l.device.get(e.deviceId);
    return { title: d?.name ?? 'Unknown device', detail: [whichPort(site, e.deviceId, e.portId), via].filter(Boolean).join(', '), deviceId: e.deviceId, portId: e.portId, run };
  }
  if (e.type === 'place') return { title: e.text, detail: via, deviceId: null, portId: null, run };
  if (e.type === 'internet') return { title: `Internet: ${e.text}`, detail: via, deviceId: null, portId: null, run };
  if (e.type === 'loop') return { title: 'Loops back on itself', detail: via, deviceId: null, portId: null, run };
  if (run.cables.length === 0) return { title: '', detail: '', deviceId: null, portId: null, run };
  return { title: `Stops at ${l.device.get(e.deviceId)?.name ?? 'a panel'} port ${portName(site, e.deviceId, e.portId)}`, detail: 'Nothing is recorded past there', deviceId: e.deviceId, portId: e.portId, run };
}

/* ------------------------------------------------------------------ the network as a whole */

/** Some console sockets are USB: they are there for managing it, or say so on the front. On a network jack the name is not enough, as people name the jacks on a patch panel after what is at the other end, and that can be a games console. */
function isConsole(p: PortInfo): boolean {
  const [isNamed, isToManage] = [/console/i.test(p.label), p.group.role === 'management'];
  return p.kind === 'console' || (p.kind === 'usb' ? isNamed || isToManage : isNamed && isToManage);
}

/** Whether a run is part of the network. Power isn't, and neither is a console lead, which is only for setting something up. Either end can give it away, and so can the kind of cable: gear from a spreadsheet has no console socket to put it in. */
export function isNetworkRun(site: Site, run: Run): boolean {
  const l = lookup(site);
  return run.steps.every((s) => {
    if (s.type === 'cable') return l.cable.get(s.cableId)?.kind !== 'console';
    const p = portInfo(site, s.deviceId, s.portId);
    return !p || !(isPowerPort(p.kind) || isConsole(p));
  });
}

/** Some makers print WAN on a port that can be used for anything. */
const isForInternet = (p: PortInfo | undefined): boolean => !!p && (p.group.role === 'wan' || /wan|internet/i.test(p.label));

/** By port, for each type of equipment. Worked out once, because it is asked for every cable. */
const turns = new WeakMap<Template, Map<string, number>>();
/**
 * Which port is a device's main way out when several lead there: the lowest of these. Ports made for the internet come first, then uplinks,
 * then the rest, each by the number printed on them, and USB comes last, where a 4G stick goes. So WAN 1 is the main one and WAN 2 the backup,
 * whichever was written down first, and it stays that way when a lead is taken out and put back.
 */
function turn(site: Site, e: PortRef): number {
  const d = lookup(site).device.get(e.deviceId);
  if (!d) return Number.MAX_SAFE_INTEGER;
  const t = templateOf(site, d);
  let all = turns.get(t);
  if (!all) {
    turns.set(t, all = new Map());
    for (const p of portsOf(t).values()) {
      const sort = isForInternet(p) ? 0 : p.group.role === 'uplink' ? 1 : p.group.role === 'management' || p.kind === 'usb' ? 3 : 2;
      const printed = Math.min(9999, Number(/\d+/.exec(p.label)?.[0] ?? 0));
      all.set(p.id, (sort * 1e4 + printed) * 1e4 + all.size);
    }
  }
  return all.get(e.portId) ?? Number.MAX_SAFE_INTEGER;
}

export type Link = { id: string; a: { deviceId: string; portId: string }; b: { deviceId: string; portId: string }; cables: string[]; panels: string[] };
/** The internet coming straight into a port, with the text on that cable. */
export type Line = { text: string; portId: string; cables: string[]; panels: string[] };

/** The next device on the way to the internet, and the link to it. */
type Up = { deviceId: string; link: Link };

export type NetworkMap = {
  /** Device-to-device links with patch panels folded away. */
  links: Link[];
  linksOf: Map<string, Link[]>;
  /** Every line the internet comes in through, by device, the main one first. */
  lines: Map<string, Line[]>;
  /** The main line of each of those devices. */
  entries: Map<string, Line>;
  /** One step closer to the internet. Entries map to null. Devices with no way out are missing. */
  parent: Map<string, Up | null>;
  /** The same by each device's main way, which can lead past a line of its own: fibre through a box into WAN 1, and 4G straight into WAN 2. */
  way: Map<string, Up | null>;
  children: Map<string, string[]>;
  /** How many devices along the internet is, by the main way. */
  depth: Map<string, number>;
  /** Second ways round between gear that passes traffic on: a loop, or two cables shared on purpose. */
  extra: Link[];
  /** For each cable: 1 when the internet arrives from end a, -1 from end b. Missing when it is not on the way to anything. */
  flow: Map<string, 1 | -1>;
};

const mapCache = new WeakMap<Site, NetworkMap>();

function put<T>(lists: Map<string, T[]>, key: string, x: T): void {
  const list = lists.get(key);
  if (list) list.push(x); else lists.set(key, [x]);
}

export function networkMap(site: Site): NetworkMap {
  const hit = mapCache.get(site);
  if (hit) return hit;
  const l = lookup(site);
  const links: Link[] = [];
  const lines: NetworkMap['lines'] = new Map();
  const seen = new Set<string>();
  for (const c of site.cables) {
    for (const e of [c.a, c.b]) {
      if (e.type !== 'port' || isPanel(l.device.get(e.deviceId)) || !portInfo(site, e.deviceId, e.portId)) continue;
      const run = followFrom(site, e);
      if (!isNetworkRun(site, run)) continue;
      if (run.end.type === 'internet') {
        put(lines, e.deviceId, { text: run.end.text, portId: e.portId, cables: run.cables, panels: run.panels });
      } else if (run.end.type === 'port' && run.end.deviceId !== e.deviceId) {
        const ends = [endKey(e.deviceId, e.portId), endKey(run.end.deviceId, run.end.portId)];
        const id = ends.sort().join('|');
        if (seen.has(id)) continue;
        seen.add(id);
        links.push({ id, a: { deviceId: e.deviceId, portId: e.portId }, b: { deviceId: run.end.deviceId, portId: run.end.portId }, cables: run.cables, panels: run.panels });
      }
    }
  }
  const linksOf = new Map<string, Link[]>();
  for (const k of links) for (const e of [k.a, k.b]) put(linksOf, e.deviceId, k);
  const m: NetworkMap = { links, linksOf, lines, entries: new Map(), parent: new Map(), way: new Map(), children: new Map(), depth: new Map(), extra: [], flow: new Map() };
  for (const [id, all] of lines) {
    if (all.length > 1) all.sort((x, y) => turn(site, { deviceId: id, portId: x.portId }) - turn(site, { deviceId: id, portId: y.portId }));
    m.entries.set(id, all[0]);
    for (const x of all) flowAlong(l.cable, m.flow, x.cables, { deviceId: id, portId: x.portId }, true);
  }
  const used = new Set<string>();
  for (const [id, { up, depth }] of mainWays(site, m)) {
    m.way.set(id, up);
    m.parent.set(id, lines.has(id) ? null : up);
    m.depth.set(id, depth);
    if (!up) continue;
    used.add(up.link.id);
    if (!lines.has(id)) put(m.children, up.deviceId, id);
    flowAlong(l.cable, m.flow, up.link.cables, endAt(up.link, up.deviceId), false);
  }
  // Whatever is left over either closes a circle (a loop) or joins two separate ways in (a backup connection, which is fine).
  const group = new Map<string, string>();
  const root = (id: string): string => {
    let r = id;
    while (group.has(r)) r = group.get(r) as string;
    for (let x = id; x !== r;) { const next = group.get(x) as string; group.set(x, r); x = next; } // straight there next time, because the way can be thousands of steps long
    return r;
  };
  for (const k of links) if (used.has(k.id)) group.set(root(k.b.deviceId), root(k.a.deviceId));
  for (const k of links) {
    if (used.has(k.id)) continue;
    if (![k.a, k.b].every((e) => passesOn(site, e.deviceId) && m.parent.has(e.deviceId))) continue;
    const [ra, rb] = [root(k.a.deviceId), root(k.b.deviceId)];
    if (ra === rb) { m.extra.push(k); continue; }
    group.set(rb, ra);
    // It comes in at a port made for it. With one of those on neither end, or on both, it goes to the one further from the internet.
    const [inA, inB] = [k.a, k.b].map((e) => isForInternet(portInfo(site, e.deviceId, e.portId)));
    const nearA = inA !== inB ? inB : (m.depth.get(k.a.deviceId) ?? 0) <= (m.depth.get(k.b.deviceId) ?? 0);
    flowAlong(l.cable, m.flow, k.cables, nearA ? k.a : k.b, false);
  }
  mapCache.set(site, m);
  return m;
}

const endAt = (k: Link, deviceId: string) => (k.a.deviceId === deviceId ? k.a : k.b);
const farFrom = (k: Link, deviceId: string): string => (k.a.deviceId === deviceId ? k.b : k.a).deviceId;
const passesOn = (site: Site, deviceId: string): boolean => { const d = lookup(site).device.get(deviceId); return !!d && DEVICE_KINDS[d.kind].forwards; };

/** What is missing: devices, with everything that was plugged into them, or one cable. */
type Without = { gone?: ReadonlySet<string>; cableId?: string };

/** Everything the internet still gets to without them. */
function reached(site: Site, m: NetworkMap, { gone = new Set(), cableId }: Without): Set<string> {
  const isWhole = (run: Link | Line): boolean => !run.cables.some((id) => id === cableId) && !run.panels.some((id) => gone.has(id));
  const all = new Set([...m.lines].filter(([id, lines]) => !gone.has(id) && lines.some(isWhole)).map(([id]) => id));
  // Whatever is found is added at the end, so this goes on until there is nothing further out.
  for (const id of all) if (passesOn(site, id)) for (const k of m.linksOf.get(id) ?? []) if (!gone.has(farFrom(k, id)) && isWhole(k)) all.add(farFrom(k, id));
  return all;
}

/**
 * How many cables to look at, over and over, while gear holds out for a better port. A campus with a hundred buildings, and a router in each that has two
 * ways out, needs a sixth of this. Somebody could draw a site where it would go on for hours: there, everything takes the shortest way.
 */
const MOST_LOOKS = 6_000_000;

/**
 * The main way out of every device that has one, nearest to the internet first: the next device along, or null for a line of its own. It is the shortest way,
 * except that ports made for the internet go first however long the way is: with a box or two in front of WAN 1, the 4G in WAN 2 is still the backup.
 */
function mainWays(site: Site, m: NetworkMap): Map<string, { up: Up | null; depth: number }> {
  /** The turn of the port that a way out leaves by. Without a link, that is the device's own main line. */
  const turnOf = (id: string, link?: Link): number => turn(site, link ? endAt(link, id) : { deviceId: id, portId: (m.entries.get(id) as Line).portId });
  let looks = MOST_LOOKS;
  const once = m.links.length * 2 + m.entries.size; // to go past everything
  /** The ports that gear holds out for, best one first, once it has been offered a way by another. The internet really has to come in there: the far end has it from somewhere else than this device. */
  const holdsOutFor = new Map<string, Link[]>();
  const hasBetter = (id: string, up: Up | null): boolean => {
    if (!holdsOutFor.has(id)) {
      if (looks <= 0) return false;
      const made = (m.linksOf.get(id) ?? []).filter((k) => isForInternet(portInfo(site, id, endAt(k, id).portId)) && passesOn(site, farFrom(k, id)));
      if (!made.some((k) => turnOf(id, k) < turnOf(id, up?.link))) return false;
      looks -= once;
      const others = reached(site, m, { gone: new Set([id]) });
      holdsOutFor.set(id, made.filter((k) => others.has(farFrom(k, id))).sort((x, y) => turnOf(id, x) - turnOf(id, y)));
    }
    const best = holdsOutFor.get(id)?.[0];
    return !!best && turnOf(id, best) < turnOf(id, up?.link);
  };
  for (;;) {
    looks -= once;
    if (looks <= 0) holdsOutFor.clear(); // from here on nothing holds out any more
    const ways: ReturnType<typeof mainWays> = new Map();
    const offer = (id: string, up: Up | null, depth: number): void => {
      const now = ways.get(id);
      // Of two ways that are just as short it goes by the main one, as it does with two lines.
      if (now) { if (up && now.up && now.depth === depth && turnOf(id, up.link) < turnOf(id, now.up.link)) now.up = up; }
      else if (!hasBetter(id, up)) ways.set(id, { up, depth });
    };
    for (const id of m.entries.keys()) offer(id, null, 0);
    for (const [id, { depth }] of ways) if (passesOn(site, id)) for (const k of m.linksOf.get(id) ?? []) offer(farFrom(k, id), { deviceId: id, link: k }, depth + 1);
    // Gear can hold out for other gear that holds out for it. Then nothing comes to either, and each tries its next port.
    const stuck = [...holdsOutFor].filter(([id, ports]) => ports.length && !ways.has(id));
    if (!stuck.length) return ways;
    for (const [, ports] of stuck) ports.shift();
  }
}

/** Marks which way the internet travels along a run of cables. `start` is the port the run leaves from (or arrives at, when `arriving`). */
function flowAlong(cables: Map<string, Cable>, flow: Map<string, 1 | -1>, ids: string[], start: { deviceId: string; portId: string }, arriving: boolean): void {
  // Runs are stored in walking order from whichever end was found first, so work out the order from `start`.
  const has = (c: Cable | undefined, deviceId: string, portId: string, side: Side | null): 'a' | 'b' | null => {
    if (!c) return null;
    for (const end of ['a', 'b'] as const) {
      const e = c[end];
      if (e.type === 'port' && e.deviceId === deviceId && e.portId === portId && (side === null || e.side === side)) return end;
    }
    return null;
  };
  const order = has(cables.get(ids[0]), start.deviceId, start.portId, null) ? ids : [...ids].reverse();
  let at: { deviceId: string; portId: string; side: Side } = { ...start, side: 'front' };
  for (const id of order) {
    const c = cables.get(id);
    const near = has(c, at.deviceId, at.portId, at.side);
    if (!c || !near) return;
    const leavesFromA = near === 'a';
    flow.set(id, leavesFromA !== arriving ? 1 : -1);
    const far = leavesFromA ? c.b : c.a;
    if (far.type !== 'port') return;
    at = { deviceId: far.deviceId, portId: far.portId, side: far.side === 'front' ? 'back' : 'front' };
  }
}

export type PathStop = { deviceId: string; /** The port facing the internet. */ up: string | null; /** The port facing the device asked about. */ down: string | null };
export type InternetPath = {
  /** From the device back to where the internet comes in. */
  stops: PathStop[];
  cables: string[];
  /** The name of the internet service, or '' when there is no recorded way out. */
  service: string;
};

/** The way from a device back to the internet. */
export function pathToInternet(site: Site, deviceId: string): InternetPath {
  const m = networkMap(site);
  const path: InternetPath = { stops: [], cables: [], service: '' };
  if (!m.way.has(deviceId)) return path;
  let id = deviceId;
  let down: string | null = null;
  for (;;) {
    const up = m.way.get(id);
    if (!up) {
      const entry = m.entries.get(id);
      path.stops.push({ deviceId: id, up: entry?.portId ?? null, down });
      path.cables.push(...(entry?.cables ?? []));
      path.service = entry?.text ?? '';
      return path;
    }
    path.stops.push({ deviceId: id, up: endAt(up.link, id).portId, down });
    path.cables.push(...up.link.cables);
    id = up.deviceId;
    down = endAt(up.link, id).portId;
  }
}

/** Every device that would lose the internet if this one stopped working. For a patch panel, that is when it comes out and takes every cable through it along. */
export const dependsOn = (site: Site, deviceId: string): string[] => cutOff(site, { gone: new Set([deviceId]) });

/** Every device that would lose the internet if this cable came out. Nothing, when there is another way round. */
export const dependsOnCable = (site: Site, cableId: string): string[] => cutOff(site, { cableId });

/** Every other device that has a way to the internet with them, and none without. */
export function cutOff(site: Site, without: Without): string[] {
  const m = networkMap(site);
  const left = reached(site, m, without);
  return [...m.parent.keys()].filter((id) => !without.gone?.has(id) && !left.has(id));
}
