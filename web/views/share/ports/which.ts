// Which equipment gets a port list. The cards ask as well, so this file stays small.
import { isPanel, lookup, portsOf, templateOf } from '../../../../shared/lookup.ts';
import type { Device, Site } from '../../../../shared/schema.ts';
import { takesPower } from '../../../../shared/words.ts';

/** Nearly everything has somewhere for its power to come in, and that alone is not worth a page. */
const jacks = (site: Site, d: Device): number => [...portsOf(templateOf(site, d)).values()].filter((p) => !takesPower(p.kind)).length;
const isMain = (d: Device): boolean => d.kind === 'switch' || isPanel(d);

/** Whether something is worth a page of its own. */
export const hasPortList = (site: Site, d: Device): boolean => jacks(site, d) > (isMain(d) ? 0 : 2);

/** Everything that is, in the order it stands in the racks. Switches and panels first in the list, because that is what people ask for. */
export function withPorts(site: Site): { main: Device[]; other: Device[] } {
  const l = lookup(site);
  const all = [...[...site.racks].sort((a, b) => a.order - b.order).flatMap((r) => l.inRack.get(r.id) ?? []), ...l.loose].filter((d) => hasPortList(site, d));
  return { main: all.filter(isMain), other: all.filter((d) => !isMain(d)) };
}
