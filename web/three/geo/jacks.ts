// The sockets. Each kind is modelled once, facing +z with its middle at the origin and its clip at the bottom, then repeated.
import type { PortKind } from '../../../shared/schema.ts';
import { PORT_SIZE } from '../../../shared/faceplate.ts';
import type { Rect } from '../../draw/faces.ts';
import { STEEL } from '../palette.ts';
import type { V3 } from '../vec.ts';
import { Solid } from './solid.ts';

const rect = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x0, y0, x1, y1 });
const cell = (k: PortKind): Rect => rect(-PORT_SIZE[k].w / 2, -PORT_SIZE[k].h / 2, PORT_SIZE[k].w / 2, PORT_SIZE[k].h / 2);

/** The front of a socket's plastic body: softened edges, and sides deep enough that you never see past them. */
const cellFrame = (s: Solid, c: Rect, z: number, holes: Rect[]): Solid =>
  s.box([c.x0, c.y0, z - 1.6], [c.x1, c.y1, z], { bevel: 0.22, skip: ['front', 'back'] }).sheet(rect(c.x0 + 0.22, c.y0 + 0.22, c.x1 - 0.22, c.y1 - 0.22), z, 1, holes);

/** Eight-pin and phone sockets: a stepped opening for the clip and springy gold contacts along the far side. */
function clipJack(s: Solid, k: 'rj45' | 'console' | 'rj11'): void {
  const c = cell(k);
  const small = k === 'rj11';
  const [w, top, floor] = small ? [3.9, 3.5, -2.1] : [5.95, 4.5, -2.5];
  const [stepW, stepY] = small ? [2.1, -3] : [3.3, -3.7];
  const [clipW, clipY] = small ? [1.2, -3.9] : [1.8, -4.8];
  const holes = [rect(-w, floor, w, top), rect(-stepW, stepY, stepW, floor), rect(-clipW, clipY, clipW, stepY)];
  s.coat(k === 'console' ? { ...STEEL.plastic, color: '#3f7fa8' } : STEEL.plastic);
  cellFrame(s, c, 0, holes);
  // The rim is chamfered, which is what makes the opening read as a socket from across the room.
  const outline: [number, number][] = [[-w, floor], [-stepW, floor], [-stepW, stepY], [-clipW, stepY], [-clipW, clipY], [clipW, clipY], [clipW, stepY], [stepW, stepY], [stepW, floor], [w, floor], [w, top], [-w, top]];
  s.coat({ ...STEEL.plastic, color: '#1c2022' }).shaft(outline, 0, -11.5, holes, 0.1);
  const [pins, pitch] = small ? [4, 1.02] : [8, 1.02];
  s.coat({ ...STEEL.gold, glass: 0 });
  for (let i = 0; i < pins; i++) {
    const x = (i - (pins - 1) / 2) * pitch;
    const [a, b]: V3[] = [[x, top - 0.12, -1.1], [x, top - (small ? 1.9 : 2.7), -7.6]];
    const n: V3 = [0, -0.42, 0.91];
    s.quad([x - 0.27, b[1], b[2]], [x + 0.27, b[1], b[2]], [x + 0.27, a[1], a[2]], [x - 0.27, a[1], a[2]], n, [0, 0, 1, 1], 0.72);
  }
  s.outline(rect(-w, floor, w, top), 0.1, 0.75).outline(rect(-stepW, stepY, stepW, floor), 0.1, 0.45);
}

/** Metal cages for slide-in modules. */
function cage(s: Solid, k: 'sfp' | 'qsfp'): void {
  const c = cell(k);
  const open = rect(c.x0 + 0.75, c.y0 + 0.75, c.x1 - 0.75, c.y1 - 0.75);
  s.coat({ ...STEEL.zinc, rough: 0.34 }).box([c.x0, c.y0, -3], [c.x1, c.y1, 0.9], { bevel: 0.35, skip: ['front', 'back'] }).sheet(rect(c.x0 + 0.35, c.y0 + 0.35, c.x1 - 0.35, c.y1 - 0.35), 0.9, 1, [open]);
  s.coat({ ...STEEL.zinc, color: '#8f9694', rough: 0.5 }).well(open, 0.9, -17, { deep: 0.06 });
  // Small springs round the mouth.
  s.coat({ ...STEEL.zinc, color: '#d3d8d6' });
  for (let i = 0; i < 5; i++) {
    const x = c.x0 + ((i + 0.75) / 5.5) * (c.x1 - c.x0);
    s.box([x - 0.7, c.y1 - 0.75, 0.2], [x + 0.7, c.y1 + 0.25, 1.3], { bevel: 0.2 }).box([x - 0.7, c.y0 - 0.25, 0.2], [x + 0.7, c.y0 + 0.75, 1.3], { bevel: 0.2 });
  }
  s.coat({ ...STEEL.gold, glass: 0 }).quad([open.x0 + 1.4, -0.9, -9], [open.x1 - 1.4, -0.9, -9], [open.x1 - 1.4, -0.1, -9], [open.x0 + 1.4, -0.1, -9], [0, 0, 1], [0, 0, 1, 1], 0.3);
  s.outline(open, 1, 0.75);
}

function fibre(s: Solid): void {
  const c = cell('fiber');
  const holes = [-1, 1].map((k) => rect(k * 3.1 - 2.35, -2.6, k * 3.1 + 2.35, 2.6));
  s.coat({ ...STEEL.plastic, color: '#2b6fb4', rough: 0.36 }).box([c.x0, c.y0, -2], [c.x1, c.y1, 2.2], { bevel: 0.5, skip: ['front', 'back'] }).sheet(rect(c.x0 + 0.5, c.y0 + 0.5, c.x1 - 0.5, c.y1 - 0.5), 2.2, 1, holes);
  s.coat({ ...STEEL.plastic, color: '#17395c' });
  for (const h of holes) {
    s.well(h, 2.2, -9, { deep: 0.12 }).outline(h, 2.3, 0.7);
    const x = (h.x0 + h.x1) / 2;
    s.coat({ ...STEEL.plastic, color: '#e9edeb', rough: 0.3 }).from([x, 0, 0]).loft([{ z: -9, w: 2.3, h: 2.3 }, { z: -4, w: 2.3, h: 2.3 }], 10, { end: true }).from([0, 0, 0]).coat({ ...STEEL.plastic, color: '#17395c' });
  }
}

function coax(s: Solid): void {
  s.coat(STEEL.zinc).loft([{ z: -0.5, w: 13.6, h: 13.6, square: 2.6 }, { z: 2.4, w: 13.6, h: 13.6, square: 2.6 }, { z: 2.4, w: 9.4, h: 9.4 }], 6, {});
  const thread = Array.from({ length: 13 }, (_, i) => ({ z: 2.4 + i * 0.65, w: i % 2 ? 9.5 : 8.7, h: i % 2 ? 9.5 : 8.7 }));
  s.coat({ ...STEEL.zinc, color: '#d2b878' }).loft([...thread, { z: 10.4, w: 8.6, h: 8.6 }, { z: 10.4, w: 6.6, h: 6.6 }], 16);
  s.coat({ ...STEEL.nylon, color: '#e6e2d4' }).loft([{ z: 9.4, w: 6.8, h: 6.8, open: 0.5 }, { z: 9.4, w: 1.8, h: 1.8, open: 0.4 }, { z: 6, w: 1.6, h: 1.6, open: 0 }], 14);
  s.outline(rect(-4.6, -4.6, 4.6, 4.6), 10.4, 0.5);
}

function usb(s: Solid): void {
  const c = cell('usb');
  const open = rect(c.x0 + 0.5, c.y0 + 0.5, c.x1 - 0.5, c.y1 - 0.5);
  s.coat(STEEL.zinc).box([c.x0, c.y0, -2], [c.x1, c.y1, 0.6], { bevel: 0.25, skip: ['front', 'back'] }).sheet(rect(c.x0 + 0.25, c.y0 + 0.25, c.x1 - 0.25, c.y1 - 0.25), 0.6, 1, [open]);
  s.coat({ ...STEEL.zinc, color: '#6e7674' }).well(open, 0.6, -9, { deep: 0.08 });
  s.coat({ ...STEEL.plastic, color: '#1f5fa8' }).box([c.x0 + 1.1, 0.15, -9], [c.x1 - 1.1, 1.75, -0.6], { bevel: 0.2, skip: ['back'] });
  s.outline(open, 0.7, 0.6);
}

/** Power outlets and inlets, the kind on the back of servers. */
function power(s: Solid, k: 'outlet' | 'inlet'): void {
  const c = cell(k);
  const [x, y, cut] = k === 'outlet' ? [11.6, 7.7, 3.4] : [12.2, 8.3, 3.6];
  const shape = (w: number, h: number, q: number): [number, number][] => [[-w, -h], [w, -h], [w, h - q], [w - q, h], [-w + q, h], [-w, h - q]];
  if (k === 'inlet') {
    const open = rect(-x, -y, x, y);
    cellFrame(s.coat(STEEL.plastic), c, 0, [open]).shaft(shape(x, y, cut), 0, -13, [open], 0.16);
    s.coat({ ...STEEL.plastic, color: '#15181a' }).quad([-x, y - cut, 0], [-x + cut, y, 0], [-x, y, 0], [-x, y, 0], [0, 0, 1]).quad([x, y - cut, 0], [x, y, 0], [x - cut, y, 0], [x - cut, y, 0], [0, 0, 1]);
    s.coat(STEEL.zinc);
    for (const [px, py] of [[-5, -1.6], [5, -1.6], [0, 2.4]]) s.box([px - 1, py - 2.2, -13], [px + 1, py + 2.2, -2], { bevel: 0.25, skip: ['back'] });
    s.outline(open, 0.1, 0.6);
    return;
  }
  cellFrame(s.coat(STEEL.plastic), c, 0, []);
  const slots = [rect(-6, -3.8, -4, 1), rect(4, -3.8, 6, 1), rect(-1, 0.8, 1, 5.2)];
  s.coat({ ...STEEL.plastic, color: '#1f2426' }).roundBox(rect(-x, -y, x, y), -1, 1.4, { radius: 2.6, bevel: 0.5, back: false, front: slots, lines: 0.6 });
  for (const q of slots) s.coat(STEEL.hole).well(q, 1.4, -7, { deep: 0.05 }).outline(q, 1.5, 0.4);
}

/** A small round socket for a plug pack, with the pin down its middle. */
function plugPack(s: Solid): void {
  // Square right into its corners, or the inside of the case would show there.
  const plate = { w: 9, h: 9, square: 40 };
  s.coat(STEEL.plastic).loft([{ z: -1.6, ...plate }, { z: 0.4, ...plate }, { z: 0.6, w: 8.6, h: 8.6, square: 40 }, { z: 0.6, w: 6.4, h: 6.4, open: 0.8 }, { z: 0.2, w: 6, h: 6, open: 0.6 }, { z: -8, w: 5.8, h: 5.8, open: 0.1 }], 16, { end: true });
  s.coat(STEEL.zinc).loft([{ z: -8, w: 2, h: 2, open: 0.3 }, { z: -1.2, w: 2, h: 2, open: 0.7 }], 8, { end: true });
  s.outline(rect(-3.1, -3.1, 3.1, 3.1), 0.7, 0.5);
}

/** The punched-down back of a patch panel jack: a white block with a cap, where the building's cables arrive. Reaches forward to the panel. */
export function punchedBack(s: Solid): void {
  s.coat(STEEL.plastic).box([-7, -7.6, -31], [7, 7.6, 0], { bevel: 0.5, skip: ['back', 'front'] });
  s.coat({ ...STEEL.plastic, color: '#e8ecea', rough: 0.45 }).box([-7.2, -8, 0], [7.2, 8, 11], { bevel: 0.7, lines: 0.4 });
  s.coat({ ...STEEL.plastic, color: '#cdd4d1', rough: 0.4 }).box([-6, -6.6, 11], [6, 6.6, 15.5], { bevel: 1, skip: ['back'] });
  for (let i = 0; i < 4; i++) for (const side of [-1, 1]) s.coat({ ...STEEL.plastic, color: ['#e8711a', '#2e9b57', '#2563c9', '#7b5537'][i] }).box([side * 7 - 0.5, -5.4 + i * 3, 0.5], [side * 7 + 0.5, -3.9 + i * 3, 8], { bevel: 0.2 });
}

const MODELS: Record<PortKind, (s: Solid) => void> = {
  rj45: (s) => clipJack(s, 'rj45'), console: (s) => clipJack(s, 'console'), rj11: (s) => clipJack(s, 'rj11'),
  sfp: (s) => cage(s, 'sfp'), qsfp: (s) => cage(s, 'qsfp'), fiber: fibre, coax, usb, outlet: (s) => power(s, 'outlet'), inlet: (s) => power(s, 'inlet'), dc: plugPack,
};
/** Adds a socket to `s`. */
export const jackModel = (s: Solid, k: PortKind): void => MODELS[k](s);
