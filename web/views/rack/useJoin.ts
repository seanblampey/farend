// Connecting two ports by picking or dragging between them. The colour stays put, so forty leads can go in quickly.
import { useState } from 'react';
import { usualCable, usualColour, whyNotJoin } from '../../../shared/joins.ts';
import { describeEnd, endKey, lookup, portInfo, type Side } from '../../../shared/lookup.ts';
import { makeCable, portEnd } from '../../../shared/make.ts';
import { useSiteStore } from '../../app/site.tsx';
import { say } from '../../ui/index.ts';

export type End = { deviceId: string; portId: string; side: Side };

export function useJoin(onJoined: (cableId: string) => void) {
  const store = useSiteStore();
  const [from, setFrom] = useState<End | null>(null);
  const [color, setColor] = useState('#2563c9');

  const join = async (a: End, b: End) => {
    const { site, change } = store.getState();
    const kinds = [a, b].map((e) => portInfo(site, e.deviceId, e.portId)?.kind);
    if (!kinds[0] || !kinds[1]) return;
    const no = whyNotJoin(kinds[0], kinds[1]);
    if (no) { say(no, { tone: 'bad' }); return; }
    const kind = usualCable(kinds[0], kinds[1]);
    const [ea, eb] = [portEnd(a.deviceId, a.portId, a.side), portEnd(b.deviceId, b.portId, b.side)];
    const cable = makeCable({ a: ea, b: eb, kind, color: usualColour(kind) ?? color, status: 'confirmed' });
    if (await change([{ op: 'cable.add', cable }], `${describeEnd(site, ea)} now goes to ${describeEnd(site, eb)}`)) { setFrom(null); onJoined(cable.id); }
  };
  /** The first pick starts a cable, the second finishes it. Picking the same port again lets go. */
  const pick = (e: End) => {
    const { site } = store.getState();
    if (from && from.deviceId === e.deviceId && from.portId === e.portId && from.side === e.side) { setFrom(null); return; }
    if (lookup(site).cableAt.has(endKey(e.deviceId, e.portId, e.side))) { say(`${describeEnd(site, portEnd(e.deviceId, e.portId, e.side))} already has a cable in it.`, { tone: 'bad' }); return; }
    if (from) void join(from, e); else setFrom(e);
  };
  return { from, color, setColor, pick, join, drop: () => setFrom(null) };
}
