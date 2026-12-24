// Every colour and thickness in the 3D picture. Room colours match web/styles/tokens.css.
import type { KnownKind } from '../../shared/joins.ts';
import type { PortKind, Template } from '../../shared/schema.ts';
import type { Paint } from './geo/solid.ts';

export type Theme = 'light' | 'dark';

const paint = (color: string, rough: number, metal = 0, pattern: Paint['pattern'] = 'plain', glass = 1): Paint => ({ color, rough, metal, pattern, glass, open: 1 });

/** Finishes for equipment: the case, what is printed on it, and quieter printing. */
export const FINISH: Record<Template['finish'], { body: Paint; ink: string; quiet: string }> = {
  black: { body: paint('#2a2f31', 0.46, 0, 'powder'), ink: '#e6ecea', quiet: '#a5b0ad' },
  graphite: { body: paint('#4a5356', 0.42, 0.25, 'powder'), ink: '#f0f5f3', quiet: '#bdc7c4' },
  silver: { body: paint('#c2c9c7', 0.36, 0.7, 'brushed'), ink: '#1a2123', quiet: '#46524f' },
  white: { body: paint('#eef1f0', 0.5), ink: '#1a2123', quiet: '#57635f' },
  blue: { body: paint('#27507f', 0.44, 0.1, 'powder'), ink: '#eef3f8', quiet: '#b5c8dc' },
  red: { body: paint('#a32c26', 0.4, 0.05, 'powder'), ink: '#fbefee', quiet: '#eabfbb' },
  beige: { body: paint('#d6cebb', 0.55), ink: '#24221c', quiet: '#5d5747' },
};

/** The rack itself, and the small parts everything shares. */
export const STEEL = {
  rack: paint('#1d2123', 0.44, 0.15, 'powder', 0.6),
  rail: paint('#23282a', 0.4, 0.2, 'powder', 0.6),
  inner: paint('#17191a', 0.7, 0, 'plain', 0.3),
  zinc: paint('#c4c9c8', 0.3, 0.9, 'plain', 0.5),
  screw: paint('#b9bfbd', 0.28, 0.9, 'plain', 0.4),
  gold: paint('#e0b154', 0.25, 0.9, 'plain', 0.4),
  plastic: paint('#15181a', 0.42, 0, 'plain', 0.5),
  hole: paint('#0a0c0d', 0.8, 0, 'plain', 0.2),
  tape: paint('#fbfcfb', 0.38, 0, 'plain', 0.5),
  nylon: paint('#d9dedb', 0.3, 0, 'plain', 0.4),
  bristle: paint('#15181a', 0.9, 0, 'bristle', 0.4),
  timber: paint('#d9b98c', 0.62, 0, 'timber', 0.6),
  glassy: paint('#0d1416', 0.12, 0, 'screen', 0.8),
} as const;

export const TAPE_INK = '#15191a';

/** Jacket thickness in millimetres. */
const THICK: Record<KnownKind, number> = {
  cat5e: 5.2, cat6: 5.8, cat6a: 7, cat7: 7.4, cat8: 8, 'fiber-single': 3.4, 'fiber-multi': 3.4, dac: 4.8,
  coax: 6.9, phone: 4, console: 4.6, power: 7.8, other: 5.6,
};
/** How thick a cable between these sockets is. The lead from a plug pack is much thinner than one straight from the wall. */
export const thickOf = (kind: KnownKind, sockets: (PortKind | undefined)[]): number => (kind === 'power' && sockets.includes('dc') ? 4.6 : THICK[kind]);

/** Port lights. */
export const LAMP: Record<Theme, { good: string; slow: string; bad: string }> = {
  light: { good: '#1fc45c', slow: '#ff8a1f', bad: '#f0392b' },
  dark: { good: '#3ddc7f', slow: '#ff9a3a', bad: '#ff5a4d' },
};

export const JACKET_YELLOW = '#ffc61a';
export const KEYLINE = '#12171a';
/** Round a device that can't go where it is being held. */
export const REFUSED = '#ff5a4d';

/** What the room is lit with. Strengths are for a surface that faces straight into the room. */
export type RoomLook = {
  wall: string;
  /** How bright the floor is beside the wall. */
  floor: number;
  /** A soft pool of light on the wall behind the racks, as a share of the wall's own brightness. */
  pool: number;
  window: [number, number, number];
  dome: [number, number, number];
  /** How dark a shadow on the wall and the floor gets, 0 to 1. */
  shadow: number;
  /** Brightness of what shiny things reflect. */
  shine: number;
  /** What equipment fades towards when it is not part of a followed run. */
  quiet: string;
  /** How much port lights glow into the air around them. */
  halo: number;
};
export const ROOM: Record<Theme, RoomLook> = {
  light: { wall: '#e3e8e6', floor: 0.955, pool: 0.02, window: [0.665, 0.64, 0.6], dome: [0.36, 0.375, 0.385], shadow: 0.62, shine: 1, quiet: '#c6cecb', halo: 0.12 },
  dark: { wall: '#1c2224', floor: 0.86, pool: 1.15, window: [0.6, 0.56, 0.5], dome: [0.15, 0.165, 0.18], shadow: 0.8, shine: 0.5, quiet: '#333b3e', halo: 0.55 },
};

const mixHex = (a: string, b: string, t: number): string => {
  const [p, q] = [a, b].map((h) => parseInt(h.slice(1), 16));
  return `#${[16, 8, 0].map((s) => Math.round(((p >> s) & 255) + (((q >> s) & 255) - ((p >> s) & 255)) * t).toString(16).padStart(2, '0')).join('')}`;
};
/** The same finish, darker (below 1) or lighter (above 1). */
export const toned = (p: Paint, by: number): Paint => {
  const n = parseInt(p.color.slice(1), 16);
  return { ...p, color: `#${[16, 8, 0].map((s) => Math.min(255, Math.round(((n >> s) & 255) * by)).toString(16).padStart(2, '0')).join('')}` };
};
/** Parts that stand out from a dark case by being lighter have to be darker on a pale one. */
export const isPale = (p: Paint): boolean => parseInt(p.color.slice(3, 5), 16) > 150;

/** A room part way between two looks, for easing from one theme to the other. */
export function mixLook(a: RoomLook, b: RoomLook, t: number): RoomLook {
  const n = (p: number, q: number): number => p + (q - p) * t;
  const three = (p: [number, number, number], q: [number, number, number]): [number, number, number] => [n(p[0], q[0]), n(p[1], q[1]), n(p[2], q[2])];
  return {
    wall: mixHex(a.wall, b.wall, t), quiet: mixHex(a.quiet, b.quiet, t), floor: n(a.floor, b.floor), pool: n(a.pool, b.pool), shadow: n(a.shadow, b.shadow),
    shine: n(a.shine, b.shine), halo: n(a.halo, b.halo), window: three(a.window, b.window), dome: three(a.dome, b.dome),
  };
}

/** The room with the lights off. */
export const NIGHT = { wall: '#13181a', glass: '#a9c2c0', edge: '#cfe0dc' };
