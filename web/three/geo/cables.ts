// Draws every cable along its route: a round jacket, moulded plugs, straps round the bundles, and small white flags with the
// words written on each cable, which only unfold once you are close enough to read them.
import { BufferAttribute, BufferGeometry } from 'three';
import { paintOf } from '../../../shared/words.ts';
import { heading, thin } from '../curve.ts';
import { FLAG, FlagRoom, type Flag } from '../flags.ts';
import { TAPE_INK, STEEL } from '../palette.ts';
import { FADE, type Route, type Routes, type Strap } from '../route.ts';
import { add, cross, distance, dot, emptyBox, mul, smooth, sub, unit, type Box, type V3 } from '../vec.ts';
import type { Parts, Shape } from './parts.ts';
import { PATTERN, bytes, type Solid } from './solid.ts';

/** How far a jacket reaches back inside its plug. */
const TUCK = 3;
/** How round cables are from far away, and how far they may stray from their line, in millimetres. */
const LIGHT = { sides: 8, slack: 0.2 };

/** What it takes to draw a jacket: `ends` says which ends have a plug on them, and the others fade away. */
export type Jacket = Pick<Route, 'line' | 'thick' | 'length'> & { cable: { id: string; color: string | null }; ends: [unknown, unknown] };

/** All the pieces of cable in one spot: where they are, and which stretch of the mesh's triangles draws them. */
export type Patch = { box: Box; start: number; count: number };
/** How big those spots are, across and up. */
const SPOT = 70;

/** One long tube per cable, all in one mesh. `uv` holds millimetres along the cable, and how much of it shows. */
export function tubes(routes: Jacket[], objectOf: (cableId: string) => number, sides: number): { mesh: BufferGeometry; patches: Patch[] } {
  const ring = sides + 1;
  const total = routes.reduce((s, r) => s + r.line.length, 0);
  const pieces = routes.reduce((s, r) => s + r.line.length - 1, 0);
  const n = total * ring;
  const [pos, nor, uv, obj] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 2), new Float32Array(n)];
  const [col, mat] = [new Uint8Array(n * 4), new Uint8Array(n * 4)];
  const index = new Uint32Array(pieces * sides * 6);
  const [cos, sin] = [Math.cos, Math.sin].map((f) => Float64Array.from({ length: ring }, (_, i) => f((i / sides) * Math.PI * 2)));
  const spots = new Map<number, { box: Box; pieces: number[] }>();
  let v = 0;
  for (const r of routes) {
    const { line, thick, length, ends } = r;
    const object = objectOf(r.cable.id);
    const [cr, cg, cb] = bytes(paintOf(r.cable.color).toLowerCase());
    const half = thick / 2;
    const look = r.cable.color === null ? PATTERN.rings : PATTERN.plain;
    const last = line.length - 1;
    let along = 0;
    let up: V3 | null = null;
    for (let i = 0; i <= last; i++) {
      if (i) along += distance(line[i - 1], line[i]);
      const way = heading(line, i);
      // Carry the same side round every bend, so the tube never twists.
      const side: V3 = up ?? (Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
      up = unit(sub(side, mul(way, dot(side, way))));
      const over = cross(way, up);
      let p = line[i];
      if (i === 0 && ends[0]) p = sub(p, mul(way, TUCK));
      if (i === last && ends[1]) p = add(p, mul(way, TUCK));
      const shown = Math.min(ends[0] ? 1 : smooth(0, FADE, along), ends[1] ? 1 : smooth(0, FADE, length - along));
      // A big site has over half a million of these corners, so they are written straight in, with nothing made along the way.
      for (let k = 0; k < ring; k++, v++) {
        const [at, by] = [v * 3, v * 4];
        for (let e = 0; e < 3; e++) { const m = up[e] * cos[k] + over[e] * sin[k]; nor[at + e] = m; pos[at + e] = p[e] + m * half; }
        uv[v * 2] = along; uv[v * 2 + 1] = shown;
        col[by] = cr; col[by + 1] = cg; col[by + 2] = cb; col[by + 3] = 255;
        mat[by] = 96; mat[by + 2] = look; mat[by + 3] = 255;
        obj[v] = object;
      }
      if (i === last) break;
      const q = line[i + 1];
      const key = Math.floor((p[0] + q[0]) / 2 / SPOT) * 1000 + Math.floor((p[1] + q[1]) / 2 / SPOT);
      let spot = spots.get(key);
      if (!spot) { spot = { box: emptyBox(), pieces: [] }; spots.set(key, spot); }
      spot.pieces.push(v - ring);
      const { min, max } = spot.box;
      for (let e = 0; e < 3; e++) { min[e] = Math.min(min[e], p[e] - half - TUCK, q[e] - half - TUCK); max[e] = Math.max(max[e], p[e] + half + TUCK, q[e] + half + TUCK); }
    }
  }
  // Column by column, each from the floor up, so what is in view is only a few stretches of the list.
  let t = 0;
  const patches = [...spots].sort((a, b) => a[0] - b[0]).map(([, { box, pieces }]): Patch => {
    const start = t;
    for (const first of pieces) for (let a = first; a < first + sides; a++, t += 6) {
      index[t] = index[t + 3] = a; index[t + 1] = a + 1; index[t + 2] = index[t + 4] = a + 1 + ring; index[t + 5] = a + ring;
    }
    return { box, start, count: t - start };
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('aCol', new BufferAttribute(col, 4, true));
  g.setAttribute('aMat', new BufferAttribute(mat, 4));
  g.setAttribute('aObj', new BufferAttribute(obj, 1));
  g.setIndex(new BufferAttribute(index, 1));
  g.addGroup(0, index.length, 0);
  return { mesh: g, patches };
}

/** Has only the patches that can be seen drawn. Stretches that follow on from each other are drawn in one go. */
export function drawOnly(mesh: BufferGeometry, patches: Patch[], sees: (b: Box) => boolean): void {
  mesh.clearGroups();
  for (const { box, start, count } of patches) {
    if (!sees(box)) continue;
    const before = mesh.groups[mesh.groups.length - 1];
    if (before && before.start + before.count === start) before.count += count; else mesh.addGroup(start, count, 0);
  }
}

/** A soft black strap round a bundle. */
function strap(s: Solid, { at, axis, half }: Strap): void {
  const [i, k] = [0, 1, 2].filter((n) => n !== axis);
  const [w, h] = [half[0] + 0.9, half[1] + 0.9];
  const corner = Math.min(w, h, 5);
  const outline: { a: number; b: number; na: number; nb: number }[] = [];
  for (let q = 0; q < 4; q++) for (let j = 0; j <= 4; j++) {
    const turn = ((q + j / 4) * Math.PI) / 2;
    const [c, d] = [Math.cos(turn), Math.sin(turn)];
    outline.push({ a: (q === 0 || q === 3 ? 1 : -1) * (w - corner) + c * corner, b: (q < 2 ? 1 : -1) * (h - corner) + d * corner, na: c, nb: d });
  }
  // Whichever way round the axes come, the outside has to face out.
  const flip = axis === 1;
  const put = (level: number, pull: number, tilt: number): number => {
    const first = s.corners;
    for (const o of outline) {
      const p: V3 = [...at];
      const n: V3 = [0, 0, 0];
      p[axis] += level; p[i] += o.a - o.na * pull; p[k] += o.b - o.nb * pull;
      n[axis] = tilt; n[i] = o.na; n[k] = o.nb;
      s.vertex(p, unit(n));
    }
    return first;
  };
  const rings = [put(-6, 1.4, -1), put(-5.6, 0, -0.4), put(5.6, 0, 0.4), put(6, 1.4, 1)];
  for (let r = 0; r + 1 < rings.length; r++) for (let j = 0; j < outline.length; j++) {
    const [a, b] = [rings[r] + j, rings[r] + ((j + 1) % outline.length)];
    const [c, d] = [rings[r + 1] + j, rings[r + 1] + ((j + 1) % outline.length)];
    if (flip) { s.tri(a, d, b); s.tri(a, c, d); } else { s.tri(a, b, d); s.tri(a, d, c); }
  }
}

/** A white flag with the cable's label, a little way out from each plug. */
function flags(out: Parts, room: FlagRoom, r: Route, object: number): Flag[] {
  const text = r.cable.label.trim();
  if (!text) return [];
  const wide = out.ink.width(text, 'tape') * FLAG.size + 2.8;
  // A lead this short has room for one, anywhere along it. On a longer one each end keeps to its own half, so they never meet.
  const short = r.length < 240;
  return r.ends.flatMap((e, i) => {
    if (!e || (short && i)) return [];
    const at = room.place(r.line, i === 1, { out: e.port.out, thick: r.thick, wide, from: 14, to: short ? r.length - 14 : r.length / 2 });
    out.repeat('flag', { at, turn: e.port.out, sx: wide, sy: FLAG.tall, object });
    out.ink.of(object).from(at, e.port.out).write({ text, style: 'tape', size: FLAG.size, color: TAPE_INK, align: 'center', flag: true }, 0, 0, 0.6);
    return [{ cableId: r.cable.id, at, wide, out: e.port.out }];
  });
}

/** The jackets, close up in patches, and the simplest shape there is for the shadows they throw on the wall and floor. */
export type Cables = Shape & { patches: Patch[]; shade: BufferGeometry; flags: Flag[] };
/** Adds the plugs, straps and flags to the parts being collected, and returns the jackets as meshes of their own. */
export function addCables(out: Parts, routes: Routes, objectOf: (cableId: string) => number, sides: number): Cables | null {
  if (!routes.list.length) return null;
  const room = new FlagRoom(routes.list);
  const hung: Flag[] = [];
  for (const r of routes.list) {
    const object = objectOf(r.cable.id);
    const tint = paintOf(r.cable.color).toLowerCase();
    r.ends.forEach((e, i) => {
      if (e) out.repeat(`plug:${e.plug}`, { at: e.port.at, turn: e.port.out, flip: e.port.jack.flip, object, tint, end: i as 0 | 1 });
    });
    hung.push(...flags(out, room, r, object));
  }
  out.solid.from([0, 0, 0]).coat({ ...STEEL.plastic, color: '#17191a', rough: 0.85, glass: 0.3 });
  // A strap greys out with the bundle it holds.
  for (const s of routes.straps) strap(out.solid.of(objectOf(s.ids[0])), s);
  const light = routes.list.map((r) => ({ ...r, line: thin(r.line, LIGHT.slack) }));
  const { mesh: near, patches } = tubes(routes.list, objectOf, sides);
  return { near, patches, far: tubes(light, objectOf, LIGHT.sides).mesh, shade: tubes(light, objectOf, 3).mesh, flags: hung };
}
