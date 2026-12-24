// Which ports can sensibly be joined, and the cable that usually does it.
import { describeEnd, endKey, isPanel, lookup, portInfo, type PortRef, type Side } from './lookup.ts';
import type { Cable, CableEnd, CableKind, PortKind, Site } from './schema.ts';
import { isPowerPort, takesPower } from './words.ts';

/** A type somebody could name. Every picture of a cable is one of these, whatever the record leaves open. */
export type KnownKind = Exclude<CableKind, 'unknown'>;

const optical = (k: PortKind): boolean => k === 'sfp' || k === 'qsfp' || k === 'fiber';

/** Why two ports can't be joined with one cable, or null when they can. */
export function whyNotJoin(a: PortKind, b: PortKind): string | null {
  if (isPowerPort(a) !== isPowerPort(b)) return 'One of those is for power and the other isn’t.';
  if (isPowerPort(a) && takesPower(a) === takesPower(b)) return a === 'outlet' ? 'Those are both power outlets. Pick the outlet and the thing it powers.' : 'Those are both power inlets. One end has to be an outlet.';
  if ((a === 'coax') !== (b === 'coax')) return 'A coax plug only fits another coax socket.';
  if ([a, b].includes('fiber') && [a, b].some((k) => k === 'rj45' || k === 'rj11' || k === 'console')) return 'A fibre plug won’t go in a network port. Something has to turn one into the other in between.';
  if ((a === 'usb') !== (b === 'usb') && a !== 'console' && b !== 'console') return 'A USB plug won’t fit the other port.';
  return null;
}

/** Says so when a port already has a cable in it. null when it is free. */
export function whyTaken(site: Site, { deviceId, portId, side = 'front' }: PortRef): string | null {
  return lookup(site).cableAt.has(endKey(deviceId, portId, side)) ? `${describeEnd(site, { type: 'port', deviceId, portId, side })} already has a cable in it.` : null;
}
/** Which side of a port the next cable goes into. A panel's jack takes one on each side, and the front comes first. */
export function sideToPlug(site: Site, { deviceId, portId }: Pick<PortRef, 'deviceId' | 'portId'>): Side {
  const l = lookup(site);
  const d = l.device.get(deviceId);
  return d && isPanel(d) && l.cableAt.has(endKey(deviceId, portId)) ? 'back' : 'front';
}
/** Why these two ports can't be connected as things stand, or null when they can. */
export function whyNotConnect(site: Site, a: PortRef, b: PortRef): string | null {
  const [ka, kb] = [a, b].map((e) => portInfo(site, e.deviceId, e.portId)?.kind);
  return whyTaken(site, a) ?? whyTaken(site, b) ?? (ka && kb ? whyNotJoin(ka, kb) : 'One of those ports is no longer in the record.');
}

/** The cable most people would reach for. Good advice, but not something to write down for them. */
export function usualCable(a: PortKind, b: PortKind): KnownKind {
  const either = (k: PortKind) => a === k || b === k;
  if (isPowerPort(a) || isPowerPort(b)) return 'power';
  if (either('coax')) return 'coax';
  if (either('console')) return 'console';
  if (a === 'rj11' && b === 'rj11') return 'phone';
  if (either('usb')) return 'other';
  if ((a === 'sfp' || a === 'qsfp') && (b === 'sfp' || b === 'qsfp')) return 'dac';
  if (optical(a) || optical(b)) return either('rj45') ? 'cat6a' : 'fiber-multi';
  return 'cat6';
}

const SURE: CableKind[] = ['power', 'coax', 'console', 'phone', 'other'];
/** What two sockets give away about the cable between them. 'unknown' when several sorts would fit, as they do in any network port. */
export function sureCable(a: PortKind, b: PortKind): CableKind {
  const usual = usualCable(a, b);
  return SURE.includes(usual) ? usual : 'unknown';
}

/** The sort of socket an end of a cable is in. undefined for a place, or a port that has gone. */
export const kindAt = (site: Site, e: CableEnd | null): PortKind | undefined => (e?.type === 'port' ? portInfo(site, e.deviceId, e.portId)?.kind : undefined);
/** The sockets at both ends, taking one that isn't in the record to be like the other. null when neither is. */
function sockets(site: Site, a: CableEnd | null, b: CableEnd | null): [PortKind, PortKind] | null {
  const [x, y] = [kindAt(site, a), kindAt(site, b)];
  const known = x ?? y;
  if (!known) return null;
  // An SFP slot with a wall or the street on the other end is taking fibre, not a short direct attach lead.
  const other = known === 'sfp' || known === 'qsfp' ? 'fiber' : known;
  return [x ?? other, y ?? other];
}
/** The cable most people would reach for between these two. */
export function usualBetween(site: Site, a: CableEnd | null, b: CableEnd | null): KnownKind {
  const both = sockets(site, a, b);
  return both ? usualCable(...both) : 'cat6';
}
/** What these two ends give away about the cable between them. */
export function sureBetween(site: Site, a: CableEnd | null, b: CableEnd | null): CableKind {
  const both = sockets(site, a, b);
  return both ? sureCable(...both) : 'unknown';
}
/** What to draw a cable as. A picture has to show some sort of plug, so one of no known type looks like the usual one for its sockets. */
export const drawnAs = (site: Site, c: Pick<Cable, 'kind'> & Record<'a' | 'b', CableEnd | null>): KnownKind => (c.kind === 'unknown' ? usualBetween(site, c.a, c.b) : c.kind);

/** The colour that kind of cable usually comes in, or null when it could be anything. */
export function usualColour(k: CableKind): string | null {
  if (k === 'fiber-multi') return '#2bb3b8';
  if (k === 'fiber-single') return '#f5b80c';
  if (k === 'dac' || k === 'power' || k === 'coax') return '#2b3032';
  return null;
}
/** What to write down about a lead somebody puts in by picking two ports. `picked` is the colour they chose for the leads they are putting in, or null when they left that open. */
export function handLead(a: PortKind, b: PortKind, picked: string | null): Pick<Cable, 'kind' | 'color'> {
  const kind = sureCable(a, b);
  return { kind, color: usualColour(kind) ?? picked };
}
