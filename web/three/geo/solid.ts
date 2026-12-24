// Collects triangles and edges into one big mesh, so a whole room of equipment is drawn in a few calls.
// Each corner carries its own colour, finish and the number of the thing it belongs to.
import { BufferAttribute, BufferGeometry } from 'three';
import type { V3 } from '../vec.ts';

/** Surface patterns worked out in the shader, so they stay sharp at any distance. */
export const PATTERN = {
  plain: 0, mesh: 1, slots: 2, powder: 3, brushed: 4, bristle: 5, screen: 6, timber: 7, tint: 8, dots: 9, led: 10,
} as const;
export type Pattern = keyof typeof PATTERN;

export type Paint = {
  /** '#rrggbb' */
  color: string;
  /** 0 mirror, 1 chalk. */
  rough: number;
  metal: number;
  pattern: Pattern;
  /** How strongly it shows when equipment turns to glass, 0 to 1. */
  glass: number;
  /** 1 in the open, less deep inside a hole. */
  open: number;
};
export const PLAIN: Paint = { color: '#24292b', rough: 0.5, metal: 0, pattern: 'plain', glass: 1, open: 1 };

export type Rect = { x0: number; y0: number; x1: number; y1: number };
export type Side6 = 'left' | 'right' | 'bottom' | 'top' | 'back' | 'front';
export type Section = { z: number; w: number; h: number; /** 2 is an ellipse, higher is squarer. */ square?: number; x?: number; y?: number; open?: number };

const hexes = new Map<string, [number, number, number]>();
export function bytes(hex: string): [number, number, number] {
  let c = hexes.get(hex);
  if (!c) { const n = parseInt(hex.slice(1), 16); c = [n >> 16, (n >> 8) & 255, n & 255]; hexes.set(hex, c); }
  return c;
}

/** Cuts a rectangle with rectangular holes into plain rectangles. */
export function cutHoles(r: Rect, holes: Rect[]): Rect[] {
  const cuts = holes.map((h) => ({ x0: Math.max(h.x0, r.x0), y0: Math.max(h.y0, r.y0), x1: Math.min(h.x1, r.x1), y1: Math.min(h.y1, r.y1) })).filter((h) => h.x1 > h.x0 && h.y1 > h.y0);
  const ys = [...new Set([r.y0, r.y1, ...cuts.flatMap((h) => [h.y0, h.y1])])].sort((a, b) => a - b);
  const done: Rect[] = [];
  let open = new Map<string, Rect>();
  for (let i = 0; i + 1 < ys.length; i++) {
    const [y0, y1] = [ys[i], ys[i + 1]];
    const mid = (y0 + y1) / 2;
    const now = new Map<string, Rect>();
    let x = r.x0;
    const keep = (a: number, b: number): void => {
      if (b - a < 1e-4) return;
      const key = `${a}|${b}`;
      const above = open.get(key);
      if (above) { above.y1 = y1; now.set(key, above); open.delete(key); } else now.set(key, { x0: a, y0, x1: b, y1 });
    };
    for (const h of cuts.filter((c) => c.y0 < mid && c.y1 > mid).sort((a, b) => a.x0 - b.x0)) { keep(x, h.x0); x = Math.max(x, h.x1); }
    keep(x, r.x1);
    done.push(...open.values());
    open = now;
  }
  done.push(...open.values());
  return done;
}

export class Solid {
  private pos: number[] = [];
  private nor: number[] = [];
  private uvs: number[] = [];
  private col: number[] = [];
  private mat: number[] = [];
  private obj: number[] = [];
  private idx: number[] = [];
  /** Edges that light up when the equipment turns to glass: start, end, object, strength. */
  readonly edges: number[] = [];
  private p: Paint = PLAIN;
  private id = 0;
  private o: V3 = [0, 0, 0];
  private turn: 1 | -1 = 1;
  /** Leaves out softened edges and draws round things with fewer sides, for shapes that are only ever seen from far away. */
  readonly light: boolean;
  constructor(light = false) { this.light = light; }

  get corners(): number { return this.pos.length / 3; }

  /** Everything after this belongs to object `id`. */
  of(id: number): this { this.id = id; return this; }
  /** Works from this point. `turn` -1 faces the wall instead of the room. */
  from(o: V3, turn: 1 | -1 = 1): this { this.o = o; this.turn = turn; return this; }
  paint(p: Partial<Paint>): this { this.p = { ...this.p, ...p }; return this; }
  coat(p: Paint): this { this.p = p; return this; }

  vertex(p: V3, n: V3, u = 0, v = 0, open = this.p.open): number {
    const { o, turn } = this;
    this.pos.push(o[0] + turn * p[0], o[1] + p[1], o[2] + turn * p[2]);
    this.nor.push(turn * n[0], n[1], turn * n[2]);
    this.uvs.push(u, v);
    const c = bytes(this.p.color);
    this.col.push(c[0], c[1], c[2], Math.round(open * 255));
    this.mat.push(Math.round(this.p.rough * 255), Math.round(this.p.metal * 255), PATTERN[this.p.pattern], Math.round(this.p.glass * 255));
    this.obj.push(this.id);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }

  /** Four corners, anticlockwise when seen from the side the normal points to. */
  quad(a: V3, b: V3, c: V3, d: V3, n: V3, uv: [number, number, number, number] = [0, 0, 1, 1], open?: number): this {
    const i = this.vertex(a, n, uv[0], uv[1], open);
    this.vertex(b, n, uv[2], uv[1], open); this.vertex(c, n, uv[2], uv[3], open); this.vertex(d, n, uv[0], uv[3], open);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
    return this;
  }

  /** A flat sheet facing `dir` along z, with holes. Pattern coordinates are millimetres. */
  sheet(r: Rect, z: number, dir: 1 | -1 = 1, holes: Rect[] = []): this {
    const e = holes.length ? 0.012 : 0; // a hair of overlap hides the seams between pieces
    for (const s of holes.length ? cutHoles(r, holes) : [r]) {
      const [x0, y0, x1, y1] = [s.x0, s.y0 - e, s.x1, s.y1 + e];
      if (dir === 1) this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1], [x0, y0, x1, y1]);
      else this.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], [0, 0, -1], [x1, y0, x0, y1]);
    }
    return this;
  }

  /** The inside walls of a rectangular hole, going back from z0 to z1 and darker as they go. */
  well(r: Rect, z0: number, z1: number, o: { deep?: number; back?: boolean } = {}): this {
    const deep = o.deep ?? 0.25;
    const wall = (a: V3, b: V3, n: V3): void => {
      const i = this.vertex([a[0], a[1], z0], n, 0, 0, this.p.open); this.vertex([b[0], b[1], z0], n, 0, 0, this.p.open);
      this.vertex([b[0], b[1], z1], n, 0, 0, deep); this.vertex([a[0], a[1], z1], n, 0, 0, deep);
      this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
    };
    wall([r.x0, r.y0, 0], [r.x1, r.y0, 0], [0, 1, 0]);
    wall([r.x1, r.y0, 0], [r.x1, r.y1, 0], [-1, 0, 0]);
    wall([r.x1, r.y1, 0], [r.x0, r.y1, 0], [0, -1, 0]);
    wall([r.x0, r.y1, 0], [r.x0, r.y0, 0], [1, 0, 0]);
    if (o.back !== false) this.quad([r.x0, r.y0, z1], [r.x1, r.y0, z1], [r.x1, r.y1, z1], [r.x0, r.y1, z1], [0, 0, 1], [r.x0, r.y0, r.x1, r.y1], deep);
    return this;
  }

  /** Like `well`, for an opening of any shape given anticlockwise. The floor is drawn as `floor` rectangles. */
  shaft(outline: [number, number][], z0: number, z1: number, floor: Rect[], deep = 0.2): this {
    outline.forEach((a, k) => {
      const b = outline[(k + 1) % outline.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const n: V3 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l, 0];
      const i = this.vertex([a[0], a[1], z0], n); this.vertex([b[0], b[1], z0], n);
      this.vertex([b[0], b[1], z1], n, 0, 0, deep); this.vertex([a[0], a[1], z1], n, 0, 0, deep);
      this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
    });
    for (const r of floor) this.quad([r.x0, r.y0, z1], [r.x1, r.y0, z1], [r.x1, r.y1, z1], [r.x0, r.y1, z1], [0, 0, 1], [r.x0, r.y0, r.x1, r.y1], deep);
    return this;
  }

  /**
   * A block with rounded corners seen from the front, and a softened rim. `front` and `back` cut holes; false leaves that side open.
   * The holes must stay clear of the rounded corners.
   */
  roundBox(r: Rect, z0: number, z1: number, o: { radius?: number; bevel?: number; front?: Rect[] | false; back?: Rect[] | false; lines?: number } = {}): this {
    const radius = Math.min(o.radius ?? 3, (r.x1 - r.x0) / 2, (r.y1 - r.y0) / 2);
    const b = this.light ? 0 : Math.min(o.bevel ?? 0.8, radius * 0.9, (z1 - z0) / 2);
    const steps = this.light ? 1 : radius > 1.5 ? 5 : 3;
    // Corner points with the way each one faces, going round anticlockwise.
    const rim: { x: number; y: number; nx: number; ny: number }[] = [];
    [[r.x1 - radius, r.y1 - radius], [r.x0 + radius, r.y1 - radius], [r.x0 + radius, r.y0 + radius], [r.x1 - radius, r.y0 + radius]].forEach(([cx, cy], q) => {
      for (let i = 0; i <= steps; i++) { const a = (q + i / steps) * Math.PI / 2; const [nx, ny] = [Math.cos(a), Math.sin(a)]; rim.push({ x: cx + nx * radius, y: cy + ny * radius, nx, ny }); }
    });
    const ring = (z: number, pull: number, nz: number): number => {
      const k = Math.sqrt(1 - nz * nz);
      const first = this.corners;
      let along = 0;
      rim.forEach((p, i) => { this.vertex([p.x - p.nx * pull, p.y - p.ny * pull, z], [p.nx * k, p.ny * k, nz], z, along); const q = rim[(i + 1) % rim.length]; along += Math.hypot(q.x - p.x, q.y - p.y); });
      return first;
    };
    const join = (from: number, to: number): void => { for (let i = 0; i < rim.length; i++) { const j = (i + 1) % rim.length; this.tri(from + i, from + j, to + j); this.tri(from + i, to + j, to + i); } };
    const side = [ring(z0 + b, 0, 0), ring(z1 - b, 0, 0)];
    join(side[0], side[1]);
    if (b > 0.01) { join(ring(z1 - b, 0, 0.38), ring(z1, b, 0.92)); join(ring(z0, b, -0.92), ring(z0 + b, 0, -0.38)); }
    const flat = (z: number, dir: 1 | -1, holes: Rect[]): void => {
      const [x0, y0, x1, y1] = [r.x0 + b, r.y0 + b, r.x1 - b, r.y1 - b];
      const c = radius - b;
      this.sheet({ x0, y0: y0 + c, x1, y1: y1 - c }, z, dir, holes);
      for (const [y, s] of [[y1 - c, 1], [y0 + c, -1]]) {
        const pts = rim.filter((p) => (s > 0 ? p.ny >= -1e-6 && p.y > (r.y0 + r.y1) / 2 : p.ny <= 1e-6 && p.y < (r.y0 + r.y1) / 2)).map((p): V3 => [p.x - p.nx * b, p.y - p.ny * b, z]);
        const mid = this.vertex([(x0 + x1) / 2, y, z], [0, 0, dir], (x0 + x1) / 2, y);
        const first = this.corners;
        for (const p of pts) this.vertex(p, [0, 0, dir], p[0], p[1]);
        for (let i = 0; i + 1 < pts.length; i++) if (dir === 1) this.tri(mid, first + i, first + i + 1); else this.tri(mid, first + i + 1, first + i);
      }
    };
    if (o.front !== false) flat(z1, 1, o.front ?? []);
    if (o.back !== false) flat(z0, -1, o.back ?? []);
    if (o.lines) for (const z of [z0, z1]) rim.forEach((p, i) => { const q = rim[(i + 1) % rim.length]; this.edge([p.x, p.y, z], [q.x, q.y, z], (o.lines ?? 0) * (z === z1 ? 1 : 0.6)); });
    if (o.lines) for (const i of [2, 8, 14, 20].map((k) => Math.floor((k / 24) * rim.length))) this.edge([rim[i].x, rim[i].y, z0], [rim[i].x, rim[i].y, z1], o.lines * 0.8);
    return this;
  }

  edge(a: V3, b: V3, strength = 1): this {
    const { o, turn } = this;
    this.edges.push(o[0] + turn * a[0], o[1] + a[1], o[2] + turn * a[2], o[0] + turn * b[0], o[1] + b[1], o[2] + turn * b[2], this.id, strength);
    return this;
  }
  outline(r: Rect, z: number, strength = 1): this {
    return this.edge([r.x0, r.y0, z], [r.x1, r.y0, z], strength).edge([r.x1, r.y0, z], [r.x1, r.y1, z], strength)
      .edge([r.x1, r.y1, z], [r.x0, r.y1, z], strength).edge([r.x0, r.y1, z], [r.x0, r.y0, z], strength);
  }

  /**
   * A box with softened edges that catch the light. `skip` leaves sides out; `lines` sets how strongly its edges glow as glass.
   * Pattern coordinates are millimetres along each side.
   */
  box(min: V3, max: V3, o: { bevel?: number; skip?: Side6[]; lines?: number } = {}): this {
    const b = this.light ? 0 : Math.min(o.bevel ?? 0.6, (max[0] - min[0]) / 2.01, (max[1] - min[1]) / 2.01, (max[2] - min[2]) / 2.01);
    const skip = o.skip ?? [];
    const P = [min, max];
    const names: Side6[][] = [['left', 'right'], ['bottom', 'top'], ['back', 'front']];
    const has = (axis: number, s: number): boolean => !skip.includes(names[axis][s]);
    // `at` gives a corner on the side facing `axis`/`s`, pulled in by the bevel along the other two axes.
    const at = (axis: number, s: number, su: number, sv: number): V3 => {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      const p: V3 = [0, 0, 0];
      p[axis] = P[s][axis]; p[u] = P[su][u] + (su ? -b : b); p[v] = P[sv][v] + (sv ? -b : b);
      return p;
    };
    const normal = (axis: number, s: number): V3 => { const n: V3 = [0, 0, 0]; n[axis] = s ? 1 : -1; return n; };
    const uvOf = (axis: number, p: V3): [number, number] => (axis === 0 ? [p[2], p[1]] : axis === 1 ? [p[0], p[2]] : [p[0], p[1]]);
    const put = (axis: number, s: number, su: number, sv: number): number => {
      const p = at(axis, s, su, sv);
      const [u, v] = uvOf(axis, p);
      return this.vertex(p, normal(axis, s), u, v);
    };
    for (let axis = 0; axis < 3; axis++) for (let s = 0; s < 2; s++) {
      if (!has(axis, s)) continue;
      const [i, j, k, l] = [put(axis, s, 0, 0), put(axis, s, 1, 0), put(axis, s, 1, 1), put(axis, s, 0, 1)];
      if (s) { this.tri(i, j, k); this.tri(i, k, l); } else { this.tri(i, k, j); this.tri(i, l, k); }
    }
    if (b > 0.01) {
      for (let axis = 0; axis < 3; axis++) {
        const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
        for (let su = 0; su < 2; su++) for (let sv = 0; sv < 2; sv++) {
          if (!has(u, su) && !has(v, sv)) continue;
          // The strip between the side facing u and the side facing v, running along `axis`.
          const [a0, a1] = [put(u, su, sv, 0), put(u, su, sv, 1)];
          const [c0, c1] = [put(v, sv, 0, su), put(v, sv, 1, su)];
          if (su !== sv) { this.tri(a0, a1, c1); this.tri(a0, c1, c0); } else { this.tri(a0, c1, a1); this.tri(a0, c0, c1); }
        }
      }
      for (let i = 0; i < 8; i++) {
        const [sx, sy, sz] = [i & 1, (i >> 1) & 1, (i >> 2) & 1];
        const [x, y, z] = [put(0, sx, sy, sz), put(1, sy, sz, sx), put(2, sz, sx, sy)];
        if ((sx + sy + sz) % 2) this.tri(x, y, z); else this.tri(x, z, y);
      }
    }
    const lines = o.lines ?? 0;
    if (lines > 0) {
      const h = b * 0.3;
      const [x0, y0, z0, x1, y1, z1] = [min[0] + h, min[1] + h, min[2] + h, max[0] - h, max[1] - h, max[2] - h];
      this.outline({ x0, y0, x1, y1 }, z1, lines).outline({ x0, y0, x1, y1 }, z0, lines * 0.6);
      for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) this.edge([x, y, z0], [x, y, z1], lines * 0.8);
    }
    return this;
  }

  /** A shape that changes section as it goes along z: plugs, boots, knobs. Give the sections from back to front; going back again lines the inside. */
  loft(sections: Section[], sides = 16, caps: { start?: boolean; end?: boolean } = {}): this {
    const around = this.light ? Math.min(sides, 8) : sides;
    const rings: number[] = [];
    const ring = (s: Section): V3[] => Array.from({ length: around }, (_, i) => {
      const a = (i / around) * Math.PI * 2;
      const e = 2 / (s.square ?? 2);
      const [c, d] = [Math.cos(a), Math.sin(a)];
      return [(s.x ?? 0) + (s.w / 2) * Math.sign(c) * Math.abs(c) ** e, (s.y ?? 0) + (s.h / 2) * Math.sign(d) * Math.abs(d) ** e, s.z];
    });
    const pts = sections.map(ring);
    pts.forEach((now, k) => {
      const [before, after] = [pts[Math.max(0, k - 1)], pts[Math.min(pts.length - 1, k + 1)]];
      for (let i = 0; i <= around; i++) {
        const j = i % around;
        const [p, q] = [now[(j + around - 1) % around], now[(j + 1) % around]];
        const t: V3 = [q[0] - p[0], q[1] - p[1], 0];
        const w: V3 = [after[j][0] - before[j][0], after[j][1] - before[j][1], after[j][2] - before[j][2]];
        const n: V3 = [t[1] * w[2], -t[0] * w[2], t[0] * w[1] - t[1] * w[0]];
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        const v = this.vertex(now[j], [n[0] / l, n[1] / l, n[2] / l], i / around, sections[k].z, sections[k].open ?? this.p.open);
        if (i === 0) rings.push(v);
      }
    });
    for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < around; i++) {
      const [a, b] = [rings[k] + i, rings[k + 1] + i];
      this.tri(a, a + 1, b + 1); this.tri(a, b + 1, b);
    }
    const cap = (k: number, n: 1 | -1): void => {
      const c = this.vertex([sections[k].x ?? 0, sections[k].y ?? 0, sections[k].z], [0, 0, n]);
      const first = this.corners;
      for (const p of pts[k]) this.vertex(p, [0, 0, n]);
      for (let i = 0; i < around; i++) { const [a, b] = [first + i, first + ((i + 1) % around)]; if (n === 1) this.tri(c, a, b); else this.tri(c, b, a); }
    };
    if (caps.end) cap(sections.length - 1, sections[sections.length - 1].z >= sections[0].z ? 1 : -1);
    if (caps.start) cap(0, sections[sections.length - 1].z >= sections[0].z ? -1 : 1);
    return this;
  }

  /** A round bar bent through these points, e.g. a handle or a cable ring. */
  bar(points: V3[], r: number, sides = 8, closed = false): this {
    const around = this.light ? Math.min(sides, 5) : sides;
    const n = points.length;
    const dir = (i: number): V3 => {
      const [a, b] = closed ? [points[(i + n - 1) % n], points[(i + 1) % n]] : [points[Math.max(0, i - 1)], points[Math.min(n - 1, i + 1)]];
      const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const l = Math.hypot(...d) || 1;
      return [d[0] / l, d[1] / l, d[2] / l];
    };
    // Start from the direction the bends share, so flat loops and handles never twist.
    let up: V3 = [0, 0, 0];
    for (let i = 1; i + 1 < n; i++) {
      const [a, b, c] = [points[0], points[i], points[i + 1]];
      const [d, e]: V3[] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]];
      up = [up[0] + d[1] * e[2] - d[2] * e[1], up[1] + d[2] * e[0] - d[0] * e[2], up[2] + d[0] * e[1] - d[1] * e[0]];
    }
    if (Math.hypot(...up) < 1e-3) up = Math.abs(dir(0)[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const first = this.corners;
    const count = closed ? n + 1 : n;
    for (let k = 0; k < count; k++) {
      const t = dir(k % n);
      const k2 = up[0] * t[0] + up[1] * t[1] + up[2] * t[2];
      const u: V3 = [up[0] - t[0] * k2, up[1] - t[1] * k2, up[2] - t[2] * k2];
      const l = Math.hypot(...u) || 1;
      up = [u[0] / l, u[1] / l, u[2] / l];
      const v: V3 = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]];
      for (let i = 0; i <= around; i++) {
        const a = (i / around) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const m: V3 = [up[0] * c + v[0] * s, up[1] * c + v[1] * s, up[2] * c + v[2] * s];
        const p = points[k % n];
        this.vertex([p[0] + m[0] * r, p[1] + m[1] * r, p[2] + m[2] * r], m);
      }
    }
    for (let k = 0; k + 1 < count; k++) for (let i = 0; i < around; i++) {
      const [a, b] = [first + k * (around + 1) + i, first + (k + 1) * (around + 1) + i];
      this.tri(a, a + 1, b + 1); this.tri(a, b + 1, b);
    }
    return this;
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
    g.setAttribute('aCol', new BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setAttribute('aMat', new BufferAttribute(new Uint8Array(this.mat), 4));
    g.setAttribute('aObj', new BufferAttribute(new Float32Array(this.obj), 1));
    g.setIndex(new BufferAttribute(this.corners > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    return g;
  }
}
