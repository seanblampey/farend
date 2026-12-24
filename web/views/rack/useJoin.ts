// Connecting two ports by picking or dragging between them. The colour stays put, so forty leads can go in quickly.
import { useState } from 'react';
import { handLead, whyNotConnect, whyTaken } from '../../../shared/joins.ts';
import { describeEnd, lookup, portInfo } from '../../../shared/lookup.ts';
import { makeCable, portEnd } from '../../../shared/make.ts';
import type { Site } from '../../../shared/schema.ts';
import { useSiteStore } from '../../app/site.tsx';
import type { Events3D, Jack3D, Pick3D, View3D } from '../../three/types.ts';
import { say, unsay } from '../../ui/index.ts';

export type End = Jack3D;
const nameOf = (site: Site, e: End): string => describeEnd(site, portEnd(e.deviceId, e.portId, e.side));

/** What to say while ports are being connected: how to start, what has been picked, or where the cable in the hand would go. */
export function joinWords(site: Site, from: End | null, pulled: Events3D['connect'] | null): { words: string; bad: boolean } {
  if (pulled) {
    const no = pulled.to ? whyNotConnect(site, pulled.from, pulled.to) : whyTaken(site, pulled.from);
    if (no) return { words: no, bad: true };
    return { words: pulled.to ? `${nameOf(site, pulled.from)} to ${nameOf(site, pulled.to)}` : `From ${nameOf(site, pulled.from)}. Take it to the other end.`, bad: false };
  }
  return { words: from ? `From ${nameOf(site, from)}. Now pick the other end.` : 'Drag from one port to another, or pick both. Pick equipment to come closer.', bad: false };
}

type Meant = { do: 'pick'; end: End } | { do: 'look'; view: View3D } | { do: 'say'; words: string } | { do: 'drop' };
/** What picking something in the picture means while ports are being connected. Whatever is in the hand stays there while people move about. */
export function joinPick(site: Site, p: Pick3D | null): Meant {
  if (p?.type === 'port') return { do: 'pick', end: { deviceId: p.deviceId, portId: p.portId, side: p.side } };
  if (p?.type !== 'device') return { do: 'drop' };
  const name = lookup(site).device.get(p.deviceId)?.name;
  if (!p.near) return { do: 'say', words: `${name ?? 'That'} has no ports.` };
  return p.close ? { do: 'say', words: `Pick a port on ${name ?? 'it'}.` } : { do: 'look', view: { type: 'jacks', deviceId: p.deviceId, near: p.near } };
}

/** Says why something led nowhere. */
const refuse = (why: string): void => say(why, { tone: 'bad', about: 'joining' });

export function useJoin(onJoined: (cableId: string) => void) {
  const store = useSiteStore();
  const [from, setFrom] = useState<End | null>(null);
  const [pulled, setPulled] = useState<Events3D['connect'] | null>(null);
  /** null leaves the colour open. */
  const [color, setColor] = useState<string | null>(null);

  const join = async (a: End, b: End) => {
    const { site, change } = store.getState();
    const no = whyNotConnect(site, a, b);
    if (no) { refuse(no); return; }
    const [ka, kb] = [a, b].map((e) => portInfo(site, e.deviceId, e.portId)!.kind);
    const [ea, eb] = [portEnd(a.deviceId, a.portId, a.side), portEnd(b.deviceId, b.portId, b.side)];
    const cable = makeCable({ a: ea, b: eb, ...handLead(ka, kb, color), status: 'confirmed' });
    if (await change([{ op: 'cable.add', cable }], `${describeEnd(site, ea)} now goes to ${describeEnd(site, eb)}`)) { setFrom(null); onJoined(cable.id); }
  };
  /** The first pick starts a cable, the second finishes it. Picking the same port again lets go. */
  const pick = (e: End) => {
    const { site } = store.getState();
    unsay('joining');
    if (from && from.deviceId === e.deviceId && from.portId === e.portId && from.side === e.side) { setFrom(null); return; }
    const no = whyTaken(site, e);
    if (no) { refuse(no); return; }
    if (from) void join(from, e); else setFrom(e);
  };
  /** A cable is being pulled by hand, or has just been let go. */
  const pull = (c: Events3D['connect']) => {
    setPulled(c.done ? null : c);
    unsay('joining');
    if (c.done && c.to) void join(c.from, c.to);
  };
  /** Lets go of whatever is in the hand. */
  const drop = () => { setFrom(null); setPulled(null); unsay('joining'); };
  /** Does what picking this in the picture means. `look` moves the camera. */
  const act = (p: Pick3D | null, look: (view: View3D) => void) => {
    const meant = joinPick(store.getState().site, p);
    if (meant.do === 'pick') { pick(meant.end); return; }
    if (meant.do === 'drop') { drop(); return; }
    unsay('joining');
    if (meant.do === 'look') look(meant.view); else say(meant.words, { about: 'joining' });
  };
  return { from, pulled, color, setColor, pick, pull, drop, act };
}
