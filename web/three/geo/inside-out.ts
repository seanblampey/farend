// For tests: counts triangles that are wound against their corners' normals, which would be drawn inside out.
import type { BufferGeometry } from 'three';
import { cross, dot, sub, type V3 } from '../vec.ts';

export function insideOut(g: BufferGeometry): number {
  const [p, n, i] = [g.getAttribute('position'), g.getAttribute('normal'), g.getIndex()!];
  const at = (a: typeof p, k: number): V3 => [a.getX(k), a.getY(k), a.getZ(k)];
  let bad = 0;
  for (let t = 0; t < i.count; t += 3) {
    const [a, b, c] = [i.getX(t), i.getX(t + 1), i.getX(t + 2)];
    const face = cross(sub(at(p, b), at(p, a)), sub(at(p, c), at(p, a)));
    if (Math.hypot(...face) < 1e-7) continue;
    if (dot(face, at(n, a)) + dot(face, at(n, b)) + dot(face, at(n, c)) <= 0) bad++;
  }
  return bad;
}
