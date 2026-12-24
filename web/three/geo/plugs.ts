// What goes into the sockets: moulded plugs, slide-in modules and power leads. Modelled facing out of the jack, with z = 0 at
// its mouth, the clip at the bottom, and the cable starting `reach` millimetres out.
import type { KnownKind } from '../../../shared/joins.ts';
import type { PortKind } from '../../../shared/schema.ts';
import { STEEL } from '../palette.ts';
import { Solid } from './solid.ts';

export type PlugKind = 'rj45' | 'rj11' | 'fibre' | 'module' | 'dac' | 'coax' | 'usb' | 'power' | 'barrel' | 'punched' | 'loose';
/** How far each plug sticks out before its cable starts. */
export const REACH: Record<PlugKind, number> = { rj45: 26, rj11: 17, fibre: 31, module: 34, dac: 30, coax: 24, usb: 32, power: 46, barrel: 26, punched: 15, loose: 6 };

export function plugFor(port: PortKind, cable: KnownKind, back: boolean): PlugKind {
  if (back) return 'punched';
  if (port === 'sfp' || port === 'qsfp') return cable === 'dac' ? 'dac' : cable === 'fiber-single' || cable === 'fiber-multi' || cable === 'other' ? 'module' : 'dac';
  const plain: Partial<Record<PortKind, PlugKind>> = { rj45: 'rj45', console: 'rj45', rj11: 'rj11', fiber: 'fibre', coax: 'coax', usb: 'usb', outlet: 'power', inlet: 'power', dc: 'barrel' };
  return plain[port] ?? 'loose';
}

const TINT = { color: '#ffffff', rough: 0.42, metal: 0, pattern: 'tint', glass: 0.9, open: 1 } as const;
const CLEAR = { color: '#ccd6d4', rough: 0.16, metal: 0, pattern: 'plain', glass: 0.4, open: 1 } as const;

/** Rubber sleeve in the jacket's colour, with the ribs that let it bend. */
function boot(s: Solid, from: number, to: number, w: number, h: number, end: number, y = 0): void {
  const len = to - from;
  const count = s.light ? 2 : 9;
  const ribs = Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    const k = s.light ? 0.95 : 1 - 0.1 * (i % 2);
    const [a, b] = [w * 0.78 + (end - w * 0.78) * t, h * 0.82 + (end - h * 0.82) * t];
    return { z: from + len * (0.42 + 0.58 * t), w: a * k, h: b * k, square: 3.4 - 1.4 * t, y: y * (1 - t) };
  });
  const nose = s.light ? [] : [{ z: from, w: w * 0.96, h: h * 0.96, square: 7, y }];
  s.coat(TINT).loft([...nose, { z: s.light ? from : from + 0.8, w, h, square: 6, y }, { z: from + len * 0.3, w, h, square: 5, y }, ...ribs], 32, { start: true, end: true });
}

function rj45(s: Solid, small = false): void {
  const k = small ? 0.66 : 1;
  const [w, y0, y1] = [5.8 * k, -2.2 * k, 4.3 * k];
  s.coat(CLEAR).box([-w, y0, -9], [w, y1, 5.2], { bevel: 0.35, skip: ['back'], lines: 0.3 });
  // Gold showing through the clear nose.
  s.coat({ ...STEEL.gold, glass: 0 });
  if (!s.light) for (let i = 0; i < (small ? 4 : 8); i++) { const x = (i - (small ? 1.5 : 3.5)) * 1.02; s.box([x - 0.25, y1 - 0.9, -8.5], [x + 0.25, y1 + 0.03, -1], { bevel: 0.02 }); }
  // The clip, springing away from the body.
  s.coat(CLEAR);
  const [c, z0, z1] = [1.6 * k, -7, 9];
  const [a, b] = [y0 - 0.1, y0 - 2.4 * k];
  s.quad([c, a - 0.7, z0], [c, b - 0.7, z1], [-c, b - 0.7, z1], [-c, a - 0.7, z0], [0, -0.99, -0.14]).quad([-c, a, z0], [-c, b, z1], [c, b, z1], [c, a, z0], [0, 0.99, 0.14])
    .quad([-c, b - 0.7, z1], [c, b - 0.7, z1], [c, b, z1], [-c, b, z1], [0, 0, 1]);
  boot(s, small ? 3 : 4.4, small ? 17 : 26, 12.1 * k, 8.4 * k, small ? 4.6 : 6.9, 0.7 * k);
  if (!small) s.coat(TINT).box([-2.6, -5.6, 6.4], [2.6, -2.8, 12.4], { bevel: 0.9 });
}

/** A pair of small fibre plugs with their thin boots, joining into one lead. */
function pair(s: Solid, z: number): void {
  for (const side of [-1, 1]) {
    const x = side * 3.1;
    s.coat({ ...STEEL.plastic, color: '#2f72b8', rough: 0.35 }).box([x - 2.25, -2.3, z - 6], [x + 2.25, 2.4, z + 9.5], { bevel: 0.4, skip: ['back'], lines: 0.3 });
    s.box([x - 1.2, 2.4, z + 1], [x + 1.2, 3.5, z + 7], { bevel: 0.35 });
    s.coat(TINT).loft([{ z: z + 9.5, w: 3.8, h: 3.8, x }, { z: z + 13, w: 3.4, h: 3.4, x }, { z: z + 24, w: 2.3, h: 2.3, x: side * 1.4 }], 10, { start: true, end: true });
  }
  s.coat({ ...STEEL.plastic, color: '#20262a' }).loft([{ z: z + 21, w: 6.6, h: 4.4, square: 4 }, { z: z + 29, w: 4, h: 4 }], 12, { start: true, end: true });
}

function moduleBody(s: Solid, out: number): void {
  s.coat({ ...STEEL.zinc, color: '#b4bab8', rough: 0.32 }).box([-6.1, -3.6, -8], [6.1, 3.6, out], { bevel: 0.4, skip: ['back'], lines: 0.4 });
}

const MODELS: Record<PlugKind, (s: Solid) => void> = {
  rj45: (s) => rj45(s), rj11: (s) => rj45(s, true),
  fibre: (s) => pair(s, 2),
  module: (s) => {
    moduleBody(s, 3.4);
    // The wire handle you pull it out by.
    s.coat({ ...STEEL.plastic, color: '#2f72b8' }).bar([[-5.4, 3, 2.6], [-5.4, 3.2, 6.6], [5.4, 3.2, 6.6], [5.4, 3, 2.6]], 0.55, 6);
    pair(s, 5);
  },
  dac: (s) => {
    moduleBody(s, 15);
    s.coat({ ...STEEL.plastic, color: '#1c2123' }).box([-4.6, 3.5, 9], [4.6, 4.3, 31], { bevel: 0.35, lines: 0.2 });
    boot(s, 15, 30, 10.4, 6.4, 6);
  },
  coax: (s) => {
    s.coat(STEEL.zinc).loft([{ z: 5, w: 11.4, h: 11.4, square: 2.5 }, { z: 14, w: 11.4, h: 11.4, square: 2.5 }], 6, { start: true, end: true });
    s.coat({ ...STEEL.zinc, color: '#aab1af' }).loft([{ z: 14, w: 9, h: 9 }, { z: 23, w: 8.4, h: 8.4 }], 14, { end: true });
  },
  usb: (s) => {
    s.coat(STEEL.zinc).box([-6, -2.2, -8], [6, 2.2, 4], { bevel: 0.3, skip: ['back'] });
    boot(s, 3, 32, 15, 7.6, 5.6);
  },
  power: (s) => {
    s.coat({ ...TINT, rough: 0.5 }).loft([{ z: -6, w: 22, h: 14.6, square: 6 }, { z: 6, w: 23, h: 15.4, square: 6 }, { z: 9, w: 26.5, h: 18.4, square: 5 }, { z: 24, w: 25.5, h: 17.6, square: 4.4 }, { z: 31, w: 17, h: 13, square: 3 }, { z: 33, w: 14.6, h: 12, square: 3.4 }], 20, { start: true, end: true });
    boot(s, 28, 46, 14, 11.6, 8.8);
  },
  barrel: (s) => {
    s.coat(STEEL.zinc).loft([{ z: -7, w: 5.4, h: 5.4 }, { z: 1, w: 5.4, h: 5.4 }], 12);
    // A round grip, and a slim sleeve with ribs where the lead bends.
    const ribs = s.light ? [] : Array.from({ length: 7 }, (_, i) => { const w = (7 - i * 0.33) * (i % 2 ? 0.88 : 1); return { z: 14.5 + i * 1.7, w, h: w }; });
    s.coat({ ...TINT, rough: 0.5 }).loft([{ z: 0.8, w: 8.8, h: 8.8 }, { z: 1.5, w: 9.6, h: 9.6 }, { z: 11.4, w: 9.4, h: 9.4 }, { z: 13.4, w: 7.4, h: 7.4 }, ...ribs, { z: 26, w: 4.9, h: 4.9 }], 18, { start: true, end: true });
  },
  punched: (s) => { s.coat(TINT).loft([{ z: 13, w: 7.4, h: 7.4 }, { z: 15, w: 6.4, h: 6.4 }], 10, { end: true }); },
  loose: (s) => { s.coat(TINT).box([-4, -3, 0], [4, 3, 6], { bevel: 1 }); },
};
/** Adds a plug to `s`. */
export const plugModel = (s: Solid, k: PlugKind): void => MODELS[k](s);
