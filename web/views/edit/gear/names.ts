// Suggests what to call a new device, in the style of the names a site already has: after Till 3 comes Till 4.
import { lookup } from '../../../../shared/lookup.ts';
import type { DeviceKind, Place, Site, Template } from '../../../../shared/schema.ts';
import { DEVICE_KINDS } from '../../../../shared/words.ts';

/** Kinds whose everyday word is too long to sit inside a name. */
const SHORT: Partial<Record<DeviceKind, string>> = { 'access-point': 'access point', tv: 'screen', mobile: 'phone', phone: 'phone', door: 'door reader', recorder: 'recorder', other: 'device' };
/** Things that hold or tidy other things. Nobody gives these names of their own. */
const PLAIN = new Set<DeviceKind>(['cable-manager', 'shelf', 'blank']);

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

type Numbered = { base: string; n: number; letter: boolean };
function readNumber(name: string): Numbered | null {
  const m = /^(.*\S)\s+(\d{1,4}|[A-Z])$/.exec(name.trim());
  return m && { base: m[1], n: /\d/.test(m[2]) ? Number(m[2]) : m[2].charCodeAt(0) - 64, letter: !/\d/.test(m[2]) };
}
const write = (x: Numbered): string => `${x.base} ${x.letter ? String.fromCharCode(64 + x.n) : x.n}`;

/** The same name with the next number that nobody has used: 'Office switch' becomes 'Office switch 2'. */
export function nextName(name: string, taken: string[]): string {
  let at = readNumber(name) ?? { base: name.trim(), n: 1, letter: false };
  do at = at.letter && at.n >= 26 ? { base: at.base, n: 27, letter: false } : { ...at, n: at.n + 1 }; while (taken.some((x) => same(x, write(at))));
  return write(at);
}

/** Words in the name of a rack or a room that say nothing about where it is. */
const IDLE = /\b(main|rack|racks|cabinet|cupboard|comms?|network|data|server|wall|floor|frame|room|shelf|shelves|no\.?|the|\d+|[a-z])\b/gi;
const placeWord = (text: string): string => text.replace(IDLE, ' ').replace(/[^\p{L}\p{N}’' ]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** `kind` is for gear that is only drawn as something similar: a visitor’s phone may look like any small box. */
export function suggestName(site: Site, t: Template, place: Place, kind: DeviceKind = t.kind): string {
  const l = lookup(site);
  const taken = site.devices.map((d) => d.name);
  const free = (name: string): string => (taken.some((x) => same(x, name)) ? nextName(name, taken) : name);
  if (PLAIN.has(kind)) return DEVICE_KINDS[kind].one;

  // A row of things already counted off, such as Till 1 to Till 3 or Patch panel A to C.
  const alike = site.devices.filter((d) => d.kind === kind);
  const runs = new Map<string, { last: Numbered; size: number }>();
  for (const d of alike) {
    const x = readNumber(d.name);
    if (!x) continue;
    const key = `${x.base.toLowerCase()}/${x.letter}`;
    const run = runs.get(key);
    runs.set(key, { size: (run?.size ?? 0) + 1, last: run && run.last.n >= x.n ? run.last : x });
  }
  const run = [...runs.values()].sort((a, b) => b.size - a.size)[0];
  if (run && run.size >= 2 && run.size * 2 >= alike.length) return nextName(write(run.last), taken);

  // Next to something just like it: Office switch, then Office switch 2.
  const near = place.type === 'rack' ? (l.inRack.get(place.rackId) ?? []) : l.loose.filter((d) => d.place.type === 'room' && d.place.roomId !== null && d.place.roomId === place.roomId);
  const twins = near.filter((d) => d.templateId === t.id && d.kind === kind);
  const twin = twins.find((d) => !readNumber(d.name)) ?? twins[0];
  if (twin) return nextName(twin.name, taken);

  const word = kind === 'modem' && !t.maker && !t.custom ? t.model : DEVICE_KINDS[kind].one;
  const noun = SHORT[kind] ?? word.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
  const where = place.type === 'rack' ? placeWord(l.rack.get(place.rackId)?.name ?? '') : l.room.get(place.roomId ?? '')?.name ?? '';
  return free(upper(where ? `${where} ${noun}` : noun));
}
