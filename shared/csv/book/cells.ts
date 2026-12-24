// Building up the rows of one sheet of a workbook, whichever kind of file it is in.
import { isBlank, MOST_COLUMNS, MOST_ROWS, type Grid, type Line } from '../table.ts';

/** Cells joined into one. Rows and columns both count from where the sheet has them: rows from 1 and columns from 0. */
type Merged = { top: number; bottom: number; left: number };
/** Cells joined together, and cells filled in for them, before giving up. No real sheet comes near either. */
const MOST_MERGED = 100_000;
const MOST_FILLED = 1_000_000;

export class Rows {
  private rows: Line[] = [];
  private merged: Merged[] = [];
  private cells: string[] = [];
  private cut = 0;
  private inOrder = true;

  /** Puts a value in the row being read. Blank cells can be left out. */
  put(column: number, value: string): void {
    if (!value || !(column >= 0 && column < MOST_COLUMNS)) return;
    while (this.cells.length < column) this.cells.push('');
    this.cells[column] = value;
  }
  /** Finishes a row, which can stand for several that are the same. */
  end(n: number, times = 1): void {
    const { cells } = this;
    this.cells = [];
    if (isBlank(cells)) return;
    for (let i = 0; i < times && !this.cut; i++) {
      if (this.rows.length >= MOST_ROWS) { this.cut = n + i; break; }
      if (n + i <= (this.rows.at(-1)?.n ?? 0)) this.inOrder = false;
      this.rows.push({ n: n + i, cells: i ? [...cells] : cells });
    }
  }
  /** There is no room for more, so there is no need to read on. */
  get isFull(): boolean { return this.cut > 0; }
  merge(top: number, bottom: number, left: number): void { if (bottom > top && left < MOST_COLUMNS && this.merged.length < MOST_MERGED) this.merged.push({ top, bottom, left }); }

  /** Only the first of some merged cells has the value. It counts for the ones below as well, the way it looks on the screen. */
  grid(): Grid {
    const { rows } = this;
    if (!this.inOrder) rows.sort((a, b) => a.n - b.n);
    let filled = 0;
    for (const { top, bottom, left } of this.merged) {
      let [low, high] = [0, rows.length];
      while (low < high) { const middle = (low + high) >> 1; if (rows[middle].n < top) low = middle + 1; else high = middle; }
      const value = rows[low]?.n === top ? rows[low].cells[left] : '';
      if (!value) continue;
      for (let i = low + 1; i < rows.length && rows[i].n <= bottom && filled < MOST_FILLED; i++, filled++) {
        const { cells } = rows[i];
        while (cells.length <= left) cells.push('');
        cells[left] ||= value;
      }
    }
    return { rows, open: 0, cut: this.cut };
  }
}

export type BookSheet = {
  name: string;
  hidden: boolean;
  /** Reads it the first time, and remembers it. */
  read: () => Promise<Grid>;
};
export type Book = { sheets: BookSheet[] };
export function once<T>(work: () => T): () => T {
  let done: { value: T } | null = null;
  return () => (done ??= { value: work() }).value;
}
