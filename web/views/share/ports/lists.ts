// Every port on one piece of equipment, with room for what a rack sheet leaves out.
import { endKey, isPanel, lookup, portName } from '../../../../shared/lookup.ts';
import type { Cable, Device, Site } from '../../../../shared/schema.ts';
import { farEnd } from '../../../../shared/trace.ts';
import { CABLE_KINDS } from '../../../../shared/words.ts';
import { endWords, portIds, throughWords } from '../racks/gear.ts';

/** What is plugged into one side of a jack. */
export type Plug = { label: string; /** null when nobody has said. */ color: string | null; /** 'Cat 6, 2 m', or as much of that as anybody has written down. */ cable: string; far: string; through: string };
export type ListRow = { key: string; port: string; front: Plug | null; /** Only on patch panels: the cable in the wall. */ back: Plug | null; vlan: string; note: string; off: boolean };
export type PortList = { device: Device; panel: boolean; rows: ListRow[]; used: number; vlans: boolean };

const metres = (m: number | null): string => (m ? `${m} m` : '');

function plug(site: Site, d: Device, portId: string, side: 'front' | 'back', c: Cable | undefined): Plug | null {
  if (!c) return null;
  const end = farEnd(site, { deviceId: d.id, portId, side });
  const stops = end.run.end.type === 'open';
  return { label: c.label, color: c.color, cable: [c.kind !== 'unknown' && CABLE_KINDS[c.kind], metres(c.meters)].filter(Boolean).join(', '), far: endWords(site, end), through: stops ? 'Nothing recorded past there' : throughWords(site, end, d.id) };
}

export function portList(site: Site, d: Device): PortList {
  const l = lookup(site);
  const rows = portIds(site, d).map((id): ListRow => ({
    key: id, port: portName(site, d.id, id),
    front: plug(site, d, id, 'front', l.cableAt.get(endKey(d.id, id))), back: isPanel(d) ? plug(site, d, id, 'back', l.cableAt.get(endKey(d.id, id, 'back'))) : null,
    vlan: d.ports[id]?.vlan ?? '', note: d.ports[id]?.note ?? '', off: d.ports[id]?.off ?? false,
  }));
  return { device: d, panel: isPanel(d), rows, used: rows.filter((r) => r.front || r.back).length, vlans: rows.some((r) => r.vlan) };
}
