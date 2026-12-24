// A sheet as rows of cells, whatever kind of file it came out of.

export type Line = { /** The row number people see in their spreadsheet. */ n: number; cells: string[] };
export type Grid = {
  /** From top to bottom. Rows with nothing in them can be left out. */
  rows: Line[];
  /** The row with a quote mark that never closes, or 0. */
  open: number;
  /** The first row there was no room for, or 0. */
  cut: number;
};

/** More than any site can hold, and little enough to read in a few seconds. */
export const MOST_ROWS = 50_000;
export const MOST_COLUMNS = 200;

/** Text to rows and cells. Quoted cells may hold separators, line breaks and doubled quotes. */
export function split(text: string, separator: string): Grid {
  const rows: Line[] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = (): void => { if (row.length < MOST_COLUMNS) row.push(cell); cell = ''; };
  const endRow = (): void => { endCell(); rows.push({ n: rows.length + 1, cells: row }); row = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (ch === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (ch === separator) endCell(); else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
      if (rows.length === MOST_ROWS && text.slice(i + 1).trim()) return { rows, open: 0, cut: MOST_ROWS + 1 };
    } else cell += ch;
  }
  if (cell || row.length) endRow();
  return { rows, open: quoted ? rows.length : 0, cut: 0 };
}

export const isBlank = (cells: string[]): boolean => cells.every((c) => !c.trim());
/** One line, without the odd characters that come along when cells are copied. */
export const tidy = (s: string): string => s.replace(/[\s\p{Cc}]+/gu, ' ').trim();
/** What a spreadsheet calls a column: A to Z, then AA. */
export const letterOf = (i: number): string => (i < 26 ? '' : letterOf(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
