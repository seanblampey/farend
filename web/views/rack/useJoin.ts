// Connecting two ports by picking or dragging between them. The colour stays put, so forty leads can go in quickly.
import { useState } from 'react';
import { usualCable, usualColour, whyNotConnect, whyTaken } from '../../../shared/joins.ts';
import { describeEnd, portInfo } from '../../../shared/lookup.ts';
import { makeCable, portEnd } from '../../../shared/make.ts';
import type { Site } from '../../../shared/schema.ts';
import { useSiteStore } from '../../app/site.tsx';
import type { Events3D, Jack3D } from '../../three/types.ts';
import { say } from '../../ui/index.ts';

export type End = Jack3D;
const nameOf = (site: Site, e: End): string => describeEnd(site, portEnd(e.deviceId, e.portId, e.side));

/** What to say while ports are being connected: how to start, what has been picked, or where the cable in the hand would go. */
export function joinWords(site: Site, from: End | null, pulled: Events3D['connect'] | null): { words: string; bad: boolean } {
  if (pulled) {
    const no = pulled.to ? whyNotConnect(site, pulled.from, pulled.to) : whyTaken(site, pulled.from);
    if (no) return { words: no, bad: true };
    return { words: pulled.to ? `${nameOf(site, pulled.from)} to ${nameOf(site, pulled.to)}` : `From ${nameOf(site, pulled.from)}. Take it to the other end.`, bad: false };
  }
  return { words: from ? `From ${nameOf(site, from)}. Now pick the other end.` : 'Drag from one port to another, or pick both.', bad: false };
}

export function useJoin(onJoined: (cableId: string) => void) {
  const store = useSiteStore();
  const [from, setFrom] = useState<End | null>(null);
  const [pulled, setPulled] = useState<Events3D['connect'] | null>(null);
  const [color, setColor] = useState('#2563c9');

  const join = async (a: End, b: End) => {
    const { site, change } = store.getState();
    const no = whyNotConnect(site, a, b);
    if (no) { say(no, { tone: 'bad' }); return; }
    const [ka, kb] = [a, b].map((e) => portInfo(site, e.deviceId, e.portId)!.kind);
    const kind = usualCable(ka, kb);
    const [ea, eb] = [portEnd(a.deviceId, a.portId, a.side), portEnd(b.deviceId, b.portId, b.side)];
    const cable = makeCable({ a: ea, b: eb, kind, color: usualColour(kind) ?? color, status: 'confirmed' });
    if (await change([{ op: 'cable.add', cable }], `${describeEnd(site, ea)} now goes to ${describeEnd(site, eb)}`)) { setFrom(null); onJoined(cable.id); }
  };
  /** The first pick starts a cable, the second finishes it. Picking the same port again lets go. */
  const pick = (e: End) => {
    const { site } = store.getState();
    if (from && from.deviceId === e.deviceId && from.portId === e.portId && from.side === e.side) { setFrom(null); return; }
    const no = whyTaken(site, e);
    if (no) { say(no, { tone: 'bad' }); return; }
    if (from) void join(from, e); else setFrom(e);
  };
  /** A cable is being pulled by hand, or has just been let go. */
  const pull = (c: Events3D['connect']) => {
    setPulled(c.done ? null : c);
    if (c.done && c.to) void join(c.from, c.to);
  };
  return { from, pulled, color, setColor, pick, pull, drop: () => { setFrom(null); setPulled(null); } };
}
