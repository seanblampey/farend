// Jacket colours with the lights off, when a lead is lit from inside.

const parts = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => (parseInt(full.slice(i, i + 2), 16) || 0) / 255) as [number, number, number];
};
const hex = (rgb: number[]): string => `#${rgb.map((n) => Math.round(Math.max(0, Math.min(1, n)) * 255).toString(16).padStart(2, '0')).join('')}`;

/** The colour a jacket glows in, the same as in the 3D racks. Black, white and grey have no colour of their own, so they glow a pale neutral. */
export function glowOf(jacket: string): string {
  const c = parts(jacket);
  const [most, least] = [Math.max(...c), Math.min(...c)];
  const t = Math.max(0, Math.min(1, ((most - least) / Math.max(most, 0.001) - 0.3) / 0.3));
  const colourful = t * t * (3 - 2 * t);
  const neutral = [0.5, 0.6, 0.58];
  return hex(c.map((n, i) => { const pure = n / Math.max(most, 0.001); return neutral[i] * (1 - colourful) + (pure * 0.9 + 0.1) * colourful; }));
}

/** The same colour, part of the way to white. */
export const towardsWhite = (color: string, by: number): string => hex(parts(color).map((n) => n + (1 - n) * by));

/** Dark jackets need a light edge to be seen against a dark wall. */
export const isDarkJacket = (jacket: string): boolean => { const [r, g, b] = parts(jacket); return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.24; };
