// What it takes to go back on a change later on, when the page it was made on is long gone.
import { z } from 'zod';
import { Op, Site, type CableEnd } from './schema.ts';

export const PastChange = z.object({
  /** What takes the change back. */
  undo: z.array(Op),
  /** How it left the things that touches, and what they are called. Whatever has changed since then is somebody else's. */
  left: Site,
  /** How many photos can't come back with it, because their pictures have been cleared away by now. */
  lost: z.int(),
});
export type PastChange = z.infer<typeof PastChange>;

/** What to keep about a change that has just been made. */
export const pastOf = (undo: Op[], after: Site): PastChange => ({ undo, left: partAbout(undo, after), lost: 0 });

/** The part of a record that `undo` is about. The rest of the site could be a thousand times as big, and nobody asks about it. */
export function partAbout(undo: Op[], site: Site): Site {
  const ids = new Set<string>();
  const types = new Set<string>();
  for (const op of undo) {
    if (op.op === 'template.put') types.add(op.template.id);
    else if (op.op === 'port.update') ids.add(op.deviceId);
    else if ('id' in op) ids.add(op.id); // what is about to be put back isn't there yet
  }
  const mine = <T extends { id: string }>(list: T[]): T[] => list.filter((x) => ids.has(x.id));
  const cables = mine(site.cables);
  const at = (e: CableEnd): void => { if (e.type === 'port') ids.add(e.deviceId); }; // a cable goes by what it is plugged into
  for (const c of cables) { at(c.a); at(c.b); }
  const devices = mine(site.devices);
  for (const d of devices) types.add(d.templateId);
  return {
    ...site, rooms: mine(site.rooms), racks: mine(site.racks), devices, cables, photos: mine(site.photos),
    templates: Object.fromEntries(Object.entries(site.templates).filter(([id]) => types.has(id))),
  };
}
