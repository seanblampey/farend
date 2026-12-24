// Paper people have in their printers, in millimetres.
export type Size = { width: number; height: number };
export type PaperName = 'a4' | 'letter';

export const PAPER: Record<PaperName, Size & { name: string }> = {
  a4: { name: 'A4', width: 210, height: 297 },
  letter: { name: 'Letter', width: 215.9, height: 279.4 },
};
export const A5: Size = { width: 148, height: 210 };

const day = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
/** '23 December 2026'. Paper gets old, so every sheet says when it was right. */
export const dayOf = (at: Date): string => day.format(at);

export const onItsSide = ({ width, height }: Size): Size => ({ width: height, height: width });

/** 'A4, landscape', the way a print window puts it, or '60 by 12 mm' for paper that has no name. */
export function paperWords({ width, height }: Size): string {
  const [short, long] = [Math.min(width, height), Math.max(width, height)];
  const name = Object.values({ ...PAPER, a5: { name: 'A5', ...A5 } }).find((p) => p.width === short && p.height === long)?.name;
  return name ? `${name}, ${width > height ? 'landscape' : 'portrait'}` : `${width} by ${height} mm`;
}

/** Letter paper is only usual in a few countries. Everyone else has A4. */
export function usualPaper(languages: readonly string[]): PaperName {
  const place = languages.map((x) => /[-_]([A-Za-z]{2})\b/.exec(x)?.[1]?.toUpperCase()).find(Boolean);
  return place && ['US', 'CA', 'MX', 'PH', 'CL', 'CO', 'CR', 'GT', 'PA', 'PR', 'SV', 'VE'].includes(place) ? 'letter' : 'a4';
}
