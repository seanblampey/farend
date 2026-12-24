// What is on each side of a piece of equipment when it is drawn flat, and which side to draw when there is only room for one.
import { faceplate, type PortBox } from '../../shared/faceplate.ts';
import type { Device, PortGroup, PortKind, Template } from '../../shared/schema.ts';
import { isPowerPort } from '../../shared/words.ts';
import { layFace, wide, type Face } from './faces.ts';
import { NAME_REACH, measure } from './print.ts';

export type Side = PortGroup['face'];

/** The ports on one side. A patch panel seen from behind shows the same jacks the other way round. */
export function boxesOf(t: Template, side: Side): PortBox[] {
  const f = faceplate(t);
  if (side === 'front') return f.front;
  return t.kind === 'patch-panel' && !f.rear.length ? f.front.map((b) => ({ ...b, x: t.width - b.x - b.w })) : f.rear;
}

/** Cable tidies, shelves and the back of a patch panel are only metal and sockets. */
const isBare = (t: Template, side: Side): boolean => t.kind === 'cable-manager' || t.kind === 'shelf' || (t.kind === 'patch-panel' && side === 'rear');

const unnamed = new WeakMap<Template, Partial<Record<Side, Face | null>>>();
/** Where everything but the sockets goes on one side: its name, the maker's name, drives, a screen and vents. null when it has none of them. */
export function layFlat(t: Template, side: Side, { name, kind }: Pick<Device, 'name' | 'kind'> = { name: '', kind: t.kind }): Face | null {
  const lay = (): Face | null => (isBare(t, side) ? null : layFace({ name, kind }, t, faceplate(t), side, measure, NAME_REACH));
  if (name || kind !== t.kind) return lay();
  const known = unnamed.get(t) ?? {};
  if (known[side] === undefined) unnamed.set(t, { ...known, [side]: lay() });
  return unnamed.get(t)![side]!;
}

export type Span = { x: number; w: number };
/** What there is from left to right, for a drawing that has to be cut in pieces. */
export type Across = {
  ports: PortBox[];
  /** The maker's name and the model, with a little room on either side. */
  words: Span[];
  /** Drives and a screen. */
  parts: Span[];
};
export function across(t: Template, side: Side): Across {
  const laid = layFlat(t, side);
  const middle = t.width / 2;
  return {
    ports: boxesOf(t, side),
    words: laid?.words.map(({ text, style, size, x }) => ({ x: x + middle - 2, w: measure(text, style) * size + 4 })) ?? [],
    // A hair narrower than they are, so the thin line between two drives is a place to cut.
    parts: [...(laid?.bays ?? []), ...(laid?.screen ? [laid.screen] : [])].map((r) => ({ x: r.x0 + middle + 0.3, w: wide(r) - 0.6 })),
  };
}

const MINOR = new Set<PortKind>(['usb', 'console']);
/** What people look for first, then what they settle for. */
const LOOKED_FOR: ((g: PortGroup) => boolean)[] = [
  (g) => !MINOR.has(g.kind) && !isPowerPort(g.kind) && g.role !== 'management',
  (g) => !MINOR.has(g.kind) && !isPowerPort(g.kind),
  (g) => g.kind === 'outlet',
  () => true,
];
/** Where its sockets are: the side the network plugs into, or failing that the power. Plenty of gear keeps all of it on the back. */
export function socketSide(t: Template): Side {
  const main = LOOKED_FOR.map((wanted) => t.groups.filter(wanted)).find((groups) => groups.length > 0) ?? [];
  return main.length > 0 && main.every((g) => g.face === 'rear') ? 'rear' : 'front';
}
/** The side to know it by: the drives of a server or a storage box, and the sockets of everything else. */
export const sideToShow = (t: Template): Side => (layFlat(t, 'front')?.bays.length ? 'front' : socketSide(t));
