// Which device and which port a spreadsheet means, and new devices for the names nobody has used yet.
import { portsOf, type PortInfo } from '../faceplate.ts';
import { GENERIC } from '../library/generic.ts';
import { standIn } from '../library/index.ts';
import { templateOf, whereIs } from '../lookup.ts';
import { makeDevice } from '../make.ts';
import type { Device, Place, Site, Template } from '../schema.ts';
import { isPowerPort } from '../words.ts';
import { guessKind } from './cells.ts';
import { PANEL_SIDE, type Sheet } from './sheet.ts';
import { key } from './write.ts';

export type Gear = { device: Device; t: Template; fresh: boolean };
export const isData = (p: PortInfo): boolean => !isPowerPort(p.kind) && p.kind !== 'usb' && p.kind !== 'console';
const lastNumber = (s: string): number => Number(/(\d+)\D*$/.exec(s)?.[1] ?? NaN);

/** The port someone means by '17', 'Port 17', 'Gi1/0/17', 'sfp1' or their own label for it. */
export function findPort(g: Pick<Gear, 'device' | 't'>, text: string): PortInfo | undefined {
  const all = [...portsOf(g.t).values()];
  const exact = portsOf(g.t).get(text.toLowerCase()) ?? all.find((p) => key(p.label) === key(text)) ?? all.find((p) => key(g.device.ports[p.id]?.label ?? '') === key(text));
  if (exact) return exact;
  const word = text.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  const n = lastNumber(text);
  const fast = /^(q?sfp|te|ten|xe|twe|hu|fo)/.test(word);
  const usual = /^(port|no|number|eth|ethernet|int|interface|lan|jack|socket|ge|gi|gigabitethernet|fa|fe|fastethernet|[a-z])?$/.test(word);
  const power = /^(outlet|plug|power|psu)$/.test(word) || (usual && !all.some(isData));
  const fits = (p: PortInfo): boolean => (isPowerPort(p.kind) ? power : /sfp/.test(p.kind) ? fast : usual && p.group.role !== 'wan');
  const [best] = all.filter((p) => lastNumber(p.label) === n && fits(p)).sort((a, b) => b.group.count - a.group.count);
  if (best) return best;
  // Makers carry on counting into the fibre slots, so port 25 of a 24-port switch is the first of those.
  const [copper, slots] = [all.filter((p) => p.kind === 'rj45' && p.group.role === 'lan'), all.filter((p) => /sfp/.test(p.kind))];
  if (usual && g.device.kind === 'switch' && n > copper.length) return slots[n - copper.length - 1];
  const only = all.filter(isData);
  return only.length === 1 ? only[0] : undefined;
}

/** A stand-in may call its ports something else, so the ports it doesn't have take the names the sheet uses. */
function ownNames(names: string[], g: Pick<Gear, 'device' | 't'>, nought: 0 | 1): Device['ports'] {
  const all = [...portsOf(g.t).values()];
  const found = new Map(names.map((name) => [name, nought ? all.find((p) => key(p.label) === key(name)) : findPort(g, name)]));
  const spare = all.filter((p) => isData(p) && ![...found.values()].includes(p));
  const ports: Device['ports'] = {};
  for (const [name, port] of found) {
    if (port) continue;
    const alike = spare.findIndex((p) => lastNumber(p.label) === lastNumber(name) + nought);
    const [p] = spare.splice(Math.max(0, alike), 1);
    if (p) ports[p.id] = { label: name, vlan: '', note: '', off: false };
  }
  return ports;
}

/** Every device the sheet can mean: the ones on record, and new ones for names nobody has used yet. */
export function gather(site: Site, sheet: Sheet): (name: string, place: string) => Gear | string {
  /** New ones have no gear until everything the sheet says about them has been read, so they get all the ports they need. */
  type Known = { name: string; place: string; gear: Gear | null; ports: Set<string>; /** What the heading says it is. */ hint: 'switch' | 'patch-panel' | 'other' };
  const known = new Map<string, Known[]>();
  const add = (k: Known): Known => { known.set(key(k.name), [...(known.get(key(k.name)) ?? []), k]); return k; };
  for (const d of site.devices) add({ name: d.name, place: whereIs(site, d), gear: { device: d, t: templateOf(site, d), fresh: false }, ports: new Set(), hint: 'other' });
  const find = (name: string, place: string): Known[] => {
    const all = known.get(key(name)) ?? [];
    const here = all.filter((k) => !place || !k.place || k.hint !== 'other' || key(k.place) === key(place));
    // A name on record is that device wherever the sheet says it is. Two new ones in different places are two devices, but never two switches or panels.
    const hits = here.length || !all[0]?.gear ? here : all;
    const exact = hits.filter((k) => k.name === name);
    return exact.length ? exact : hits;
  };
  for (const r of sheet.rows) for (const end of ['from', 'to'] as const) {
    const [name, place, port] = [r.cell(`${end}.device`), r.cell(`${end}.place`), r.cell(`${end}.port`)];
    const hit = name ? find(name, place)[0] : undefined;
    if (!name || hit?.gear) continue;
    const heading = r.heading(`${end}.device`);
    const k = hit ?? add({ name, place, gear: null, ports: new Set(), hint: /switch/i.test(heading) ? 'switch' : /panel/i.test(heading) ? 'patch-panel' : 'other' });
    k.place ||= place;
    if (port) k.ports.add(port.replace(PANEL_SIDE, '$1'));
  }
  const build = (k: Known): Gear => {
    const names = [...k.ports];
    const nought = names.some((p) => lastNumber(p) === 0) ? 1 : 0; // some makers count from nought, so 'eth0' is the first port
    const highest = Math.max(0, ...names.filter((p) => !/sfp|wan/i.test(p)).map((p) => (lastNumber(p) || 0) + nought));
    const guess = guessKind(k.name);
    // Whatever it is called, something under 'Patch panel' is a patch panel.
    const kind = k.hint === 'patch-panel' || guess === 'other' ? (k.hint !== 'other' ? k.hint : highest > 2 ? 'switch' : 'other') : guess;
    const room = site.rooms.find((r) => key(k.place) === key(r.name) || k.place.toLowerCase().startsWith(`${r.name.toLowerCase()},`));
    const place: Place = { type: 'room', roomId: room?.id ?? null, spot: (room ? k.place.slice(room.name.length).replace(/^,\s*/, '') : k.place).slice(0, 160).trim() };
    const device = makeDevice({ name: k.name, kind, templateId: '', place });
    // The usual stand-in, unless another of the same kind has more of the ports this sheet names.
    const has = (t: Template): number => names.filter((p) => findPort({ device, t }, p)).length;
    const [t] = [standIn(kind, highest), ...GENERIC.filter((x) => x.kind === kind)].map((x) => site.templates[x.id] ?? x).sort((a, b) => has(b) - has(a));
    return { device: { ...device, templateId: t.id, ports: ownNames(names, { device, t }, nought) }, t, fresh: true };
  };
  return (name, place) => {
    const hits = find(name, place);
    if (hits.length > 1 && !hits[0].gear?.fresh && hits[0].gear) return `There are ${hits.length} devices called ${name}, so there is no telling which one this means. Give each its own name first.`;
    return hits[0].gear ??= build(hits[0]);
  };
}
