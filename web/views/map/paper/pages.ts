// Fits the map on paper. One too big for a single sheet is cut into pages, between things wherever there is a gap, so no name is cut in half.
import { reachOf } from '../drawing/lines.ts';
import type { Box, Plan } from '../plan/flat.ts';

export type Room = { w: number; h: number };
/** What there is to draw on, in millimetres, with the paper on its side: inside the margins and under the heading. Those are bigger on bigger paper. */
export const PAPERS = { a4: { w: 277, h: 174 }, a3: { w: 391, h: 246 } } satisfies Record<string, Room>;
export type PaperName = keyof typeof PAPERS;

/** Millimetres for each map unit. At the least a name comes out in 6 point, and at the most in 12. */
const [LEAST, MOST] = [0.138, 0.28];
/** A map that nearly fits goes a little smaller still, as one sheet is worth a lot more than four. */
const LEAST_ALONE = 0.125;
/** Every page shows this much of the next one, for lining them up. */
export const OVERLAP = 30;
/** Left around the map so that lines along its edge are drawn whole. */
export const EDGE = 3;

/** The part of the map that is on one page, and which pages carry on from it. */
export type Page = Box & { column: number; row: number; right: number | null; below: number | null };
/** `size` is how much of the map a page has room for. It is the same for all of them, so everything comes out the same size. */
export type Cut = { pages: Page[]; size: Room };

export function pagesFor(plan: Plan, paper: Room): Cut {
  const [w, h] = [plan.w + 2 * EDGE, plan.h + 2 * EDGE];
  if (Math.min(paper.w / w, paper.h / h) >= LEAST_ALONE) return { pages: [{ x: 0, y: 0, w: plan.w, h: plan.h, column: 0, row: 0, right: null, below: null }], size: { w: Math.max(w, paper.w / MOST), h: Math.max(h, paper.h / MOST) } };
  const spare = OVERLAP + 2 * EDGE;
  const most = (scale: number): Room => ({ w: paper.w / scale - spare, h: paper.h / scale - spare });
  // As few pages as it takes, then as big as they allow. A little is held back so there is some choice about where to cut.
  const [columns, rows] = [Math.ceil(plan.w / most(LEAST).w), Math.ceil(plan.h / most(LEAST).h)];
  const room = (long: number, n: number): number => (n === 1 ? long : (long / n) * 1.12) + spare;
  const scale = Math.max(LEAST, Math.min(MOST, paper.w / room(plan.w, columns), paper.h / room(plan.h, rows)));
  const [down, across] = [cutsAlong(plan.w, most(scale).w, spans(plan, 'x')), cutsAlong(plan.h, most(scale).h, spans(plan, 'y'))];
  const all = across.flatMap((y, row) => down.map((x, column) => ({ x, y, w: (down[column + 1] ?? plan.w) - x, h: (across[row + 1] ?? plan.h) - y, column, row })));
  const used = all.filter((p) => somethingOn(plan, p));
  const at = (column: number, row: number): number | null => { const i = used.findIndex((p) => p.column === column && p.row === row); return i < 0 ? null : i; };
  const pages = used.map((p) => ({ ...p, right: at(p.column + 1, p.row), below: at(p.column, p.row + 1) }));
  return { pages, size: { w: Math.max(...all.map((p) => p.w)) + spare, h: Math.max(...all.map((p) => p.h)) + spare } };
}

/** Something a cut could go through, and how much harm that would do. */
export type Span = [from: number, to: number, harm: number];
/** Where each page starts, for pages that show at most `most`. Of the places the cut may go, it takes the one that does the least harm. */
export function cutsAlong(long: number, most: number, spans: Span[]): number[] {
  const n = Math.max(1, Math.ceil(long / most));
  const starts = [0];
  for (let i = 1; i < n; i++) {
    const before = starts[i - 1];
    const [lo, hi] = [Math.max(before + 1, long - (n - i) * most), Math.min(before + most, long - 1)];
    const near = spans.filter(([a, b]) => b > lo - 4 && a < hi + 4);
    const tries = new Set([hi, ...near.flatMap(([a, b]) => [Math.floor(a) - 3, Math.ceil(b) + 3])].filter((x) => x >= lo && x <= hi));
    let best = { at: hi, harm: Infinity };
    for (const x of [...tries].sort((a, b) => b - a)) {
      const harm = near.reduce((sum, [a, b, bad]) => (a < x && x < b ? sum + bad : sum), 0);
      if (harm < best.harm - 1e-9) best = { at: x, harm };
    }
    starts.push(best.at);
  }
  return starts;
}

/** Cutting through a name is bad. Cutting across a lead is fine, but the fewer the better. */
function spans(plan: Plan, side: 'x' | 'y'): Span[] {
  const of = (b: Box, harm: number): Span => (side === 'x' ? [b.x, b.x + b.w, harm] : [b.y, b.y + b.h, harm]);
  return [
    ...[...plan.things.values()].map((t) => of(t, t.look === 'plate' ? 2 : 1)),
    ...plan.tapes.map((t) => of(t, 1)),
    ...plan.headings.map((h) => of({ x: h.x, y: h.y, w: Math.min(h.w, 160), h: 28 }, 1)),
    ...[...plan.leads.values()].flatMap((k) => k.points.slice(1).map((p, i) => of(reachOf([k.points[i], p]), 0.02))),
  ];
}

const somethingOn = (plan: Plan, page: Box): boolean => {
  const over = (b: Box): boolean => b.x < page.x + page.w && page.x < b.x + b.w && b.y < page.y + page.h && page.y < b.y + b.h;
  return [...plan.things.values()].some(over) || plan.headings.some((h) => over({ x: h.x, y: h.y, w: 60, h: 28 })) || [...plan.leads.values()].some((k) => k.points.slice(1).some((p, i) => over(reachOf([k.points[i], p]))));
};
