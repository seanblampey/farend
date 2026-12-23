// Runs in the record that stop short: where they stop, and how to carry one on to where the network says it goes.
import { lookup, type Side } from '../../lookup.ts';
import { makeCable, portEnd } from '../../make.ts';
import type { Cable, CableEnd, Op, Site, SwitchPort } from '../../schema.ts';
import { followFrom } from '../../trace.ts';
import type { Socket } from '../paths.ts';

export type LooseEnd =
  /** A jack with nothing in it. `isFurther` when it is a patch panel jack along the way rather than the port itself. */
  | { type: 'jack'; at: Socket & { side: Side }; isFurther: boolean }
  /** A cable whose far end is only described in words. */
  | { type: 'words'; cable: Cable; end: 'a' | 'b'; text: string };

/** Where the run from this port stops, or null when it goes all the way to something. */
export function looseEnd(site: Site, from: Socket): LooseEnd | null {
  const { end, cables } = followFrom(site, from);
  if (end.type === 'open') return { type: 'jack', at: { deviceId: end.deviceId, portId: end.portId, side: end.side }, isFurther: cables.length > 0 };
  const last = lookup(site).cable.get(cables.at(-1) ?? '');
  return end.type === 'place' && last ? { type: 'words', cable: last, end: last.a.type === 'place' ? 'a' : 'b', text: end.text } : null;
}

/** What the switch can say about the cable in one of its ports. */
export function leadIn(port: SwitchPort): Pick<Cable, 'kind' | 'speed' | 'watts'> {
  return { kind: port.kind === 'rj45' ? 'cat6' : 'other', speed: port.speed || null, watts: port.watts && port.watts <= 2000 ? port.watts : null };
}

/** Puts one end of a cable somewhere else. Nobody has looked at it yet, so it needs confirming, unless it is already flagged for something worse. */
export function moveEnd(cable: Cable, end: 'a' | 'b', to: CableEnd, more: Partial<Pick<Cable, 'a' | 'b' | 'notes'>> = {}): Op {
  return { op: 'cable.update', id: cable.id, patch: { [end]: to, ...more, ...(cable.status === 'confirmed' && { status: 'to-confirm' }) } };
}

/** Which end of a cable is in this jack. */
export const endAt = (cable: Cable, at: Socket): 'a' | 'b' => (cable.a.type === 'port' && cable.a.deviceId === at.deviceId && cable.a.portId === at.portId ? 'a' : 'b');

const LONGEST_NOTE = 4000; // what the data shape allows

/** Joins two runs that both stop short. null when joining them would mean guessing which of them is written down wrongly. */
export function join(near: LooseEnd, far: LooseEnd, id: string, lead: Partial<Cable>): Op | null {
  if (near.type === 'jack' && far.type === 'jack') {
    if (near.isFurther && far.isFurther) return null;
    return { op: 'cable.add', cable: makeCable({ ...lead, id, origin: 'network', a: portEnd(near.at.deviceId, near.at.portId, near.at.side), b: portEnd(far.at.deviceId, far.at.portId, far.at.side) }) };
  }
  const [words, jack] = near.type === 'words' ? [near, far] : [far, near];
  if (words.type !== 'words' || jack.type !== 'jack') return null;
  // The words say something a port can't, such as which wall jack it is, so they are kept.
  const notes = [words.cable.notes, `Goes by way of: ${words.text}`].filter(Boolean).join('\n');
  return moveEnd(words.cable, words.end, portEnd(jack.at.deviceId, jack.at.portId, jack.at.side), notes.length <= LONGEST_NOTE ? { notes } : {});
}
