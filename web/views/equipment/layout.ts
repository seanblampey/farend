// Where groups of ports sit across a face, in millimetres: how wide each really is, where there is room, and what a drag should settle on.
import { faceplate } from '../../../shared/faceplate.ts';
import { makeTemplate } from '../../../shared/make.ts';
import type { PortGroup, Template } from '../../../shared/schema.ts';

export type Side = PortGroup['face'];
export type Span = { g: PortGroup; from: number; to: number };

const sizes = new WeakMap<PortGroup, { w: number; h: number }>();
/** How much face a group takes up when nothing squeezes it. Asked of the faceplate itself, so the two can never disagree. */
export function sizeOf(g: PortGroup): { w: number; h: number } {
  const hit = sizes.get(g);
  if (hit) return hit;
  const probe = makeTemplate({ id: 'probe', maker: '', model: '', kind: 'other', form: 'desktop', width: 100_000, height: 10_000, groups: [{ ...g, x: 0, face: 'front' }] });
  const boxes = faceplate(probe).front;
  const size = { w: Math.max(...boxes.map((b) => b.x + b.w)), h: Math.max(...boxes.map((b) => b.y + b.h)) - Math.min(...boxes.map((b) => b.y)) };
  sizes.set(g, size);
  return size;
}

/** The groups on one side and where each is drawn, left to right in the order they are listed. */
export function spans(t: Template, side: Side): Span[] {
  const boxes = faceplate(t)[side];
  return t.groups.filter((g) => g.face === side).map((g) => {
    const own = boxes.filter((b) => b.group === g);
    return { g, from: Math.min(...own.map((b) => b.x)), to: Math.max(...own.map((b) => b.x + b.w)) };
  });
}

/** The part of a face ports can go on: all of it, less the ears that bolt to a rack. */
export function usable(t: Template): { left: number; right: number } {
  const { ear } = faceplate(t);
  return { left: ear, right: t.width - ear };
}

/** The furthest left and right a group can start and still be all on the face. When it is too wide to fit, both are the left end. */
export function reach(t: Template, g: PortGroup): { least: number; most: number } {
  const { left, right } = usable(t);
  const least = Math.ceil(left);
  return { least, most: Math.max(least, Math.floor(right - sizeOf(g).w)) };
}

/** Space left between two groups that were put side by side, the same as the automatic layout leaves. */
export const NEAT = 11;
const TIGHT = 2;

/** The nearest place a group fits without touching the others, or null when there is none. Keeps a neat space if it can, and a tight one if not. */
export function clearSpot(t: Template, id: string): number | null {
  const g = t.groups.find((x) => x.id === id);
  if (!g) return null;
  const { w } = sizeOf(g);
  const here = spans(t, g.face);
  const now = here.find((s) => s.g === g)?.from ?? 0;
  const { left, right } = usable(t);
  for (const space of [NEAT, TIGHT]) {
    let free: [number, number][] = [[Math.ceil(left + TIGHT), Math.floor(right - TIGHT - w)]];
    for (const s of here) {
      if (s.g === g) continue;
      const [from, to] = [Math.floor(s.from - space - w), Math.ceil(s.to + space)];
      free = free.flatMap(([a, b]): [number, number][] => [[a, Math.min(b, from)], [Math.max(a, to), b]]);
      free = free.filter(([a, b]) => a <= b);
    }
    const spots = free.filter(([a, b]) => a <= b).map(([a, b]) => Math.min(Math.max(Math.round(now), a), b));
    if (spots.length) return spots.reduce((best, x) => (Math.abs(x - now) < Math.abs(best - now) ? x : best));
  }
  return null;
}

export type Snapped = { x: number; /** What it lined up with. */ by: 'middle' | 'beside' | null; beside: PortGroup | null };
/** Where a drag settles: whole millimetres, kept on the face, and drawn to a neat place when it is close to one. */
export function settleAt(t: Template, g: PortGroup, x: number, pull = 2.5): Snapped {
  const { w } = sizeOf(g);
  const { least, most } = reach(t, g);
  const keep = (n: number) => Math.min(Math.max(Math.round(n), least), most);
  const neat: Snapped[] = [{ x: (t.width - w) / 2, by: 'middle', beside: null }];
  for (const s of spans(t, g.face)) if (s.g.id !== g.id) neat.push({ x: s.to + NEAT, by: 'beside', beside: s.g }, { x: s.from - NEAT - w, by: 'beside', beside: s.g });
  const [best] = neat.filter((n) => Math.abs(n.x - x) <= pull && n.x >= least && n.x <= most).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
  return best ? { ...best, x: keep(best.x) } : { x: keep(x), by: null, beside: null };
}
