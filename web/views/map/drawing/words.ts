// Measuring words, so a long name can be shortened to the space it has. SVG has no way of doing that by itself.
import { useEffect, useState } from 'react';

const FAMILY = "'Mona Sans Variable', 'Mona Sans', system-ui, sans-serif";
const known = new Map<string, number>();
let pen: CanvasRenderingContext2D | null = null;

/** How wide a line of text comes out. */
export function widthOf(text: string, weight: number, size: number): number {
  const key = `${weight} ${text}`;
  let at100 = known.get(key);
  if (at100 == null) {
    if (typeof document !== 'undefined') pen ??= document.createElement('canvas').getContext('2d');
    if (!pen) return text.length * size * 0.56; // close enough where there is nothing to draw on, such as in a test
    pen.font = `${weight} 100px ${FAMILY}`;
    at100 = pen.measureText(text).width;
    known.set(key, at100);
  }
  return (at100 * size) / 100;
}

/** The text, or as much of the start of it as fits. */
export function shorten(text: string, weight: number, size: number, room: number): string {
  if (widthOf(text, weight, size) <= room) return text;
  const letters = [...text];
  let [lo, hi] = [0, letters.length];
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (widthOf(`${letters.slice(0, mid).join('').trimEnd()}…`, weight, size) <= room) lo = mid; else hi = mid - 1; }
  return lo < 3 ? '' : `${letters.slice(0, lo).join('').trimEnd()}…`;
}

let face = 0;
/** Changes when the page's own typeface arrives, and with it the width of every word. */
export const typefaceNow = (): number => face;
/** Counts up once the page's own typeface has arrived, as everything measured before then was measured in another one. */
export function useTypeface(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (document.fonts.status === 'loaded') return;
    let current = true;
    void document.fonts.ready.then(() => { if (current) { known.clear(); face++; setVersion((n) => n + 1); } });
    return () => { current = false; };
  }, []);
  return version;
}
