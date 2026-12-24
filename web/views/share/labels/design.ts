// Arranges the words inside one label. All in millimetres, so the drawing on screen is the print.
import { fitWords, widthOf, type Fitted } from './fit.ts';
import type { Size } from '../print/paper.ts';

/** A flag folds round the cable and sticks to itself, with the same words on both halves. */
export type Look = 'flag' | 'flat';
/** `y` is the line the letters stand on. */
export type Words = { text: string; x: number; y: number; size: number; bold: boolean };
/** One readable side of a label. `turned` runs the words along the cable, which leaves more room on a narrow flag. */
export type Side = Size & { x: number; y: number; turned: boolean; words: Words[] };
export type Design = {
  sides: Side[];
  /** The bare part that goes round the cable, or null on a flat label. */
  bare: { x: number; width: number } | null;
  /** False when the words would be too small to read. */
  readable: boolean;
};
type Text = { big: string; small: string[]; around: number };

/** Below this, words on a label can't be read at arm's length. */
const SMALLEST_BIG = 2.1;
const SMALLEST_SMALL = 1.75;
const COMFORTABLE = 4;
/** Big enough to read from across the room. No reason to break 'FIBRE 1' over two lines, or to use more tape, to go past this. */
const PLENTY = 6.5;
const CAP = 0.73; // how tall a capital is, as a share of the type size
const BIG_LEADING = 0.92;
const SMALL_LEADING = 1.2;

type Block = { big: Fitted; small: Fitted[]; height: number };

/** Fits the big words and as many of the small lines as leave the big ones big. */
function arrange(text: Text, room: Size, centred: boolean): { words: Words[]; big: number } {
  const tiny = Math.min(3.2, Math.max(SMALLEST_SMALL, room.height * 0.15));
  const gap = Math.max(0.5, tiny * 0.45);
  /** The label with this many of its small lines, or null when they leave no room for the big ones. */
  const withSmall = (n: number): Block | null => {
    const small = text.small.slice(0, n).map((x) => fitWords(x, { width: room.width, height: tiny * SMALL_LEADING * 2 }, { most: tiny, least: SMALLEST_SMALL, rows: 2, leading: SMALL_LEADING }));
    const under = small.reduce((sum, f) => sum + f.lines.length * f.size * SMALL_LEADING, n ? gap : 0);
    const left = room.height - under;
    if (left < SMALLEST_BIG * CAP) return null;
    const big = fitWords(text.big, { width: room.width, height: left }, { most: Math.min(11, room.height * 0.62), least: SMALLEST_BIG * 0.8, rows: 2, first: CAP, leading: BIG_LEADING, enough: PLENTY });
    const tall = big.size * CAP + (big.lines.length - 1) * big.size * BIG_LEADING;
    return tall > left + 0.01 && n > 0 ? null : { big, small, height: tall + under };
  };
  // The label's own words matter most, so a small line goes when leaving it out would really let them grow.
  const alone = withSmall(0);
  if (!alone) return { words: [], big: 0 };
  let block = alone;
  for (let n = text.small.length; n > 0; n--) {
    const b = withSmall(n);
    if (b && (b.big.size >= tiny * 1.45 || b.big.size >= alone.big.size * 0.85)) { block = b; break; }
  }
  const { big, small } = block;
  const x = (line: string, size: number): number => (centred ? Math.max(0, (room.width - widthOf(line) * size) / 2) : 0);
  let y = (room.height - block.height) / 2;
  const words: Words[] = big.lines.map((line, i) => ({ text: line, x: x(line, big.size), y: y + big.size * CAP + i * big.size * BIG_LEADING, size: big.size, bold: true }));
  y += big.size * CAP + (big.lines.length - 1) * big.size * BIG_LEADING + (small.length ? gap : 0);
  for (const f of small) {
    for (const line of f.lines) {
      y += f.size * SMALL_LEADING;
      words.push({ text: line, x: x(line, f.size), y: y - f.size * (SMALL_LEADING - CAP) / 2, size: f.size, bold: false });
    }
  }
  return { words, big: big.size };
}

/** Everything at once, because labels that read the same way round look better together than each one's own best fit. */
export function designLabels(texts: Text[], label: Size, look: Look): Design[] {
  const edge = label.height < 12 ? 1 : 1.6;
  const height = label.height - 2 * edge;
  const roomFor = (t: Text): number => (look === 'flat' ? label.width - 2 * edge : (label.width - t.around) / 2 - edge - 0.4);
  const fitAll = (turned: boolean) => texts.map((t) => {
    const width = roomFor(t);
    if (width < 3.5) return { words: [], big: 0 };
    return arrange(t, turned ? { width: height, height: width } : { width, height }, look === 'flag');
  });
  const across = fitAll(false);
  const along = height > Math.max(0, ...texts.map(roomFor)) ? fitAll(true) : null;
  const worst = (all: { big: number }[]): number => Math.min(...all.map((x) => x.big));
  // Words across the flag are easier to read on the cable. They only turn when the flag is too narrow for a decent size.
  const turned = along !== null && worst(across) < COMFORTABLE && worst(along) > worst(across) * 1.2;
  return (turned ? along : across).map(({ words, big }, i) => {
    const width = Math.max(0, roomFor(texts[i]));
    const left: Side = { x: edge, y: edge, width, height, turned, words };
    if (look === 'flat') return { sides: [left], bare: null, readable: big >= SMALLEST_BIG };
    const bare = Math.min(label.width, texts[i].around);
    return { sides: words.length ? [left, { ...left, x: label.width - edge - width }] : [], bare: { x: (label.width - bare) / 2, width: bare }, readable: big >= SMALLEST_BIG };
  });
}

/** The shortest piece of tape that holds a label without squeezing the words. */
export function tapeLength(text: Text, tape: number, look: Look): number {
  const edge = tape < 12 ? 1 : 1.6;
  const height = tape - 2 * edge;
  // Longer tape lets the words grow until the height of the tape is what stops them.
  let width = 6;
  let last = 0;
  for (; width < 90; width += 2) {
    const { big } = arrange(text, { width, height }, false);
    if (big >= PLENTY || (big >= SMALLEST_BIG && last && big <= last * 1.02)) break;
    last = big;
  }
  const words = Math.max(...arrange(text, { width, height }, false).words.map((w) => w.x + widthOf(w.text) * w.size), 0);
  return Math.ceil(look === 'flag' ? 2 * (words + edge + 0.4) + text.around : words + 2 * edge + 1);
}
