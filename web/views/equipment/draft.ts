// Every way the workshop can change a piece of equipment. Each one takes a type and returns a new one, so undo only has to remember the last.
import { printedLabel } from '../../../shared/faceplate.ts';
import { RACK_UNIT, RACK_WIDTH, makeGroup, newId } from '../../../shared/make.ts';
import { Template, type PortGroup, type PortKind } from '../../../shared/schema.ts';
import { isPowerPort } from '../../../shared/words.ts';
import type { Side } from '../../draw/flat.ts';
import { passesOn } from './glance.ts';
import { NEAT, clearSpot, spans, usable } from './layout.ts';

const round = (n: number): number => Math.round(n * 10) / 10;
const clamp = (n: number, least: number, most: number): number => Math.min(Math.max(n, least), most);

/* ------------------------------------------------------------------ the whole thing */

/** A new type that begins as a copy of another. It needs a name of its own, and nobody has checked it against anything yet. */
export const startFrom = (t: Template): Template => ({ ...structuredClone(t), id: newId('t'), model: '', source: '', custom: true });

export const rackHeight = (units: number): number => units * RACK_UNIT - 0.8;
/** Taller or shorter, in rack units. A number that makes no sense is kept so it can be put right, and the drawing stays as it was. */
export const withUnits = (t: Template, units: number): Template => ({ ...t, units, height: units >= 1 && units <= 20 ? rackHeight(units) : t.height });
export const inchesOf = (t: Template): 19 | 10 => (t.width < 300 ? 10 : 19);
export const withInches = (t: Template, inches: 19 | 10): Template => ({ ...t, width: RACK_WIDTH[inches] });

/** Takes the ears off or puts them on, and keeps the ports where they are on the body. */
export function withForm(t: Template, form: Template['form']): Template {
  if (form === t.form) return t;
  if (form !== 'rack' && t.form !== 'rack') return { ...t, form };
  const now = drawable(t);
  const slide = (by: number) => t.groups.map((g) => (g.x == null ? g : { ...g, x: round(Math.max(0, g.x + by)) }));
  if (form === 'rack') {
    const units = clamp(Math.ceil(now.height / RACK_UNIT - 0.05), 1, 20);
    const width = RACK_WIDTH[now.width <= 222 ? 10 : 19];
    return { ...t, form, units, width, height: rackHeight(units), groups: slide(Math.max(0, (width - now.width) / 2)) };
  }
  const { left } = usable(now);
  return { ...t, form, units: 0, width: Math.round(now.width - 2 * left), height: round(now.height), groups: slide(-left) };
}

/* ------------------------------------------------------------------ one group */

const swap = (t: Template, id: string, change: (g: PortGroup) => PortGroup): Template => ({ ...t, groups: t.groups.map((g) => (g.id === id ? change(g) : g)) });
export const groupOf = (t: Template, id: string | null): PortGroup | null => t.groups.find((g) => g.id === id) ?? null;
export const setGroup = (t: Template, id: string, p: Partial<PortGroup>): Template => swap(t, id, (g) => ({ ...g, ...p }));

/** What is usually printed beside each sort of socket. '' for the ones that only get a number. */
function usualName(kind: PortKind, speed: number | null): string {
  if (kind === 'sfp') return (speed ?? 0) >= 25_000 ? 'SFP28' : (speed ?? 0) >= 10_000 ? 'SFP+' : 'SFP';
  return { qsfp: 'QSFP', usb: 'USB', console: 'Console', inlet: 'Power', dc: 'Power', coax: 'Cable', rj11: 'Phone', rj45: '', fiber: '', outlet: '' }[kind];
}
/** One of something is just called that. Several of it are numbered. */
const named = (word: string, count: number): Pick<PortGroup, 'prefix' | 'labels'> => (word && count === 1 ? { prefix: '', labels: [word] } : { prefix: word ? `${word} ` : '', labels: [] });
const hasUsualName = (g: PortGroup): boolean => {
  const usual = named(usualName(g.kind, g.speed), g.count);
  return usual.prefix === g.prefix && usual.labels.join() === g.labels.join();
};

/** A different sort of socket takes on the speed, purpose and names that sort usually has. How many there are, and where, stays. */
export function withKind(t: Template, id: string, kind: PortKind): Template {
  return swap(t, id, (g) => {
    if (kind === g.kind) return g;
    const { speed } = makeGroup({ id: 'x', kind, count: 1 });
    const own = !hasUsualName(g) && !isPowerPort(kind) && !isPowerPort(g.kind);
    const carries = (k: PortKind) => !isPowerPort(k) && k !== 'usb' && k !== 'console';
    const role = isPowerPort(kind) ? 'power' : kind === 'console' ? 'management' : !carries(kind) || !carries(g.kind) ? 'lan'
      : (kind === 'sfp' || kind === 'qsfp') && t.kind === 'switch' && g.role === 'lan' ? 'uplink' : g.role;
    return { ...g, kind, speed, role, poe: kind === 'rj45' ? g.poe : 'none', ...(own ? {} : named(usualName(kind, speed), g.count)) };
  });
}

/** An SFP slot that turns out to be 10 Gb is an SFP+ slot, so its printed name follows unless someone has changed it. */
export const withSpeed = (t: Template, id: string, speed: number | null): Template =>
  swap(t, id, (g) => ({ ...g, speed, ...(hasUsualName(g) ? named(usualName(g.kind, speed), g.count) : {}) }));

/** 'WAN' becomes 'WAN 1' and 'WAN 2' when there are two of them, and goes back again. */
export const withCount = (t: Template, id: string, count: number): Template => swap(t, id, (g) => {
  if (count > 1 && g.count === 1 && g.labels.length === 1 && g.labels[0] && !/\d$/.test(g.labels[0]) && g.labels[0].length < 12) return { ...g, count, prefix: `${g.labels[0]} `, labels: [] };
  if (count === 1 && g.count > 1 && g.prefix.trim() && g.start === 1 && !g.labels.some(Boolean)) return { ...g, count, prefix: '', labels: [g.prefix.trim()] };
  return { ...g, count };
});

/* ------------------------------------------------------------------ names printed on the ports */

export const hasNames = (g: PortGroup): boolean => g.labels.some((l) => l !== '');
/** Turns numbers into names that can be written over, starting with what is printed now. */
export const toNames = (t: Template, id: string): Template => swap(t, id, (g) => ({ ...g, labels: Array.from({ length: clamp(g.count || 1, 1, 96) }, (_, i) => printedLabel(g, i).slice(0, 16)) }));
export const toNumbers = (t: Template, id: string): Template => swap(t, id, (g) => ({ ...g, labels: [] }));
export const namesToText = (g: PortGroup): string => g.labels.join(', ');
export function textToNames(text: string): string[] {
  const names = text.split(/[,;\n]/).map((n) => n.trim());
  while (names.length && !names.at(-1)) names.pop();
  return names;
}

/* ------------------------------------------------------------------ adding, copying, moving and taking away */

/** The number after the highest one already used on the same sort of socket with the same word in front. */
export function nextNumber(t: Template, g: Pick<PortGroup, 'id' | 'kind' | 'prefix'>): number {
  const used = t.groups.filter((x) => x.id !== g.id && x.kind === g.kind && x.prefix === g.prefix && !hasNames(x)).map((x) => x.start + x.count);
  return clamp(Math.max(1, ...used.filter(Number.isFinite)), 0, 9999);
}
/** A short id nothing else has: 'lan', then 'lan2'. Ids already in use never change, because cables remember them. */
function freeId(t: Template, kind: PortKind): string {
  const base = { rj45: 'lan', sfp: 'sfp', qsfp: 'qsfp', fiber: 'fiber', coax: 'coax', rj11: 'phone', usb: 'usb', console: 'con', outlet: 'out', inlet: 'in', dc: 'dc' }[kind];
  for (let n = 1; ; n++) { const id = n === 1 ? base : `${base}${n}`; if (!t.groups.some((g) => g.id === id)) return id; }
}
const USUAL_COUNT: Partial<Record<PortKind, number>> = { rj45: 4, sfp: 2, qsfp: 2, fiber: 2, outlet: 4 };

/** Puts a group on after another, or at the end. When the ports on that side have been placed by hand, it goes where there is room. */
function insert(t: Template, g: PortGroup, after?: string): Template {
  const at = after ? t.groups.findIndex((x) => x.id === after) + 1 : t.groups.length;
  const next = { ...t, groups: t.groups.toSpliced(at, 0, g) };
  if (!placedByHand(t, g.face)) return next;
  const now = drawable(t);
  const beside = spans(now, g.face).filter((s) => !after || s.g.id === after).map((s) => s.to + NEAT);
  const from = Math.min(Math.max(...beside, usable(now).left), 1200);
  return leftToRight(setGroup(next, g.id, { x: clearSpot(drawable(setGroup(next, g.id, { x: from })), g.id) ?? Math.ceil(usable(now).left) }), g.face);
}

/** Adds the usual number of a sort of socket, matching ones like it that are already there. Returns the new group's id too. */
export function addGroup(t: Template, kind: PortKind, face: Side): { t: Template; id: string } {
  const like = t.groups.findLast((g) => g.kind === kind);
  const id = freeId(t, kind);
  const count = USUAL_COUNT[kind] ?? 1;
  const base = makeGroup({ id, kind, count, face });
  const speed = like ? like.speed : base.speed;
  const role = kind === 'console' ? 'management' : like?.role ?? (t.kind === 'switch' && (kind === 'sfp' || kind === 'qsfp') ? 'uplink' : base.role);
  const g: PortGroup = { ...base, speed, role, ...named(usualName(kind, speed), like ? Math.max(2, count) : count) };
  return { t: insert(t, { ...g, start: g.labels.length ? 1 : nextNumber(t, g) }), id };
}

export function copyGroup(t: Template, id: string): { t: Template; id: string } {
  const from = groupOf(t, id);
  if (!from) return { t, id };
  const own = freeId(t, from.kind);
  const word = from.labels.length === 1 && !/\d$/.test(from.labels[0]) ? from.labels[0].slice(0, 11) : null;
  const twin: PortGroup = { ...from, id: own, ...(word ? { labels: [`${word} 2`] } : {}) };
  return { t: insert(t, { ...twin, start: hasNames(twin) ? twin.start : nextNumber(t, twin) }, id), id: own };
}

export const removeGroup = (t: Template, id: string): Template => ({ ...t, groups: t.groups.filter((g) => g.id !== id) });
/** Puts a removed group back where it was, whatever has changed since. */
export const putBack = (t: Template, g: PortGroup, at: number): Template => (groupOf(t, g.id) ? t : { ...t, groups: t.groups.toSpliced(at, 0, g) });

/** Swaps a group with the one before or after it on the same side. Placed by hand, the two trade places inside the room they have between them, so nothing else moves. */
export function moveGroup(t: Template, id: string, by: -1 | 1): Template {
  const g = groupOf(t, id);
  const same = t.groups.filter((x) => x.face === g?.face);
  const other = same[same.findIndex((x) => x.id === id) + by];
  if (!g || !other) return t;
  const [a, b] = [t.groups.indexOf(g), t.groups.indexOf(other)];
  const next = { ...t, groups: t.groups.with(a, other).with(b, g) };
  if (!placedByHand(t, g.face)) return next;
  const [before, after] = spans(drawable(t), g.face).filter((s) => s.g.id === id || s.g.id === other.id);
  const at = new Map([[after.g.id, before.from], [before.g.id, before.from + (after.to - before.from) - (before.to - before.from)]]);
  return { ...pinned(next, g.face), groups: pinned(next, g.face).groups.map((x) => (at.has(x.id) ? { ...x, x: round(at.get(x.id) as number) } : x)) };
}

/* ------------------------------------------------------------------ where a group sits */

export const placedByHand = (t: Template, side: Side): boolean => t.groups.some((g) => g.face === side && g.x != null);
/** Fixes every group on one side where it is drawn now, because groups that lay themselves out would shuffle along to fill a gap. */
function pinned(t: Template, side: Side): Template {
  const at = new Map(spans(drawable(t), side).map((s) => [s.g.id, round(s.from)]));
  return { ...t, groups: t.groups.map((g) => (g.face === side && g.x == null ? { ...g, x: at.get(g.id) ?? null } : g)) };
}
/** Puts one group at an exact place, and leaves the rest of that side where it is. */
export function place(t: Template, id: string, x: number): Template {
  const side = groupOf(t, id)?.face;
  return side ? setGroup(pinned(t, side), id, { x }) : t;
}
/** Lists the groups on one side in the order they sit on it, once someone has placed them by hand. */
export function leftToRight(t: Template, side: Side): Template {
  if (!placedByHand(t, side)) return t;
  const order = spans(drawable(t), side).sort((a, b) => a.from - b.from).map((s) => groupOf(t, s.g.id) as PortGroup);
  const groups = t.groups.map((g) => (g.face === side ? order.shift() as PortGroup : g));
  return groups.every((g, i) => g === t.groups[i]) ? t : { ...t, groups };
}
/** Lets Farend space the ports on one side out again, in the order they were left in. */
export const spaceOut = (t: Template, side: Side): Template => ({ ...t, groups: leftToRight(t, side).groups.map((g) => (g.face === side && g.x != null ? { ...g, x: null } : g)) });
/** Turning a group round to the other side leaves its old place behind, because it means nothing over there. */
export const withSide = (t: Template, id: string, face: Side): Template => {
  const g = groupOf(t, id);
  if (!g || g.face === face) return t;
  return insert(removeGroup(t, id), { ...g, face, x: null, y: null });
};

/* ------------------------------------------------------------------ keeping it drawable, and finishing it */

const number = (n: number, [least, most, otherwise]: readonly [number, number, number], whole = true): number => (Number.isFinite(n) ? clamp(whole ? Math.round(n) : n, least, most) : otherwise);

/**
 * The nearest thing that can be drawn, for while a box is empty or holds a number that makes no sense. An empty box takes its number from
 * `before`, what was drawn last, so clearing one to type in it doesn't make the ports vanish.
 */
export function drawable(t: Template, before: Template | null = null): Template {
  if (Template.safeParse({ ...t, model: 'x', maker: '', source: '' }).success) return t;
  const was = (key: 'width' | 'height' | 'depth', otherwise: number) => before?.[key] ?? otherwise;
  return {
    ...t, units: number(t.units, [0, 20, before?.units ?? 1]),
    width: number(t.width, [10, 1200, was('width', 100)], false), height: number(t.height, [5, 1200, was('height', 40)], false), depth: number(t.depth, [5, 1400, was('depth', 100)], false),
    drives: t.drives == null ? null : number(t.drives, [0, 24, 0]),
    groups: t.groups.slice(0, 24).map((g) => {
      const old = before && groupOf(before, g.id);
      return {
        ...g, count: number(g.count, [1, 96, old?.count ?? 1]), rows: number(g.rows, [1, 6, old?.rows ?? 1]), start: number(g.start, [0, 9999, old?.start ?? 1]), block: number(g.block, [0, 48, 0]),
        prefix: g.prefix.slice(0, 12), labels: g.labels.slice(0, 96).map((l) => l.slice(0, 16)), x: g.x == null ? null : number(g.x, [0, 1200, old?.x ?? 0], false), y: g.y == null ? null : number(g.y, [0, 1200, old?.y ?? 0], false),
        speed: g.speed == null ? null : number(g.speed, [1, 800_000, 1000]),
      };
    }),
  };
}

const alike = (a: unknown, b: unknown): boolean => Object.is(a, b) || (typeof a === 'object' && typeof b === 'object' && !!a && !!b
  && Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => alike(v, (b as Record<string, unknown>)[k])));
/** Whether it is still just what it was started from. Its id doesn't count, because nobody chose that. */
export const unchanged = (t: Template, from: Template): boolean => alike({ ...t, id: '' }, { ...from, id: '' });

/** Ready to save: no stray spaces, no names left over for ports that aren't there, no PoE or purpose where they mean nothing, and listed left to right. */
export function finished(draft: Template): Template {
  const t = leftToRight(leftToRight(draft, 'front'), 'rear');
  return {
    ...t, maker: t.maker.trim(), model: t.model.trim(), source: t.source.trim(), custom: true, units: t.form === 'rack' ? t.units : 0,
    groups: t.groups.map((g) => {
      const labels = g.labels.slice(0, g.count);
      const plain = passesOn(t);
      return { ...g, labels: labels.some(Boolean) ? labels : [], poe: g.kind === 'rj45' && !plain ? g.poe : 'none', role: isPowerPort(g.kind) ? 'power' : plain || g.role === 'power' ? 'lan' : g.role };
    }),
  };
}
