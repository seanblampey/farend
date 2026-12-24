// Reads what people type into the edit windows: tidies it, says what is wrong in plain words, and works out what changed.
import { plainIp } from '../../../../shared/live.ts';
import { lookup } from '../../../../shared/lookup.ts';
import { tidyMac } from '../../../../shared/make.ts';
import { OpError, applyOps } from '../../../../shared/ops.ts';
import { DevicePatch, Ip, type Device, type Op, type Room, type Site } from '../../../../shared/schema.ts';

export type Read = { value: string; error: string | null };
const fine = (value: string): Read => ({ value, error: null });

export function readIp(text: string): Read {
  // People paste addresses with a mask or a web prefix around them.
  const value = text.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').replace(/^(\d+(?:\.\d+){3}):\d+$/, '$1');
  const ip = Ip.safeParse(value);
  if (ip.success) return fine(ip.data);
  return { value: text.trim(), error: /^[\d.]+$/.test(value) ? 'An address has four numbers from 0 to 255, like 10.20.0.15.' : 'That isn’t an address. It should look like 10.20.0.15.' };
}

export function readMac(text: string): Read {
  if (!text.trim()) return fine('');
  const value = tidyMac(text);
  return value ? fine(value) : { value: text.trim(), error: 'A MAC has twelve letters and numbers from 0 to 9 and A to F, like 00:00:5e:00:53:1f.' };
}

export function readLink(text: string): Read {
  const typed = text.trim();
  if (!typed) return fine('');
  const value = /^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`;
  if (!/\s/.test(typed) && DevicePatch.shape.link.safeParse(value).success) return fine(value);
  return { value: typed, error: 'That isn’t a web address. It should look like https://10.20.0.2.' };
}

export const readName = (text: string, what = 'it'): Read => {
  const value = text.trim();
  if (!value) return { value, error: `Give ${what} a name.` };
  return value.length > 120 ? { value, error: 'That is too long. Keep it under 120 letters.' } : fine(value);
};

/** Another device that is already down as having this address. Worth mentioning, but not a reason to stop: backups share addresses on purpose. */
export const alsoHas = (site: Site, field: 'ip' | 'mac', value: string, self = ''): Device | null =>
  (value && site.devices.find((d) => d.id !== self && (field === 'ip' ? plainIp(d.ip) === plainIp(value) : d.mac === value))) || null;

/** Only the fields that are different, so two people editing one device don't undo each other. */
export function changes<T extends object>(before: T, after: T): Partial<T> {
  const same = (a: unknown, b: unknown): boolean => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));
  return Object.fromEntries(Object.entries(after).filter(([k, v]) => !same(before[k as keyof T], v))) as Partial<T>;
}

/** Tries a change without making it, to show the reason beside the right field before anyone presses the button. */
export function tryOut(site: Site, ops: Op[]): OpError | null {
  try { applyOps(site, ops); return null; } catch (e) { if (e instanceof OpError) return e; throw e; }
}

/** 'Office' and ' office ' are the same room. */
export const roomNamed = (site: Site, name: string, self = '') => site.rooms.find((r) => r.id !== self && r.name.trim().toLowerCase() === name.trim().toLowerCase()) ?? null;

/** The room somebody means while they type its name: one that is there already, otherwise the new one. With nothing typed yet, still the one from before. */
export function roomFor(site: Site, text: string, { fresh, before }: { fresh: Room; before: Room | null }): Room | null {
  const name = text.trim();
  return name ? roomNamed(site, name) ?? { ...fresh, name } : before;
}

/** How many racks and devices are in a room. Gear in a rack counts with its rack. */
export function inRoom(site: Site, roomId: string): { racks: number; devices: number } {
  const l = lookup(site);
  return {
    racks: site.racks.filter((r) => r.roomId === roomId).length,
    devices: l.loose.filter((d) => d.place.type === 'room' && d.place.roomId === roomId).length,
  };
}
