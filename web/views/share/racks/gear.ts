// What a sheet of paper says about the ports in a rack: one list for each thing that has any, with a line for every port in use.
import { endKey, isPanel, lookup, portName, portsOf, templateOf, unitAt, whichPort } from '../../../../shared/lookup.ts';
import type { Device, Site } from '../../../../shared/schema.ts';
import { farEnd, type FarEnd } from '../../../../shared/trace.ts';
import { capital, colourWord, isPowerPort, takesPower } from '../../../../shared/words.ts';
import { runsOf } from '../print/flow.ts';

export type PortRow = {
  key: string;
  port: string;
  /** The label on the cable in it, and the colour of its jacket. '' and null when nobody has said. */
  label: string;
  color: string | null;
  /** That colour in words, for a printer with no colours and for eyes that don't see them. '' when there is no word for it. */
  colour: string;
  /** Where it goes, in the plainest words there are. */
  far: string;
  /** What it passes through to get there, or what a panel's jack is joined to on its other side. The port it uses there is kept apart, so a narrow column never cuts it off. */
  via: string;
  viaPort: string;
};
export type GearList = {
  id: string; name: string; unit: number; /** 'Unit 5 at the back' */ where: string; ip: string; rows: PortRow[];
  /** Ports with nothing in them: '4, 7, 24 to 40'. */
  free: string;
  /** All of its outlets, when nobody has written down what a single one of them feeds: '1 to 8'. */
  unsaid: string;
};

/** 'Core switch' and '17', or 'Battery backup' and 'outlet 1'. No port for something with a single socket, such as a till. */
type Spot = { name: string; port: string };
/** 'Core switch 17', but 'Switch 2 port 17', because 'Switch 2 17' could be read as anything. */
const portAfter = ({ name, port }: Spot): string => (/\d$/.test(name) && /^\d/.test(port) ? `port ${port}` : port);
const words = (spot: Spot): string => [spot.name, portAfter(spot)].filter(Boolean).join(' ');

/** The cable goes into a panel and nobody has written down what is behind it. */
const stopsShort = (end: FarEnd): boolean => end.run.end.type === 'open' && end.run.cables.length > 0;

function endSpot(site: Site, end: FarEnd): Spot {
  if (!end.deviceId || !end.portId) return { name: end.title, port: '' };
  if (stopsShort(end)) return { name: lookup(site).device.get(end.deviceId)?.name ?? 'A panel', port: portName(site, end.deviceId, end.portId) };
  return { name: end.title, port: whichPort(site, end.deviceId, end.portId).replace(/^port /, '') };
}
/** 'Core switch 17', 'Switch 2 port 17', or 'Till 1' for something with a single socket. */
export const endWords = (site: Site, end: FarEnd): string => words(endSpot(site, end));

/** Every panel on the way, nearest first. */
function panelsPassed(site: Site, end: FarEnd, from: string): Spot[] {
  const l = lookup(site);
  const all = end.run.steps.flatMap((s) => (s.type === 'port' && s.deviceId !== from && isPanel(l.device.get(s.deviceId)) ? [{ name: l.device.get(s.deviceId)?.name ?? '', port: portName(site, s.deviceId, s.portId) }] : []));
  return all.filter((x, i) => all.findIndex((y) => words(y) === words(x)) === i);
}
/** 'Patch panel A 17, then Patch panel C 3' */
export const throughWords = (site: Site, end: FarEnd, from: string): string => panelsPassed(site, end, from).map(words).join(', then ');

/** One port on paper, or null when nothing is plugged in. */
export function portRow(site: Site, d: Device, portId: string): PortRow | null {
  const l = lookup(site);
  const front = l.cableAt.get(endKey(d.id, portId));
  const back = isPanel(d) ? l.cableAt.get(endKey(d.id, portId, 'back')) : undefined;
  const cable = front ?? back;
  if (!cable) return null;
  const base = { key: portId, port: portName(site, d.id, portId), label: cable.label, color: cable.color, colour: colourWord(cable.color) };
  const near = farEnd(site, { deviceId: d.id, portId });
  if (!isPanel(d)) {
    if (stopsShort(near)) return { ...base, far: endWords(site, near), via: 'and no further', viaPort: '' };
    const passed = panelsPassed(site, near, d.id);
    const last = passed.pop();
    return { ...base, far: endWords(site, near), via: last ? `via ${[...passed.map(words), last.name].join(', then ')}` : '', viaPort: last ? portAfter(last) : '' };
  }
  // A panel's jack has two sides: the lead in the front, and the cable in the wall behind it.
  if (!back) return { ...base, far: endWords(site, near), via: 'nothing behind it', viaPort: '' };
  const lead = endSpot(site, near);
  return { ...base, far: endWords(site, farEnd(site, { deviceId: d.id, portId, side: 'back' })), via: front ? `from ${lead.name}` : 'nothing in the front', viaPort: front ? portAfter(lead) : '' };
}

/** Data ports first, then power, each in the order they are printed on the equipment. */
export function portIds(site: Site, d: Device): string[] {
  const ports = [...portsOf(templateOf(site, d)).values()];
  return [...ports.filter((p) => !isPowerPort(p.kind)), ...ports.filter((p) => isPowerPort(p.kind))].map((p) => p.id);
}

export function gearLists(site: Site, rackId: string): GearList[] {
  return (lookup(site).inRack.get(rackId) ?? []).flatMap((d) => {
    const ids = portIds(site, d);
    const rows = ids.map((id) => portRow(site, d, id));
    const kinds = portsOf(templateOf(site, d));
    // Everything here is running, so its power comes from somewhere. A socket for that is never free, and nor are the outlets of a strip when not one of them is in the record.
    const empty = ids.filter((id, i) => !rows[i] && !takesPower(kinds.get(id)?.kind));
    const outlets = ids.filter((id) => kinds.get(id)?.kind === 'outlet');
    const unsaid = outlets.every((id) => empty.includes(id)) ? outlets : [];
    if (!empty.length && !rows.some(Boolean)) return [];
    const runs = (of: string[]): string => runsOf(of.map((id) => portName(site, d.id, id)));
    return [{ id: d.id, name: d.name, unit: d.place.type === 'rack' ? d.place.u : 0, where: capital(unitAt(site, d)), ip: d.ip, rows: rows.filter((r) => r !== null), free: runs(empty.filter((id) => !unsaid.includes(id))), unsaid: runs(unsaid) }];
  });
}

/** A copy of the record with no addresses in it, for paper that anybody can walk past. */
export const withoutAddresses = (site: Site): Site => ({ ...site, devices: site.devices.map((d) => ({ ...d, ip: '', mac: '', hostname: '' })) });
