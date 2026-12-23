// What has to be in the record before a device can go somewhere: its equipment type, and a shelf for small gear to stand on.
import { GENERIC } from '../../../../shared/library/generic.ts';
import { lookup } from '../../../../shared/lookup.ts';
import { RACK_WIDTH, makeDevice } from '../../../../shared/make.ts';
import type { Op, Place, Site, Template } from '../../../../shared/schema.ts';

const SHELF = GENERIC.find((t) => t.kind === 'shelf') as Template;
const NARROW: Template = { ...SHELF, id: 'shelf-1u-10-inch', model: 'Shelf, 10-inch', width: RACK_WIDTH[10], depth: 200 };

/** A site keeps its own copy of each type, so a copy that is already there is left as it is. */
export const templateOps = (site: Site, t: Template): Op[] => (site.templates[t.id] ? [] : [{ op: 'template.put', template: t }]);

/** A shelf at the same height, front or back, as the place given. */
export function shelfOps(site: Site, place: Place): Op[] {
  if (place.type !== 'rack') return [];
  const t = lookup(site).rack.get(place.rackId)?.inches === 10 ? NARROW : SHELF;
  return [...templateOps(site, t), { op: 'device.add', device: makeDevice({ name: 'Shelf', kind: 'shelf', templateId: t.id, place: { ...place, offset: 0 }, status: 'confirmed' }) }];
}
