import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { demoSite } from '../../../shared/demo/site.ts';
import { layoutSite } from '../layout.ts';
import { Ink, type Print } from '../print.ts';
import { routeAll } from '../route.ts';
import { distance, inside, type Box, type V3 } from '../vec.ts';
import { addCables, drawOnly } from './cables.ts';
import { insideOut } from './inside-out.ts';
import { Parts } from './parts.ts';

const demo = demoSite();
// Words need a browser to draw them, so these cables go without.
const site = { ...demo, cables: demo.cables.map((c) => ({ ...c, label: '' })) };
const routes = routeAll(site, layoutSite(site));
const names = new Map(routes.list.map((r, i) => [r.cable.id, i + 1]));
const shape = addCables(new Parts(new Ink(null as unknown as Print)), routes, (id) => names.get(id) ?? 0, 16)!;
const weight = (g: BufferGeometry): number => g.getIndex()!.count / 3;

/** How far a point is from the nearest part of a line. */
function off(p: V3, line: V3[]): number {
  let least = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1)));
    least = Math.min(least, distance(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]));
  }
  return least;
}

describe('drawing cables', () => {
  it('has a much lighter shape for far away, which keeps to the same line', () => {
    expect(weight(shape.far)).toBeLessThan(weight(shape.near) / 4);
    for (const g of [shape.near, shape.far]) {
      expect(insideOut(g)).toBe(0);
      const [at, of] = [g.getAttribute('position'), g.getAttribute('aObj')];
      const seen = new Set<number>();
      for (let v = 0; v < at.count; v += 7) {
        const r = routes.list[of.getX(v) - 1];
        seen.add(of.getX(v));
        // The skin is half a cable from the middle, give or take less than you could see from there.
        expect(Math.abs(off([at.getX(v), at.getY(v), at.getZ(v)], tucked(r.line)) - r.thick / 2)).toBeLessThan(0.45);
      }
      expect(seen.size).toBe(routes.list.length);
    }
  });
  it('can be drawn in patches, so a close look leaves out what is elsewhere', () => {
    const { near, patches } = shape;
    const [index, at] = [near.getIndex()!, near.getAttribute('position')];
    expect(patches.length).toBeGreaterThan(20);
    // Every triangle is in one patch, and inside its box.
    expect(patches.reduce((next, p) => { expect(p.start).toBe(next); return next + p.count; }, 0)).toBe(index.count);
    for (const p of patches) for (let i = p.start; i < p.start + p.count; i += 5) {
      const v = index.getX(i);
      expect(inside(p.box, [at.getX(v), at.getY(v), at.getZ(v)])).toBe(true);
    }
    const drawn = (sees: (b: Box) => boolean): number => { drawOnly(near, patches, sees); return near.groups.reduce((s, g) => s + g.count, 0); };
    expect(drawn(() => true)).toBe(index.count);
    expect(near.groups.length).toBe(1);
    // Round one jack there is only a small part of all the cable there is, in a few goes.
    const jack = layoutSite(site).ports.get('core/lan-17/front')!.at;
    const some = drawn((b) => [0, 1].every((k) => b.min[k] < jack[k] + 80 && b.max[k] > jack[k] - 80));
    expect(some).toBeGreaterThan(0);
    expect(some).toBeLessThan(index.count / 4);
    expect(near.groups.length).toBeLessThan(6);
    expect(drawn(() => false)).toBe(0);
    drawOnly(near, patches, () => true);
  });
});

/** The line with a little more at each end, where the jacket reaches inside its plug. */
function tucked(line: V3[]): V3[] {
  const more = (a: V3, b: V3): V3 => { const l = distance(a, b) || 1; return [a[0] + ((a[0] - b[0]) / l) * 4, a[1] + ((a[1] - b[1]) / l) * 4, a[2] + ((a[2] - b[2]) / l) * 4]; };
  return [more(line[0], line[1]), ...line, more(line[line.length - 1], line[line.length - 2])];
}
