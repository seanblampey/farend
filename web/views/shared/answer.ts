// What to tell someone pointing at a port or a cable: a sentence that ends in the thing they wanted to know.
import { deviceLive, portLive, type Target } from '../../../shared/live.ts';
import { portLight, type Light } from '../../../shared/light.ts';
import { endKey, isPanel, lookup, otherEnd, portInfo, portName, portsOf, templateOf, whereIs, whichPort } from '../../../shared/lookup.ts';
import type { Site, SiteLive } from '../../../shared/schema.ts';
import { dependsOnCable, followFrom, wholeRun, type Run, type RunEnd } from '../../../shared/trace.ts';
import { DEVICE_KINDS, PORT_KINDS, capital, count, isPowerPort, isUsualJacket, jacketName, takesPower } from '../../../shared/words.ts';
import { ago } from '../../app/time.ts';

export type Asked = Extract<Target, { type: 'port' | 'cable' | 'device' }>;

export type Answer = {
  /** The first half of the sentence. `label` is what is printed on the thing itself: 'Port' '17' on 'Core switch' 'goes to'. */
  asked: { before: string; label: string; device: { id: string; name: string } | null; verb: string };
  /** The second half, for the big words: 'Till 2', 'The internet', 'Core switch and Office switch'. */
  title: string;
  /** Where that is, or what to make of it. */
  where: string;
  /** The device `title` names, when it names one. */
  deviceId: string | null;
  /** What a scan saw there instead, when it isn't in the record. Visitors only hear about these when addresses are shared. */
  hostKey?: string;
  run: Run;
  /** The cable in the port, or the one asked about. */
  cableId: string | null;
};


/** 'Port 3', 'Outlet 2', or 'The power inlet', which only needs its label when there are two. */
function jackWords(site: Site, deviceId: string, portId: string): { before: string; label: string } {
  const kind = portInfo(site, deviceId, portId)?.kind;
  const label = portName(site, deviceId, portId);
  if (!kind || !takesPower(kind)) return { before: kind === 'outlet' ? 'Outlet' : 'Port', label };
  return whichPort(site, deviceId, portId) ? { before: PORT_KINDS[kind], label } : { before: `The ${PORT_KINDS[kind].toLowerCase()}`, label: '' };
}

type End = { name: string; /** 'port 47', when it has more than one. */ jack: string; where: string; deviceId: string | null; /** Out in the building, where someone at the rack can't see it. */ out: boolean; known: boolean };

function endOf(site: Site, e: RunEnd): End {
  const plain = { jack: '', where: '', deviceId: null, out: false, known: false };
  if (e.type === 'place') return { ...plain, name: e.text, out: true, known: true };
  if (e.type === 'internet') return { ...plain, name: 'The internet', where: e.text, out: true, known: true };
  if (e.type === 'loop') return { ...plain, name: 'Itself', where: 'It goes round in a circle, which can stop a whole network.', known: true };
  const l = lookup(site);
  const d = l.device.get(e.deviceId);
  if (e.type === 'open') return { ...plain, name: `${d?.name ?? 'A panel'} port ${portName(site, e.deviceId, e.portId)}`, where: 'Nobody has written down where it goes from there.' };
  if (!d) return { ...plain, name: 'Something not in the record' };
  const jack = whichPort(site, d.id, e.portId);
  return { name: d.name, jack, where: [capital(jack), whereIs(site, d)].filter(Boolean).join(', '), deviceId: d.id, out: d.place.type !== 'rack', known: true };
}

function answerPort(site: Site, live: SiteLive, deviceId: string, portId: string): Answer | null {
  const l = lookup(site);
  const d = l.device.get(deviceId);
  const info = portInfo(site, deviceId, portId);
  if (!d || !info) return null;
  const device = { id: d.id, name: d.name };
  const jack = jackWords(site, deviceId, portId);
  const front = followFrom(site, { deviceId, portId });
  const back = isPanel(d) ? followFrom(site, { deviceId, portId, side: 'back' }) : null;
  const way = back?.cables.length ? back : front;
  const cableId = (l.cableAt.get(endKey(deviceId, portId)) ?? (back ? l.cableAt.get(endKey(deviceId, portId, 'back')) : undefined))?.id ?? null;
  const base = { run: wholeRun(site, { deviceId, portId }), cableId };
  if (!way.cables.length) {
    // It is running, so it is plugged in somewhere.
    if (takesPower(info.kind)) return { ...base, asked: { ...jack, device, verb: '' }, title: 'Not in the record', where: 'Nobody has written down where it gets its power.', deviceId: null };
    const now = portLive(site, live, deviceId, portId);
    if (now.state === 'up' && !d.ports[portId]?.off) return { ...base, asked: { ...jack, device, verb: 'goes to' }, title: now.seen[0]?.name || 'Something not in the record', where: 'The switch can see it, but nobody has written it down.', deviceId: null, hostKey: now.seen[0]?.key };
    return { ...base, asked: { ...jack, device, verb: '' }, title: 'Nothing plugged in', where: 'That is what the record says. If you can see a cable in it, nobody has written it down.', deviceId: null };
  }
  const end = endOf(site, way.end);
  const halfKnown = back && !back.cables.length;
  return {
    ...base, asked: { ...jack, device, verb: takesPower(info.kind) ? 'is fed from' : 'goes to' }, title: end.name, deviceId: end.deviceId,
    where: halfKnown ? `${end.where}. Nobody has written down what is behind the panel.` : end.where,
  };
}

function answerCable(site: Site, id: string): Answer | null {
  const c = lookup(site).cable.get(id);
  if (!c) return null;
  const run = wholeRun(site, { cableId: id });
  const first = run.steps[0];
  // A run that starts at a panel starts there because nobody knows what is behind it.
  const near = first?.type === 'port' && endOf(site, isPanel(lookup(site).device.get(first.deviceId)) ? { ...first, type: 'open' } : first);
  const far = endOf(site, run.end);
  const colour = isUsualJacket(c.color) ? `${jacketName(c.color).toLowerCase()} ` : '';
  const asked = { before: c.label ? 'Cable' : `This ${colour}cable`, label: c.label, device: null };
  const base = { run, cableId: id };
  const ends = near ? [near, far] : [far];
  const [known, unknown] = [ends.filter((e) => e.known), ends.filter((e) => !e.known)];
  const out = known.filter((e) => e.out);
  const one = known.length === 1 ? known[0] : out.length === 1 ? out[0] : null;
  if (one) return { ...base, asked: { ...asked, verb: 'goes to' }, title: one.name, deviceId: one.deviceId, where: unknown.length ? `${one.where}. Nobody has written down the other end.` : one.where };
  if (known.length === 2) {
    const [one, two] = known.filter((e) => e.jack);
    return { ...base, asked: { ...asked, verb: 'joins' }, title: `${known[0].name} and ${known[1].name}`, deviceId: null, where: two ? `${capital(one.jack)} to ${two.jack}` : one ? `${capital(one.jack)} on ${one.name}` : '' };
  }
  return { ...base, asked: { ...asked, verb: 'goes to' }, title: far.name, deviceId: null, where: far.where };
}

/** Someone looking for a till wants to know which port it is in. Only for things out in the building with a single lead: anything else has more to say. */
function answerDevice(site: Site, id: string): Answer | null {
  const l = lookup(site);
  const d = l.device.get(id);
  if (!d || d.place.type === 'rack') return null;
  const used = [...portsOf(templateOf(site, d)).values()].filter((p) => !isPowerPort(p.kind) && l.cableAt.has(endKey(id, p.id)));
  if (used.length !== 1) return null;
  const run = followFrom(site, { deviceId: id, portId: used[0].id });
  const end = endOf(site, run.end);
  const base = { asked: { before: d.name, label: '', device: null, verb: 'is plugged into' }, run, cableId: run.cables[0] ?? null };
  if (!end.deviceId || run.end.type !== 'port') return { ...base, title: end.name, where: end.where, deviceId: null };
  return { ...base, title: [end.name, end.jack].filter(Boolean).join(' '), where: whereIs(site, l.device.get(end.deviceId)!), deviceId: end.deviceId };
}

/** null when there is no short answer, or the thing is not in the record. */
export const answerOf = (site: Site, live: SiteLive, of: Asked): Answer | null => (of.type === 'port' ? answerPort(site, live, of.deviceId, of.portId) : of.type === 'cable' ? answerCable(site, of.id) : answerDevice(site, of.id));

/** The sentence in one piece, for reading aloud. */
export const inWords = ({ asked: { before, label, device, verb }, title }: Answer): string => `${[before, label, device && `on ${device.name}`, verb].filter(Boolean).join(' ')}${verb ? ' ' : ': '}${title}`;

/** Whether it is alive: something that has gone quiet first, then what a switch says about the link. null when nobody has told us. */
export function pulseOf(site: Site, live: SiteLive, a: Answer, now: number): { light: Light; words: string } | null {
  const l = lookup(site);
  if (!a.cableId && a.asked.verb === '') return null; // the big words have already said that nothing is there
  const far = a.deviceId ? deviceLive(site, live, a.deviceId) : null;
  if (far?.state === 'quiet') return { light: 'off', words: `Gone quiet${far.host ? `, last answered ${ago(far.host.lastSeen, now)}` : ''}` };
  const jacks = a.run.steps.flatMap((s) => { const d = s.type === 'port' && l.device.get(s.deviceId); return d && !isPanel(d) ? [{ d, portId: s.portId }] : []; });
  // A switch speaks for this very port. The thing on the far end may have been moved to another one since it was written down.
  for (const { d, portId } of jacks.sort((x, y) => Number(DEVICE_KINDS[y.d.kind].forwards) - Number(DEVICE_KINDS[x.d.kind].forwards))) {
    if (d.ports[portId]?.off || portLive(site, live, d.id, portId).state !== 'unknown') return portLight(site, live, d.id, portId);
  }
  return far?.state === 'up' ? { light: 'good', words: 'On the network' } : null;
}

/** The device each of its power sockets is fed from. '' for a socket nobody has written down, and for one on a wall. */
function feeds(site: Site, deviceId: string): string[] {
  const l = lookup(site);
  const d = l.device.get(deviceId);
  const sockets = d ? [...portsOf(templateOf(site, d)).values()].filter((p) => takesPower(p.kind)) : [];
  return sockets.map((p) => {
    const lead = l.cableAt.get(endKey(deviceId, p.id));
    const from = lead && otherEnd(lead, { deviceId, portId: p.id });
    return from?.type === 'port' ? from.deviceId : '';
  });
}

export type Pulled = {
  /** The device this lead powers, when it has no other socket. */
  dark: string | null;
  /** What gets its power from there, and goes dark with it. */
  with: string[];
  /** Everything that loses the internet, leaving out what already has. */
  cut: string[];
};
/** What goes wrong if someone pulls it out. */
export function ifPulled(site: Site, live: SiteLive, a: Answer, now: number): Pulled {
  const nothing: Pulled = { dark: null, with: [], cut: [] };
  if (!a.cableId || pulseOf(site, live, a, now)?.light === 'off') return nothing;
  const l = lookup(site);
  const inlet = a.run.steps.find((s) => s.type === 'port' && takesPower(portInfo(site, s.deviceId, s.portId)?.kind));
  if (inlet?.type !== 'port') return { ...nothing, cut: dependsOnCable(site, a.cableId).filter((id) => deviceLive(site, live, id).state !== 'quiet') };
  if (feeds(site, inlet.deviceId).length > 1) return nothing;
  const dark = new Set([inlet.deviceId]);
  // The set grows while it is being read. Something with two power sockets only goes dark once both of its sources have.
  for (const id of dark) for (const { a: x, b: y } of l.cablesOf.get(id) ?? []) for (const e of [x, y]) {
    if (e.type !== 'port' || dark.has(e.deviceId)) continue;
    const from = feeds(site, e.deviceId);
    if (from.length && from.every((f) => dark.has(f))) dark.add(e.deviceId);
  }
  return { ...nothing, dark: inlet.deviceId, with: [...dark].slice(1) };
}

/** 'Pull it out and Till 2 loses the internet.' Only for when something is lost. */
export function pullWords(site: Site, { dark, with: others, cut }: Pulled): string {
  const name = (id: string): string => lookup(site).device.get(id)?.name ?? 'one thing';
  const some = (ids: string[], many: string): string => (ids.length === 1 ? name(ids[0]) : many);
  if (dark) return `Pull it out and ${name(dark)}${others.length ? ` and ${some(others, `the ${others.length} things it powers`)} lose` : ' loses'} power.`;
  return `Pull it out and ${some(cut, count(cut.length, 'thing'))} ${cut.length === 1 ? 'loses' : 'lose'} the internet.`;
}
