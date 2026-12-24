// Which device and which port a spreadsheet means, and new devices for the names nobody has used yet.
import type { PortInfo } from '../faceplate.ts';
import { templateOf, whereIs } from '../lookup.ts';
import { makeDevice } from '../make.ts';
import type { Device, Place, Site } from '../schema.ts';
import type { Row } from './cable-rows.ts';
import { guessKind } from './kinds.ts';
import { isMadeDate } from './marks.ts';
import { layOut, sizeUp } from './new-gear.ts';
import { called, countsSlots, isSeveral, matchPorts, takeApart, takeSide, type Drawn } from './ports.ts';
import { key } from './rules.ts';

export type Gear = Drawn & {
  fresh: boolean;
  /** By key(): the port each name in the sheet stands for. Undefined for one it doesn't have. */
  ports: Map<string, PortInfo | undefined>;
  /** By key(): names that are about several ports at once, such as '1-4'. */
  several: Set<string>;
};
const highest = (names: string[]): number => Math.max(0, ...names.flatMap((n) => (n.match(/\d+/g) ?? []).map(Number)));

/** Every device the sheet can mean: the ones on record, and new ones for names nobody has used yet. */
export function gather(site: Site, rows: Row[]): (name: string, place: string) => Gear | string {
  /** New ones have no gear until everything the sheet says about them has been read, so they get all the ports they need. */
  type Known = { name: string; place: string; device: Device | null; gear: Gear | null; /** What the sheet calls its ports. */ names: Set<string>; /** What the heading says it is. */ hint: 'switch' | 'patch-panel' | 'other'; /** Some of its ports have a back, and only a patch panel's do. */ hasBack: boolean };
  const known = new Map<string, Known[]>();
  const add = (k: Known): Known => { known.set(key(k.name), [...(known.get(key(k.name)) ?? []), k]); return k; };
  for (const d of site.devices) add({ name: d.name, place: whereIs(site, d), device: d, gear: null, names: new Set(), hint: 'other', hasBack: false });
  const find = (name: string, place: string): Known[] => {
    const all = known.get(key(name)) ?? [];
    const here = all.filter((k) => !place || !k.place || k.hint !== 'other' || key(k.place) === key(place));
    // A name on record is that device wherever the sheet says it is. Two new ones in different places are two devices, but never two switches or panels.
    const hits = here.length || !all[0]?.device ? here : all;
    const exact = hits.filter((k) => k.name === name);
    return exact.length ? exact : hits;
  };
  for (const r of rows) for (const end of ['from', 'to'] as const) {
    const [name, place, port] = [r.cell(`${end}.device`), r.cell(`${end}.place`).replace(/^not placed yet$/i, ''), r.cell(`${end}.port`)];
    if (!name) continue;
    const heading = r.heading(`${end}.device`);
    const k = find(name, place)[0] ?? add({ name, place, device: null, gear: null, names: new Set(), hint: /switch/i.test(heading) ? 'switch' : /panel/i.test(heading) ? 'patch-panel' : 'other', hasBack: false });
    if (!k.device) k.place ||= place;
    const { name: bare, side } = takeSide(port, k.device && { device: k.device, t: templateOf(site, k.device) });
    k.hasBack ||= /back|rear/i.test(side);
    if (port && !isMadeDate(port)) k.names.add(bare);
  }
  // One panel numbered by slot and port shows how the rest of the sheet does it.
  const slots = [...known.values()].flat().some((k) => countsSlots(k.names));

  const build = (k: Known): Gear => {
    const old = k.device && { device: k.device, t: templateOf(site, k.device) };
    const several = [...k.names].filter((n) => isSeveral(n, slots) && !(old && called(old, n)));
    const names = [...k.names].filter((n) => !several.includes(n));
    const more = { several: new Set(several.map(key)) };
    if (old) return { ...old, ...more, fresh: false, ports: matchPorts(names, old) };
    const size = sizeUp(takeApart(names), highest(several));
    const guess = guessKind(k.name);
    // Whatever it is called, something under 'Patch panel' is a patch panel.
    const kind = k.hint === 'patch-panel' || guess === 'other' ? (k.hint !== 'other' ? k.hint : k.hasBack ? 'patch-panel' : size.ports > 2 ? 'switch' : 'other') : guess;
    const room = site.rooms.find((r) => key(k.place) === key(r.name) || k.place.toLowerCase().startsWith(`${r.name.toLowerCase()},`));
    const place: Place = { type: 'room', roomId: room?.id ?? null, spot: (room ? k.place.slice(room.name.length).replace(/^,\s*/, '') : k.place).slice(0, 160).trim() };
    return { ...layOut(names, size, makeDevice({ name: k.name, kind, templateId: '', place }), site.templates), ...more, fresh: true };
  };
  return (name, place) => {
    const hits = find(name, place);
    if (hits.length > 1 && hits[0].device) return `There are ${hits.length} devices called ${name}, so there is no telling which one this means. Give each its own name first.`;
    return hits[0].gear ??= build(hits[0]);
  };
}
