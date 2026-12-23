import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { campus, star } from '../plan/made-up.ts';
import { planMap } from '../plan/plan.ts';
import { cutsAlong, EDGE, OVERLAP, PAPERS, pagesFor, type Cut } from './pages.ts';

/** How tall a name comes out, in millimetres. */
const print = (cut: Cut, paper: { w: number; h: number }): number => 13.5 * 1.15 * Math.min(paper.w / cut.size.w, paper.h / cut.size.h);

describe('fitting the map on paper', () => {
  it('puts the sample on one sheet, either way round and on either paper', () => {
    for (const by of ['cable', 'room'] as const) {
      const plan = planMap(demoSite(), { by, shape: 'wide' });
      for (const paper of Object.values(PAPERS)) {
        const cut = pagesFor(plan, paper);
        expect(cut.pages).toHaveLength(1);
        expect(print(cut, paper), `${by} in millimetres`).toBeGreaterThan(2.1);
      }
    }
  });

  it('does not blow a small map up to fill the page', () => {
    const plan = planMap(star(3, 1), { by: 'cable', shape: 'wide' });
    expect(print(pagesFor(plan, PAPERS.a4), PAPERS.a4)).toBeLessThan(4.6);
  });

  for (const [name, site] of [['960 things', campus(40, 24)], ['one enormous switch', star(1000, 30)]] as const) {
    for (const by of ['cable', 'room'] as const) {
      const plan = planMap(site, { by, shape: 'wide' });
      for (const [paper, room] of Object.entries(PAPERS)) {
        it(`${name} by ${by} on ${paper}: nothing is left out, and it can be read`, () => {
          const { pages, size } = pagesFor(plan, room);
          expect(pages.length).toBeGreaterThan(1);
          expect(print({ pages, size }, room)).toBeGreaterThan(2.1);
          for (const p of pages) { expect(p.w + OVERLAP + 2 * EDGE).toBeLessThanOrEqual(size.w + 0.01); expect(p.h + OVERLAP + 2 * EDGE).toBeLessThanOrEqual(size.h + 0.01); }
          // Nearly every name can be read whole on some page. In rows of rooms there is not always a gap to cut through.
          const whole = [...plan.things.values()].filter((t) => pages.some((p) => t.x >= p.x - EDGE && t.y >= p.y - EDGE && t.x + t.w <= p.x + p.w + OVERLAP && t.y + t.h <= p.y + p.h + OVERLAP));
          expect(whole.length / plan.things.size).toBeGreaterThan(0.93);
        });
      }
    }
  }

  it('says which page carries on from which', () => {
    const { pages } = pagesFor(planMap(campus(40, 24), { by: 'cable', shape: 'wide' }), PAPERS.a4);
    for (const p of pages) {
      if (p.right !== null) expect(pages[p.right]).toMatchObject({ row: p.row, column: p.column + 1, x: p.x + p.w });
      if (p.below !== null) expect(pages[p.below]).toMatchObject({ column: p.column, row: p.row + 1, y: p.y + p.h });
    }
  });
});

describe('where to cut', () => {
  it('cuts in the gap', () => expect(cutsAlong(200, 120, [[0, 90, 1], [100, 200, 1]])).toEqual([0, 97]));
  it('goes through as little as it can when there is no gap', () => expect(cutsAlong(200, 120, [[0, 200, 1], [85, 200, 1]])).toEqual([0, 82]));
  it('never makes a page too long', () => {
    const starts = cutsAlong(1000, 260, [[0, 1000, 1]]);
    expect(starts).toHaveLength(4);
    [...starts, 1000].slice(1).forEach((x, i) => expect(x - starts[i]).toBeLessThanOrEqual(260));
  });
});
