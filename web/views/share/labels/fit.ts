// Finds the biggest type that fits the words into a space. Worked out from the letters rather than measured on the page, so a sheet of
// labels comes out the same on screen, on paper and in a test.

/** How wide each letter of Mona Sans is, narrow and bold, in thousandths of the type size. */
const LETTERS: [number, string][] = [
  [183, ' .:'], [195, ',;’\'·'], [221, 'ijl!'], [236, 'I|'], [284, 'tf`'], [305, 'Jr()[]*'], [341, '/\\{}'], [368, 'z"-'], [386, 'L°'], [404, '“”_'], [422, 'TFEÉÈ'], [441, 'csçvye?'],
  [457, 'oxkZ–øöéè'], [478, 'abdghnpquSêüäåñ'], [504, '0123456789+<=>~×^$'], [508, 'BPVRKXY'], [526, 'ACDUÜÄÅ'], [547, 'GHNOÖÑØ'], [564, 'Qß#'], [637, 'w—&…'], [722, 'Mæ%@'], [768, 'WÆm'],
];
const WIDTH = new Map(LETTERS.flatMap(([w, letters]) => [...letters].map((c) => [c, w / 1000] as const)));
/** A letter that isn't in the list is taken to be a wide one, and Chinese, Japanese and Korean ones are square. */
const letterWidth = (c: string): number => WIDTH.get(c) ?? ((c.codePointAt(0) ?? 0) >= 0x2e80 ? 1 : 0.6);

/** How wide some words are at a type size of 1. */
export const widthOf = (text: string): number => [...text].reduce((sum, c) => sum + letterWidth(c), 0);

/** The size for a heading on a sheet, so that a long name gets smaller before it is cut short. The wide letters of a title are at most 1.41 times as wide as these. */
export const titleSize = (text: string, width: number, most: number, least = 5): number => Math.max(least, Math.min(most, width / (widthOf(text) * 1.41)));

/** Ordinary text on a sheet comes out up to this many times as wide as these letters. */
export const PLAIN = 1.27;

export type Fitted = { size: number; lines: string[] };

/** 'to' and 'for' stay with the word after them, so 'CORE 10 to PP-A 10' never leaves a 'to' hanging on the end of a line. */
const LEADS_ON = /^(to|for)( |$)/;
const wordsOf = (text: string): string[] => text.trim().split(/\s+/).filter(Boolean).slice(0, 12) // only so many are worth trying every way of breaking
  .reduce<string[]>((all, w) => { const last = all.at(-1); return last === 'to' || last === 'for' ? [...all.slice(0, -1), `${last} ${w}`] : [...all, w]; }, []);

/**
 * Breaks words into this many lines. Null when there aren't enough words. Lines up to `enough` wide are all as good as each other, and then a
 * break before 'to' or 'for' wins, then the most even one.
 */
function breakInto(words: string[], lines: number, enough = 0): string[] | null {
  if (lines === 1) return [words.join(' ')];
  if (words.length < lines) return null;
  let best: { all: string[]; score: [number, number, number] } | null = null;
  for (let i = 1; i <= words.length - lines + 1; i++) {
    const rest = breakInto(words.slice(i), lines - 1, enough);
    if (!rest) continue;
    const all = [words.slice(0, i).join(' '), ...rest];
    const widest = Math.max(...all.map(widthOf));
    const score: [number, number, number] = [Math.max(enough, widest), -all.slice(1).filter((x) => LEADS_ON.test(x)).length, widest];
    const first = best ? score.findIndex((x, k) => Math.abs(x - best!.score[k]) > 0.001) : 0;
    if (!best || (first >= 0 && score[first] < best.score[first])) best = { all, score };
  }
  return best?.all ?? null;
}

/** Shortens words until they fit, ending in '…'. */
export function clipTo(text: string, size: number, width: number): string {
  if (widthOf(text) * size <= width) return text;
  const letters = [...text];
  let short = text;
  while (short && widthOf(`${short}…`) * size > width) { letters.pop(); short = letters.join('').replace(/[\s,]+$/, ''); }
  return short ? `${short}…` : '';
}

/** The end of the first line of a word too long for one: after a dash, a dot or the like, or else after as many letters as fit. */
function breakWord(word: string, room: number): number {
  const letters = [...word];
  let fits = 1;
  for (let used = letterWidth(letters[0]); fits < letters.length && used + letterWidth(letters[fits]) <= room; fits++) used += letterWidth(letters[fits]);
  const neat = letters.slice(0, fits).findLastIndex((c) => /[-–/_.,:@\\)]/.test(c)) + 1;
  return letters.slice(0, neat || fits).join('').length;
}
/** Goes on to another line where the words don't fit on one, so none of them is lost. `room` is how wide a line may be at a type size of 1. */
export function wrap(text: string, room: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const whole = words.join(' ');
  if (!whole || widthOf(whole) <= room) return whole ? [whole] : [];
  const lines: string[] = [];
  let line = '';
  let used = 0; // how wide `line` is so far
  for (let word of words) {
    let wide = widthOf(word);
    if (line && used + letterWidth(' ') + wide <= room) { line += ` ${word}`; used += letterWidth(' ') + wide; continue; }
    if (line) lines.push(line);
    while (wide > room && [...word].length > 1) { const end = breakWord(word, room); lines.push(word.slice(0, end)); word = word.slice(end); wide = widthOf(word); }
    line = word;
    used = wide;
  }
  return line ? [...lines, line] : lines;
}

type Limits = {
  most: number;
  /** Nothing goes smaller than this. Words that still don't fit are cut short. */
  least: number;
  /** The most lines to use. */
  rows?: number;
  /** From one line to the next, as a share of the type size. */
  leading?: number;
  /** The height of the first line. Capitals with nothing over them need less than a whole line. */
  first?: number;
  /** Words this big are big enough. Nothing is broken over another line to make them bigger still. */
  enough?: number;
};
export function fitWords(text: string, room: { width: number; height: number }, { most, least, rows = 1, leading = 1, first = leading, enough = most }: Limits): Fitted {
  const words = wordsOf(text);
  if (!words.length) return { size: 0, lines: [] };
  const tall = (lines: number): number => first + (lines - 1) * leading;
  let best: Fitted | null = null;
  for (let n = 1; n <= rows && (!best || best.size < enough); n++) {
    const lines = breakInto(words, n, room.width / most);
    if (!lines) break;
    const size = Math.min(most, room.width / Math.max(...lines.map(widthOf)), room.height / tall(n));
    if (!best || size > best.size * 1.08) best = { size, lines }; // more lines have to earn their place
  }
  if (best && best.size >= least) return best;
  const fits = Math.max(1, Math.min(rows, Math.floor((room.height / least - first) / leading) + 1));
  const lines = (breakInto(words, Math.min(fits, words.length), room.width / least) ?? [words.join(' ')]).map((x) => clipTo(x, least, room.width));
  return { size: least, lines };
}
