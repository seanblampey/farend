import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { FLAG, FlagRoom } from './flags.ts';
import { layoutSite } from './layout.ts';
import { routeAll } from './route.ts';
import { distance, type V3 } from './vec.ts';

const site = demoSite();
const routes = routeAll(site, layoutSite(site));
const W = 13;

describe('the flags on cables', () => {
  const placed = routes.list.flatMap((r) => r.ends.flatMap((e, i) => (e ? [{ r, e, at: new FlagRoom().place(r.line, i === 1, { out: e.port.out, thick: r.thick, wide: W, from: 15, to: r.length / 2 }) }] : [])));
  it('are never pierced by the cable they are on', () => {
    for (const { r, e, at } of placed) for (let i = 0; i + 1 < r.line.length; i++) for (let k = 0; k <= 4; k++) {
      const p = r.line[i].map((v, c) => v + ((r.line[i + 1][c] - v) * k) / 4) as V3;
      if (Math.abs(p[0] - at[0]) > W / 2 || Math.abs(p[1] - at[1]) > FLAG.tall / 2 || distance(p, at) > 40) continue;
      expect((at[2] - p[2]) * e.port.out, r.cable.id).toBeGreaterThanOrEqual(r.thick / 2);
    }
  });
  it('sit near the plug they belong to', () => {
    for (const { r, e, at } of placed) expect(distance(at, e.port.at), r.cable.id).toBeLessThan(110);
  });
  it('make room for each other', () => {
    const room = new FlagRoom();
    // Four leads hanging side by side, much closer together than their flags are wide.
    const spots = [0, 14, 28, 42].map((x) => room.place([[x, 0, 0], [x, 0, 30], [x, -300, 30]], false, { out: 1, thick: 6, wide: 34, from: 14, to: 150 }));
    for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) expect(Math.abs(a[0] - b[0]) >= 34 || Math.abs(a[1] - b[1]) >= FLAG.tall).toBe(true);
    // Flags on the other side of the rack are none of their business.
    expect(room.place([[0, 0, 0], [0, 0, -30], [0, -300, -30]], false, { out: -1, thick: 6, wide: 34, from: 14, to: 150 })[1]).toBeCloseTo(spots[0][1], 6);
  });
  it('slide along to where no other cable hangs in front of them', () => {
    const mine: V3[] = [[0, 0, 0], [0, 0, 30], [0, -300, 30]];
    const across: V3[] = [[-90, -12, 60], [90, -12, 60]];
    const wish = { out: 1, thick: 6, wide: W, from: 14, to: 150 } as const;
    const alone = new FlagRoom([{ line: mine, thick: 6 }]).place(mine, false, wish);
    expect(Math.abs(alone[1] + 12)).toBeLessThan(FLAG.tall);
    const at = new FlagRoom([{ line: mine, thick: 6 }, { line: across, thick: 6 }]).place(mine, false, wish);
    expect(-12 - 3 - at[1]).toBeGreaterThanOrEqual(FLAG.tall / 2);
    // A cable behind the flag is no reason to move.
    const behind = across.map(([x, y]) => [x, y, 4] as V3);
    expect(new FlagRoom([{ line: mine, thick: 6 }, { line: behind, thick: 6 }]).place(mine, false, wish)).toEqual(alone);
  });
  it('sit where the cable runs across the view, when there is such a place', () => {
    const straightDown: V3[] = [[0, 0, 0], [0, 0, 30], [0, -200, 30]];
    const at = new FlagRoom().place(straightDown, false, { out: 1, thick: 6, wide: W, from: 10, to: 100 });
    expect(at[2]).toBeCloseTo(33.1, 1);
    expect(at[1]).toBeLessThan(-FLAG.tall / 2 + 1);
  });
});
