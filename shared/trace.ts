// Following cables: from a port to its far end, and from any device back to the internet.
import { endKey, isPanel, lookup, otherEnd, portInfo, portName, type PortRef, type Side } from './lookup.ts';
import type { Cable, Site } from './schema.ts';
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
    const only = d && portInfo(site, e.deviceId, e.portId)?.group.count === 1 && (site.templates[d.templateId]?.groups.length ?? 0) === 1;
    return { title: d?.name ?? 'Unknown device', detail: [only ? '' : `port ${portName(site, e.deviceId, e.portId)}`, via].filter(Boolean).join(', '), deviceId: e.deviceId, portId: e.portId, run };
  }
  if (e.type === 'place') return { title: e.text, detail: via, deviceId: null, portId: null, run };
  if (e.type === 'internet') return { title: `Internet: ${e.text}`, detail: via, deviceId: null, portId: null, run };
  if (e.type === 'loop') return { title: 'Loops back on itself', detail: via, deviceId: null, portId: null, run };
  if (run.cables.length === 0) return { title: '', detail: '', deviceId: null, portId: null, run };
  return { title: `Stops at ${l.device.get(e.deviceId)?.name ?? 'a panel'} port ${portName(site, e.deviceId, e.portId)}`, detail: 'Nothing is recorded past there', deviceId: e.deviceId, portId: e.portId, run };
}

/* ------------------------------------------------------------------ the network as a whole */

export type Link = { id: string; a: { deviceId: string; portId: string }; b: { deviceId: string; portId: string }; cables: string[]; panels: string[] };

export type NetworkMap = {
  /** Device-to-device links with patch panels folded away. */
  links: Link[];
  linksOf: Map<string, Link[]>;
  /** Devices the internet comes in through, with the text on that cable. */
  entries: Map<string, { text: string; portId: string; cables: string[] }>;
  /** One step closer to the internet. Entries map to null. Devices with no way out are missing. */
  parent: Map<string, { deviceId: string; link: Link } | null>;
  children: Map<string, string[]>;
  depth: Map<string, number>;
  /** Second ways round between gear that passes traffic on: a loop, or two cables shared on purpose. */
  extra: Link[];
  /** For each cable: 1 when the internet arrives from end a, -1 from end b. Missing when it is not on the way to anything. */
  flow: Map<string, 1 | -1>;
};

const mapCache = new WeakMap<Site, NetworkMap>();

export function networkMap(site: Site): NetworkMap {
  const hit = mapCache.get(site);
  if (hit) return hit;
  const l = lookup(site);
  const links: Link[] = [];
  const entries: NetworkMap['entries'] = new Map();
  const seen = new Set<string>();
  for (const c of site.cables) {
    for (const e of [c.a, c.b]) {
      if (e.type !== 'port' || isPanel(l.device.get(e.deviceId))) continue;
      const kind = portInfo(site, e.deviceId, e.portId)?.kind;
      if (!kind || isPowerPort(kind)) continue;
      const run = followFrom(site, e);
      if (run.end.type === 'internet') {
        if (!entries.has(e.deviceId)) entries.set(e.deviceId, { text: run.end.text, portId: e.portId, cables: run.cables });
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
  for (const k of links) for (const e of [k.a, k.b]) {
    const list = linksOf.get(e.deviceId);
    if (list) list.push(k); else linksOf.set(e.deviceId, [k]);
  }
  const m: NetworkMap = { links, linksOf, entries, parent: new Map(), children: new Map(), depth: new Map(), extra: [], flow: new Map() };
  const queue: string[] = [];
  for (const [id, entry] of entries) {
    m.parent.set(id, null);
    m.depth.set(id, 0);
    queue.push(id);
    flowAlong(l.cable, m.flow, entry.cables, { deviceId: id, portId: entry.portId }, true);
  }
  const used = new Set<string>();
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    const d = l.device.get(id);
    if (!d || !DEVICE_KINDS[d.kind].forwards) continue;
    for (const k of linksOf.get(id) ?? []) {
      const [near, far] = k.a.deviceId === id ? [k.a, k.b] : [k.b, k.a];
      if (m.parent.has(far.deviceId)) continue;
      used.add(k.id);
      m.parent.set(far.deviceId, { deviceId: id, link: k });
      m.depth.set(far.deviceId, (m.depth.get(id) ?? 0) + 1);
      m.children.set(id, [...(m.children.get(id) ?? []), far.deviceId]);
      flowAlong(l.cable, m.flow, k.cables, near, false);
      queue.push(far.deviceId);
    }
  }
  // Whatever is left over either closes a circle (a loop) or joins two separate ways in (a backup connection, which is fine).
  const group = new Map<string, string>();
  const root = (id: string): string => { let r = id; while (group.has(r)) r = group.get(r) as string; return r; };
  for (const k of links) if (used.has(k.id)) group.set(root(k.b.deviceId), root(k.a.deviceId));
  for (const k of links) {
    if (used.has(k.id)) continue;
    const passesOn = [k.a, k.b].every((e) => { const d = l.device.get(e.deviceId); return d && DEVICE_KINDS[d.kind].forwards && m.parent.has(e.deviceId); });
    if (!passesOn) continue;
    const [ra, rb] = [root(k.a.deviceId), root(k.b.deviceId)];
    if (ra === rb) { m.extra.push(k); continue; }
    group.set(rb, ra);
    const nearA = (m.depth.get(k.a.deviceId) ?? 0) <= (m.depth.get(k.b.deviceId) ?? 0);
    flowAlong(l.cable, m.flow, k.cables, nearA ? k.a : k.b, false);
  }
  mapCache.set(site, m);
  return m;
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
  if (!m.parent.has(deviceId)) return path;
  let id = deviceId;
  let down: string | null = null;
  for (;;) {
    const up = m.parent.get(id);
    if (!up) {
      const entry = m.entries.get(id);
      path.stops.push({ deviceId: id, up: entry?.portId ?? null, down });
      path.cables.push(...(entry?.cables ?? []));
      path.service = entry?.text ?? '';
      return path;
    }
    const mine = up.link.a.deviceId === id ? up.link.a : up.link.b;
    const theirs = up.link.a.deviceId === id ? up.link.b : up.link.a;
    path.stops.push({ deviceId: id, up: mine.portId, down });
    path.cables.push(...up.link.cables);
    id = up.deviceId;
    down = theirs.portId;
  }
}

/** Every device that would lose the internet if this one stopped working. */
export function dependsOn(site: Site, deviceId: string): string[] {
  return networkMap(site).parent.has(deviceId) ? cutOff(site, { deviceId }) : [];
}

/** Every device that would lose the internet if this cable came out. Nothing, when there is another way round. */
export const dependsOnCable = (site: Site, cableId: string): string[] => cutOff(site, { cableId });

function cutOff(site: Site, without: { deviceId?: string; cableId?: string }): string[] {
  const m = networkMap(site);
  const l = lookup(site);
  const cut = (cables: string[]) => without.cableId != null && cables.includes(without.cableId);
  const queue = [...m.entries].filter(([id, e]) => id !== without.deviceId && !cut(e.cables)).map(([id]) => id);
  const reached = new Set(queue);
  for (const id of queue) {
    const d = l.device.get(id);
    if (!d || !DEVICE_KINDS[d.kind].forwards) continue;
    for (const k of m.linksOf.get(id) ?? []) {
      const next = k.a.deviceId === id ? k.b.deviceId : k.a.deviceId;
      if (next === without.deviceId || reached.has(next) || cut(k.cables)) continue;
      reached.add(next);
      queue.push(next);
    }
  }
  return [...m.parent.keys()].filter((id) => id !== without.deviceId && !reached.has(id));
}
