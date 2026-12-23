// The facts behind the window for one port: what changed, which VLANs to offer, and which part of the face to show.
import type { PortBox } from '../../../../shared/faceplate.ts';
import { EMPTY_NOTE } from '../../../../shared/make.ts';
import type { PortNote, Site, SiteLive } from '../../../../shared/schema.ts';

/** Only what is different. Writing the number that is printed there anyway is the same as writing nothing. */
export function noteChanges(before: PortNote | undefined, after: PortNote, printed: string): Partial<PortNote> {
  const was = before ?? EMPTY_NOTE;
  const label = after.label.trim();
  const now: PortNote = { ...after, label: label === printed ? '' : label, vlan: after.vlan.trim(), note: after.note.trim() ? after.note : '' };
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== was[k as keyof PortNote]));
}

/** Every VLAN already named on this site, in the record or by a switch. */
export function vlansOn(site: Site, live: SiteLive): string[] {
  const all = [...site.devices.flatMap((d) => Object.values(d.ports).map((p) => p.vlan)), ...live.switches.flatMap((s) => s.ports.map((p) => p.vlan))];
  return [...new Set(all.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en-AU', { numeric: true }));
}

/** Millimetres of the face to show, enough to see which jack it is by its neighbours. */
export const VIEW = { w: 152, h: 46 };
export type Crop = { x: number; y: number; w: number; h: number };

/** The part of a face around one jack. It stops at the edges, and shows small gear whole in the middle. */
export function cropAround(b: Pick<PortBox, 'x' | 'y' | 'w' | 'h'>, face: { width: number; height: number }): Crop {
  const along = (at: number, size: number, room: number): number => (size <= room ? (size - room) / 2 : Math.min(Math.max(at - room / 2, -1), size + 1 - room));
  const h = Math.min(VIEW.h, face.height + 2);
  return { x: along(b.x + b.w / 2, face.width, VIEW.w), y: along(b.y + b.h / 2, face.height, h), w: VIEW.w, h };
}
