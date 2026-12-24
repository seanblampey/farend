// Telling what is only passing through from what belongs.
import type { Device, DeviceKind, Host } from '../schema.ts';
import { DEVICE_KINDS } from '../words.ts';

/** People carry these about, so where they are and whether they answer means nothing. */
export const CARRIED = new Set<DeviceKind>(['mobile', 'laptop']);

/**
 * It makes up its own hardware address and may change it at any time, as phones and laptops do for privacy.
 * Fixed gear that does the same stays put, and so do containers and virtual machines: nobody can tell what those are, but they have a page or a login to offer.
 */
export const isVisitor = (h: Pick<Host, 'privateMac' | 'kind' | 'services'>): boolean =>
  h.privateMac && !DEVICE_KINDS[h.kind].steady && !(h.kind === 'other' && h.services.length > 0);

/** The same for something in the record. What somebody wrote down counts for more than what a scan makes of it: plenty of tills look like tablets. */
export function comesAndGoes(d: Device, h: Host): boolean {
  const kind = d.kind === 'other' ? h.kind : d.kind;
  return CARRIED.has(kind) || isVisitor({ ...h, kind });
}
