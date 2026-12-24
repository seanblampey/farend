// Which ports can sensibly be joined, and the cable that usually does it.
import { describeEnd, endKey, isPanel, lookup, portInfo, type PortRef, type Side } from './lookup.ts';
import type { CableKind, PortKind, Site } from './schema.ts';
import { isPowerPort, takesPower } from './words.ts';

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

/** The cable most people would reach for. */
export function usualCable(a: PortKind, b: PortKind): CableKind {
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

/** The colour that kind of cable usually comes in, or null when it could be anything. */
export function usualColour(k: CableKind): string | null {
  if (k === 'fiber-multi') return '#2bb3b8';
  if (k === 'fiber-single') return '#f5b80c';
  if (k === 'dac' || k === 'power' || k === 'coax') return '#2b3032';
  return null;
}
