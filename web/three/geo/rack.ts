// The racks themselves: posts, rails with square holes, roofs, plinths, wall brackets and shelves.
import { RACK_UNIT } from '../../../shared/make.ts';
import { fitTape, type Measure, type Rect } from '../../draw/faces.ts';
import { BEAM_BACK, ENTRY, unitY, type Board, type RackSpot } from '../layout.ts';
import { STEEL } from '../palette.ts';
import type { V3 } from '../vec.ts';
import { stick } from './device.ts';
import type { Parts } from './parts.ts';
import type { Solid } from './solid.ts';

const POST = 36;
const DEEP = 40;
/** The mounting flange, measured from the middle of the rack: from half - 15.3 to half + 20.7. */
const FLANGE = { from: -15.3, to: 20.7 };
const HOLE = 9.5;
const HOLES = [6.35, 22.225, 38.1];

/** With the lights off the frame steps back, so the equipment and the cables in it stand out. */
const FAINT = 0.42;
const block = (s: Solid, a: V3, b: V3, bevel = 1.6, lines = 0.5): Solid =>
  s.box([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])], { bevel, lines: lines * FAINT });

/** One mounting rail with three square holes per unit, and unit numbers down its outer edge. `dir` is the way it faces. */
function rail(out: Parts, r: RackSpot, side: 1 | -1, z: number, dir: 1 | -1, numbers: boolean): void {
  const s = out.solid.from([r.x, 0, z], dir).coat(STEEL.rail);
  const mine = (side * dir) as 1 | -1; // which side it is on as seen from the way it faces
  const [a, b] = [mine * (r.half + FLANGE.from), mine * (r.half + FLANGE.to)];
  const [x0, x1] = [Math.min(a, b), Math.max(a, b)];
  const [y0, y1] = [r.base, r.base + r.rack.units * RACK_UNIT];
  const middle = mine * (r.half - 8.8);
  const holes: Rect[] = [];
  for (let u = 1; u <= r.rack.units; u++) for (const h of HOLES) {
    const y = unitY(r, u) + h;
    holes.push({ x0: middle - HOLE / 2, y0: y - HOLE / 2, x1: middle + HOLE / 2, y1: y + HOLE / 2 });
  }
  s.sheet({ x0, y0, x1, y1 }, 0, 1, holes).sheet({ x0, y0, x1, y1 }, -2, -1, holes);
  for (const h of holes) s.well(h, 0, -2, { deep: 0.5, back: false });
  // The rail folds back along its outer edge, which gives it an edge that catches the light.
  block(s, [b, y0, -28], [b - mine * 2, y1, 0], 0.5, 0);
  s.edge([a, y0, 0], [a, y1, 0], 0.16);
  if (!numbers) return;
  out.ink.from([r.x, 0, z], dir);
  const at = mine * (r.half + 10.4);
  for (let u = 1; u <= r.rack.units; u++) {
    out.ink.write({ text: String(u), style: 'number', size: 8.4, color: '#dfe6e3', align: 'center', faint: 0.92 }, at, unitY(r, u) + RACK_UNIT / 2, 0.12);
    if (u > 1) s.coat({ ...STEEL.tape, color: '#7d8986', glass: 0 }).sheet({ x0: at - 4, y0: unitY(r, u) - 0.3, x1: at + 4, y1: unitY(r, u) + 0.3 }, 0.1);
  }
  s.coat(STEEL.rail);
}

/** The rack's name on a big strip of tape. */
function nameTape(out: Parts, r: RackSpot, measure: Measure, y0: number, y1: number, z: number): void {
  const tape = fitTape(r.rack.name, { x0: -r.half + 6, y0: y0 + 5, x1: r.half - 6, y1: y1 - 5 }, measure, { most: 34, least: 4, at: 'middle' });
  if (!tape) return;
  // Words this large need more white either side than the small tapes on equipment.
  const more = Math.min(tape.size * 0.32, r.half - 4 - (tape.rect.x1 - tape.rect.x0) / 2);
  out.solid.from([r.x, 0, z]); out.ink.from([r.x, 0, z]);
  stick(out, { ...tape, rect: { ...tape.rect, x0: tape.rect.x0 - more, x1: tape.rect.x1 + more } }, 0);
}

/** A roof or floor panel with a brush-lined slot at each side for cables. */
function lid(s: Solid, r: RackSpot, y0: number, y1: number): void {
  const [x, z0, z1] = [r.outer - POST, r.back + BEAM_BACK - r.z, -DEEP];
  s.from([r.x, 0, r.z]).coat(STEEL.rack);
  const entry = { from: Math.max(ENTRY.z0, z0 + 20), to: ENTRY.z1 };
  if (entry.to - entry.from < 40) { block(s, [-x, y0, z0], [x, y1, z1], 0.8, 0.4); return; }
  const [a, b] = [r.half + ENTRY.from, Math.min(x - 2, r.half + ENTRY.to)];
  block(s, [-a, y0, z0], [a, y1, z1], 0.6, 0.25);
  for (const k of [-1, 1]) {
    block(s, [k * b, y0, z0], [k * x, y1, z1], 0.6, 0);
    block(s, [k * a, y0, z0], [k * b, y1, entry.from], 0.6, 0);
    block(s, [k * a, y0, entry.to], [k * b, y1, z1], 0.6, 0);
    s.edge([k * a, y1, entry.from], [k * a, y1, entry.to], 0.4).edge([k * b, y1, entry.from], [k * b, y1, entry.to], 0.4);
  }
}

function cabinet(out: Parts, r: RackSpot, measure: Measure): void {
  const s = out.solid;
  const floor = r.rack.kind === 'floor';
  const [w, back, over, foot] = [r.outer, r.back - r.z, 46, floor ? 30 : 0];
  s.from([r.x, 0, r.z]).coat(STEEL.rack);
  const top = r.top - over;
  const low = r.bottom + foot;
  for (const side of [-1, 1]) {
    for (const [z0, z1] of [[-DEEP, 0], [back, back + DEEP]]) block(s, [side * w, low, z0], [side * (w - POST), r.top, z1], 2.4, 0.9);
    // Rails running front to back tie the posts together.
    const [zf, zb] = [-DEEP + 1, back + DEEP - 1];
    block(s, [side * (w - 3), top, zf], [side * (w - POST + 3), r.top - 2, zb], 1.6, 0.6);
    block(s, [side * (w - 3), low, zf], [side * (w - POST + 3), r.base - 4, zb], 1.6, 0.6);
    if (floor) {
      const tall = top - r.base;
      for (let i = 1; i <= Math.max(1, Math.round(tall / 480)); i++) {
        const y = r.base + (tall * i) / (Math.max(1, Math.round(tall / 480)) + 1);
        block(s, [side * (w - 6), y - 17, zf], [side * (w - 14), y + 17, zb], 1.4, 0.45);
      }
    } else {
      // Side panels face inwards only: from outside you look straight through the near one at the gear.
      const x = side * (w - 5);
      const [y0, y1] = [r.base - 6, top + 2];
      const [near, far] = side < 0 ? [-DEEP, back + DEEP] : [back + DEEP, -DEEP];
      s.quad([x, y0, near], [x, y0, far], [x, y1, far], [x, y1, near], [-side, 0, 0], [0, 0, Math.abs(near - far), y1 - y0]);
    }
  }
  const inner = w - POST + 1;
  for (const [z0, z1] of [[-DEEP, 0], [back, back + DEEP]]) {
    // The beam at the back is slim, which leaves a way through for cables above the gear.
    block(s, [-inner, z1 ? r.top - 18 : top, z0], [inner, r.top, z1 && back + BEAM_BACK], 2.4, 0.9);
    block(s, [-inner, low, z0], [inner, r.base, z1], 2.4, 0.9);
  }
  lid(s, r, r.top - 9, r.top - 3);
  lid(s, r, low + 2, low + 8);
  if (floor) for (const x of [-w + 34, w - 34]) for (const z of [-34, back + 34]) {
    s.from([r.x, 0, r.z]).coat({ ...STEEL.hole, color: '#101314', rough: 0.6, glass: 0.4 }).bar([[x, 0, z], [x, 9, z]], 25, 20).coat(STEEL.zinc).bar([[x, 6, z], [x, foot + 2, z]], 8, 14);
    s.coat({ ...STEEL.hole, color: '#15191a', rough: 0.6, glass: 0 });
    const c = s.vertex([x, 9, z], [0, 1, 0]);
    const first = s.corners;
    for (let i = 0; i < 20; i++) s.vertex([x + Math.sin((i / 20) * Math.PI * 2) * 25, 9, z + Math.cos((i / 20) * Math.PI * 2) * 25], [0, 1, 0]);
    for (let i = 0; i < 20; i++) s.tri(c, first + i, first + ((i + 1) % 20));
  }
  for (const side of [-1, 1] as const) {
    rail(out, r, side, r.z, 1, true);
    rail(out, r, side, r.back + 62, -1, true);
  }
  nameTape(out, r, measure, low, r.base - 1, r.z);
}

/** Two posts on a wide foot, open on every side. */
function openFrame(out: Parts, r: RackSpot, measure: Measure): void {
  const s = out.solid;
  const deep = 76;
  s.from([r.x, 0, r.z]).coat(STEEL.rack);
  for (const side of [-1, 1]) {
    const [a, b] = [side * (r.half + FLANGE.to), side * (r.half + FLANGE.to - 4)];
    block(s, [a, 6, -deep], [b, r.top, -1], 0.8, 0.9);
    block(s, [side * (r.half + FLANGE.from), 6, -deep], [a, r.top, -deep + 3], 0.6, 0.3);
    // The foot, bolted to the floor front and back.
    block(s, [side * (r.half - 30), 0, -deep - 170], [side * (r.half + 52), 7, 130], 1.4, 0.7);
    block(s, [a, 6, -deep - 168], [side * (r.half + FLANGE.to + 4), 74, 126], 1.4, 0.7);
    s.coat(STEEL.zinc);
    for (const z of [-deep - 140, 96]) block(s, [side * (r.half + 38) - 7, 7, z - 7], [side * (r.half + 38) + 7, 11.5, z + 7], 2, 0);
    s.coat(STEEL.rack);
  }
  block(s, [-(r.half + FLANGE.to), r.top - 36, -deep], [r.half + FLANGE.to, r.top, -deep + 5], 0.8, 0.8);
  block(s, [-(r.half + FLANGE.to), r.top - 5, -deep], [r.half + FLANGE.to, r.top, 0], 0.8, 0.8);
  block(s, [-(r.half + FLANGE.to), 7, -6], [r.half + FLANGE.to, r.base - 2, -1], 0.8, 0.8);
  for (const side of [-1, 1] as const) { rail(out, r, side, r.z, 1, true); rail(out, r, side, r.z - deep + 3, -1, false); }
  nameTape(out, r, measure, 9, r.base - 4, r.z - 1);
}

/** Boards on brackets, for homes and offices with no rack at all. */
function shelves(out: Parts, r: RackSpot, boards: Board[], measure: Measure): void {
  const s = out.solid;
  const mine = boards.filter((b) => b.rackId === r.rack.id);
  const highest = Math.max(r.base, ...mine.map((b) => b.y));
  s.from([0, 0, 0]);
  for (const b of mine) {
    const y = b.box.min[1];
    s.coat(STEEL.timber).box(b.box.min, b.box.max, { bevel: Math.min(1.4, (b.y - y) / 4), lines: 0.8 });
    for (const x of [b.from + Math.min(70, (b.to - b.from) * 0.18), b.to - Math.min(70, (b.to - b.from) * 0.18)]) {
      s.coat(STEEL.rack).box([x - 2, y - 42, 1], [x + 2, y, 14], { bevel: 0.5, lines: 0.3 });
      s.quad([x + 2, y - 38, 2], [x + 2, y - 1, 2], [x + 2, y - 1, 2], [x + 2, y - 1, r.z * 0.72], [1, 0, 0]).quad([x - 2, y - 1, r.z * 0.72], [x - 2, y - 1, 2], [x - 2, y - 1, 2], [x - 2, y - 38, 2], [-1, 0, 0]);
      s.box([x - 9, y - 2.4, 2], [x + 9, y, r.z * 0.74], { bevel: 0.4 });
    }
  }
  if (mine.length > 1) for (const x of [r.x - r.outer + 70, r.x + r.outer - 70]) s.coat(STEEL.rack).box([x - 12, r.bottom - 60, 0], [x + 12, highest + 40, 9], { bevel: 1, lines: 0.4 });
  // The name hangs from the front edge of the lowest board on a strip of black steel, like a price rail.
  const lowest = mine[0];
  if (!lowest) return;
  const y1 = lowest.y - 15;
  s.from([r.x, 0, r.z]).coat(STEEL.rack).box([-r.outer + 4, y1 - 44, -3], [r.outer - 4, y1, 0.6], { bevel: 0.5, lines: 0.4 });
  nameTape(out, r, measure, y1 - 45, y1 + 1, r.z + 0.6);
}

/** Steel trays for small gear standing in a rack that has no shelf on record. */
function trays(out: Parts, r: RackSpot, boards: Board[]): void {
  const s = out.solid.from([0, 0, 0]).coat(STEEL.rail);
  for (const b of boards) if (b.rackId === r.rack.id) {
    s.box(b.box.min, b.box.max, { bevel: 0.4, lines: 0.5 }).box([b.from, b.y, r.z - 1.6], [b.to, b.y + 10, r.z + 0.6], { bevel: 0.6, lines: 0.7 });
  }
}

export function addRack(out: Parts, r: RackSpot, boards: Board[], object: number, measure: Measure): void {
  out.solid.of(object); out.ink.of(object);
  if (r.rack.kind === 'shelf') { shelves(out, r, boards, measure); return; }
  if (r.rack.kind === 'open') openFrame(out, r, measure); else cabinet(out, r, measure);
  trays(out, r, boards);
}
