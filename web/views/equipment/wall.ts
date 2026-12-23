// How the wall is laid out: which kinds come first, who goes beside whom, and what is too big to hang whole.
import type { DeviceKind, Template } from '../../../shared/schema.ts';
import { DEVICE_KINDS } from '../../../shared/words.ts';
import { RACK_WIDTH } from '../../../shared/make.ts';

/** Kinds in the order people look for them, in families that belong together. */
export const FAMILIES: { name: string; kinds: DeviceKind[] }[] = [
  { name: 'On the network', kinds: ['switch', 'patch-panel', 'firewall', 'router', 'modem', 'access-point'] },
  { name: 'Servers and power', kinds: ['server', 'storage', 'recorder', 'ups', 'pdu'] },
  { name: 'Rack bits', kinds: ['cable-manager', 'shelf', 'blank'] },
  { name: 'Out in the building', kinds: ['camera', 'phone', 'printer', 'computer', 'laptop', 'mobile', 'tv', 'speaker', 'till', 'controller', 'sensor', 'door', 'iot', 'other'] },
];
const ORDER = FAMILIES.flatMap((f) => f.kinds);
const place = new Map(ORDER.map((k, i) => [k, i]));
const byKind = (a: DeviceKind, b: DeviceKind): number => (place.get(a) ?? 99) - (place.get(b) ?? 99);

/** Makers as they are filtered by: 'mine' for equipment made here, 'any' for everyday gear without a brand, or the maker's name. */
export const makerKey = (t: Template): string => (t.custom ? 'mine' : t.maker || 'any');
export const makerName = (key: string): string => (key === 'mine' ? 'Made here' : key === 'any' ? 'Everyday equipment' : key);
const rankOf = (key: string): number => (key === 'mine' ? 0 : key === 'any' ? 1 : 2);
const byMaker = (a: string, b: string): number => rankOf(a) - rankOf(b) || a.localeCompare(b, 'en-AU');

export type Tally = { key: string; n: number };
const tally = (keys: string[]): Map<string, number> => { const m = new Map<string, number>(); for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1); return m; };
export const kindsIn = (types: Template[]): { kind: DeviceKind; n: number }[] => [...tally(types.map((t) => t.kind))].map(([kind, n]) => ({ kind: kind as DeviceKind, n })).sort((a, b) => byKind(a.kind, b.kind));
export const makersIn = (types: Template[]): Tally[] => [...tally(types.map(makerKey))].map(([key, n]) => ({ key, n })).sort((a, b) => byMaker(a.key, b.key));

export type Shelf = { /** 'Made here', a maker, or '' when the types are in the order a search found them. */ title: string; types: Template[] };
export type Bay = { kind: DeviceKind; title: string; n: number; shelves: Shelf[] };

/** The widest thing, in millimetres, that still fits beside another in half the width of a rack. */
export const HALF = 222;
export const isWide = (t: Template): boolean => t.width > HALF;
/** Full-width gear first, so columns line up and small boxes fill the rows under them. */
const wideFirst = (types: Template[]): Template[] => [...types.filter(isWide), ...types.filter((t) => !isWide(t))];

/** Sorts types into bays by kind. While browsing, each maker gets its own shelf; after a search the best answers stay first. */
export function bays(types: Template[], searched: boolean): Bay[] {
  const kinds = new Map<DeviceKind, Template[]>();
  for (const t of types) kinds.set(t.kind, [...(kinds.get(t.kind) ?? []), t]);
  const order = [...kinds];
  if (!searched) order.sort(([a], [b]) => byKind(a, b));
  return order.map(([kind, inside]) => ({
    kind, title: DEVICE_KINDS[kind].many, n: inside.length,
    shelves: searched ? [{ title: '', types: inside }] : makersIn(inside).map(({ key }) => ({ title: makerName(key), types: wideFirst(inside.filter((t) => makerKey(t) === key)) })),
  }));
}

/** Nothing on the wall is taller or wider than this, in millimetres. A 50-inch screen would hide everything else. */
export const TALLEST = 300;
export const WIDEST = RACK_WIDTH[19];
export type Cut = { width: number; height: number; right: boolean; top: boolean };

/** How much of a big thing to draw. Its bottom left corner is kept, and the cut edges are drawn torn, as on a workshop drawing. */
export function cutDown(t: Pick<Template, 'width' | 'height'>): Cut | null {
  const right = t.width > WIDEST + 0.5;
  const top = t.height > TALLEST;
  return right || top ? { width: right ? WIDEST : t.width, height: top ? TALLEST : t.height, right, top } : null;
}

/** A torn edge from one point to another, straight across or straight down: a zigzag that never leaves the line by more than `depth`. */
export function torn(from: [number, number], to: [number, number], tooth = 12, depth = 5): [number, number][] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const long = Math.hypot(dx, dy);
  const n = Math.max(2, Math.round(long / tooth)) * 2;
  const across = [-dy / long, dx / long];
  return Array.from({ length: n + 1 }, (_, i) => {
    const off = i % 2 ? depth : 0;
    return [from[0] + (dx * i) / n + across[0] * off, from[1] + (dy * i) / n + across[1] * off] as [number, number];
  });
}
export const pathOf = (points: [number, number][]): string => points.map(([x, y], i) => `${i ? 'L' : 'M'}${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`).join('');
