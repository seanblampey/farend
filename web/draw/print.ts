import type { PortBox } from '../../shared/faceplate.ts';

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
