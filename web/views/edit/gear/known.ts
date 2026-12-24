// What is in the record already, for somebody who is about to add it a second time or has picked the empty unit it belongs in.
import { once } from '../../../../shared/live/remember.ts';
import { lookup, templateOf } from '../../../../shared/lookup.ts';
import type { Device, Op, Place, Site } from '../../../../shared/schema.ts';
import { isRackBit, unfold } from '../../../../shared/words.ts';
import { goesIn, unracked } from '../../rack/fill.ts';
import { placeOps, startPlace, toPlace } from './place.ts';
import { fitsAround } from './spots.ts';

/** As many as there is room for above the equipment itself. */
export const MOST_KNOWN = 3;

/** 'Switch 02' and 'switch 2' are the same words. */
const wordsIn = (s: string): string[] => unfold(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w.replace(/^0+(?=\d)/, ''));
const wordsOf = once((d: Device) => wordsIn(d.name));

/** Devices called just that. `more` also takes the ones whose names have every one of these words in them, for when no equipment does. */
export function goingBy(site: Site, typed: string, more: boolean): Device[] {
  const asked = wordsIn(typed.slice(0, 200));
  if (!asked.length) return [];
  const [same, others]: [Device[], Device[]] = [[], []];
  for (const d of site.devices) {
    if (isRackBit(d.kind)) continue;
    const name = wordsOf(d);
    if (name.length === asked.length && name.every((w, i) => w === asked[i])) same.push(d);
    else if (more && others.length < MOST_KNOWN && asked.every((w) => name.some((x) => x.startsWith(w)))) others.push(d);
  }
  return [...same, ...others].slice(0, MOST_KNOWN);
}

/** Whether it can go straight in the empty unit that was picked. What is in a rack already is only ever moved on purpose. */
export const goesHere = (site: Site, d: Device, place?: Place): boolean => d.place.type === 'room' && place?.type === 'rack' && fitsAround(site, place, templateOf(site, d));

/** Gear that usually stands in a rack, isn't in one yet, and goes in the empty unit that was picked. */
export function waitingFor(site: Site, place?: Place): Device[] {
  const rack = place?.type === 'rack' && lookup(site).rack.get(place.rackId);
  if (!rack) return [];
  const known = new Map<string, boolean>();
  return goesIn(rack, unracked(site)).filter((d) => {
    if (!known.has(d.templateId)) known.set(d.templateId, goesHere(site, d, place));
    return known.get(d.templateId);
  });
}

/** Puts it there, with a shelf under it if it needs one. */
export function putHere(site: Site, d: Device, place: Place): Op[] {
  const t = templateOf(site, d);
  const choice = startPlace(site, t, { place, kind: d.kind });
  const spot = toPlace(choice);
  return spot ? [...placeOps(site, choice, t, d.id), { op: 'device.update', id: d.id, patch: { place: spot } }] : [];
}
