// How large words are printed on the flat drawings, worked out without a browser so paper and screen always agree.
import type { PortBox } from '../../shared/faceplate.ts';
import type { Measure } from './faces.ts';

/** How wide each letter from space to ~ is in the site's font, in hundredths of its size, at the weight label tape has. */
const LETTERS = [
  20, 24, 39, 60, 55, 77, 68, 19, 32, 32, 28, 54, 20, 37, 19, 37, 54, 36, 50, 51, 56, 52, 54, 51, 52, 54, 19, 20, 54, 54, 54, 48,
  79, 60, 57, 61, 61, 50, 49, 65, 63, 25, 34, 59, 45, 76, 63, 64, 55, 67, 59, 54, 50, 60, 60, 86, 61, 59, 52, 33, 37, 33, 54, 43,
  28, 53, 53, 49, 53, 49, 31, 52, 53, 24, 24, 51, 24, 83, 53, 51, 53, 53, 34, 45, 32, 53, 48, 69, 51, 47, 42, 36, 25, 36, 54,
];
/** The other two ways of printing, against label tape. */
const WIDER = { tape: 1, maker: 1.33, model: 0.965 };
const letter = (c: string): number => LETTERS[c.charCodeAt(0) - 32] ?? (c < '\u2e80' ? 62 : 100); // Chinese, Japanese and Korean letters are square

/** Within a hair of what a browser makes of it. */
export const measure: Measure = (text, style) => ([...text.normalize('NFD').replace(/\p{M}+/gu, '')].reduce((sum, c) => sum + letter(c), 0) / 100) * WIDER[style];

/** The furthest from its socket that `nameBox` ever prints. */
export const NAME_REACH = 7;

/** How large a port's name is printed on its face, in millimetres, or 0 when there is no room for it. */
export function nameSize(b: PortBox): number {
  const most = Math.min(4.6, b.w * 0.36);
  const size = Math.min(most, b.room - (b.labelAt === 'above' ? 3.2 : 2));
  return size >= Math.min(3.4, most) ? size : 0;
}

export type NameBox = {
  size: number;
  /** The line the letters stand on. */
  base: number;
  /** Set when the letters are drawn in to fit the socket. */
  length: number | undefined;
  /** What it covers. */
  x0: number; y0: number; x1: number; y1: number;
};

/** Where a port's name is printed, centred on its socket. null when there is no room for it. */
export function nameBox(b: PortBox): NameBox | null {
  const size = nameSize(b);
  if (!size) return null;
  const natural = b.label.length * size * 0.5;
  const length = b.label.length > 3 ? Math.min(b.w - 0.6, natural) : undefined;
  const half = (length ?? natural) / 2;
  const middle = b.x + b.w / 2;
  const base = b.labelAt === 'above' ? b.y - 2.6 : b.y + b.h + size + 1.4;
  return { size, base, length, x0: middle - half, x1: middle + half, y0: base - size * 0.74, y1: base + (/[gjpqy]/.test(b.label) ? size * 0.2 : 0) };
}
