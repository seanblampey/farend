// What one end of a row in a cable sheet means: which jacks it could be, or a place in words.
import { portsOf, type PortInfo } from '../faceplate.ts';
import { endKey, isPanel, lookup, whereIs, type Side } from '../lookup.ts';
import type { CableEnd, Site } from '../schema.ts';
import { isPowerPort, takesPower } from '../words.ts';
import type { Row } from './cable-rows.ts';
import { portNamed, type Gear } from './gear.ts';
import { isMadeDate, isUnsure } from './marks.ts';
import { called, isData, takeSide } from './ports.ts';
import { key } from './rules.ts';
import { isAnySupply } from './supplies.ts';

/** Every jack it could mean, best first. There are several when the port, or the side of a panel, was left out. */
export type End = { jacks: CableEnd[]; gear: Gear | null; said: boolean };

/** Where the building's own network stops. An 'ISP router' is a router. */
const INTERNET = /^(?:the )?(?:(internet)|isp|(?:internet|isp|wan) (?:line|link|connection|service|feed|uplink))$/i;
const PLACE_WORDS = /\b(wall|floor|desk) ?(jack|plate|socket|outlet|point|box)\b|^(jack|socket|outlet)\b/i;

export const jackOf = (e: CableEnd): string => (e.type === 'port' ? endKey(e.deviceId, e.portId, e.side) : '');
export const sameEnd = (a: CableEnd, b: CableEnd): boolean => (a.type === 'port' || b.type === 'port' ? jackOf(a) === jackOf(b) : a.type === b.type && key(a.text) === key(b.text));
/** Written down as going somewhere, only nobody knows where. */
export const isLoose = (e: CableEnd): boolean => e.type === 'place' && isUnsure(e.text);

/** A sheet often gives only the room a cable goes to, which means whatever is on record in that room. */
export function isInRoom(site: Site, e: CableEnd, said: CableEnd): boolean {
  if (e.type !== 'port' || said.type !== 'place') return false;
  const l = lookup(site);
  const d = l.device.get(e.deviceId);
  if (!d) return false;
  const around = d.place.type === 'rack' ? l.room.get(l.rack.get(d.place.rackId)?.roomId ?? '')?.name ?? '' : '';
  const rooms = [whereIs(site, d).split(',')[0], around].map(key).filter(Boolean);
  return said.text.split(',').some((part) => rooms.includes(key(part)));
}
export const portAt = (x: End, e: CableEnd): PortInfo | undefined => (e.type === 'port' && x.gear ? portsOf(x.gear.t).get(e.portId) : undefined);
export function nameOf(x: End): string {
  const p = portAt(x, x.jacks[0]);
  return x.gear && p ? `${x.gear.device.name} port ${x.gear.device.ports[p.id]?.label || p.label}` : 'That';
}

/** One end of a row, or why it can't be used. */
export function readEnd(r: Row, end: 'from' | 'to', gearFor: (name: string, place: string) => Gear | string): End | string {
  const [name, port, place] = [r.cell(`${end}.device`), r.cell(`${end}.port`), r.cell(`${end}.place`)];
  const power = r.power === true;
  const words = (type: 'place' | 'internet', said: string): End => ({ jacks: [{ type, text: said.slice(0, 120).trim() }], gear: null, said: true });
  if (!name) return place ? words('place', place) : 'This row does not say which device it starts from.';
  const g = gearFor(name, place);
  const line = !port && (r.ours || (typeof g !== 'string' && g.fresh)) && INTERNET.exec(name);
  if (line) return words('internet', place || (line[1] ? 'Internet' : name));
  if (typeof g === 'string') return g;
  if (g.fresh && !port && PLACE_WORDS.test(name)) return words('place', name);
  const panel = isPanel(g.device);
  const { name: bare, side } = takeSide(port, g.fresh ? null : g);
  const all = [...portsOf(g.t).values()];
  // 'Power' is either of the two on a server.
  const supplies = isAnySupply(bare) && !called(g, bare) ? all.filter((p) => takesPower(p.kind)) : [];
  let ports: PortInfo[];
  if (supplies.length) ports = supplies; else if (bare) {
    if (isMadeDate(bare) && (g.fresh || !called(g, bare))) return `Excel has turned this port into a date, ${bare}. Type an apostrophe in front of it there, such as '1/2.`;
    if (g.several.has(key(bare))) return 'This row is about several ports. Give each cable its own row.';
    const found = portNamed(g, bare, power);
    if (!found) return `${g.device.name} does not have a port called ${bare}.`;
    ports = [found];
  } else {
    if (!power && (panel || (g.device.kind === 'switch' && all.filter(isData).length > 1))) return `Say which port on ${g.device.name} this plugs into.`;
    // Network ports first, then the internet side, then power in case the other end turns out to be an outlet.
    const rank = (p: PortInfo): number => (isPowerPort(p.kind) ? 2 : p.group.role === 'wan' ? 1 : 0);
    ports = all.filter((p) => isPowerPort(p.kind) || (!power && isData(p))).sort((a, b) => rank(a) - rank(b));
    if (!ports.length) return `${g.device.name} is drawn without anywhere to plug in ${power ? 'power' : 'a network cable'}.`;
  }
  // Farend only writes a side down when it is the back.
  const sides: Side[] = !panel || /front/i.test(side) || (r.ours && !side) ? ['front'] : side ? ['back'] : ['front', 'back'];
  return { jacks: ports.flatMap((p) => sides.map((x): CableEnd => ({ type: 'port', deviceId: g.device.id, portId: p.id, side: x }))), gear: g, said: !!bare && !supplies.length };
}
