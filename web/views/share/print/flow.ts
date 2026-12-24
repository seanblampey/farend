// Lays lists out in columns and pages. Everything is counted in rows, so it can be tried at several row heights to find the best fit.

export type Block = {
  key: string;
  /** Rows the title takes. */
  head: number;
  rows: number;
  /** Rows for a last line under the list, or 0. It never sits in a column on its own. */
  foot: number;
  /** How many rows tall row `i` is in that column, when its words may need more than one line. Every row is one row tall without this. */
  tall?: (i: number, column: number) => number;
};
/** Part of a list: rows `from` up to `to`. */
export type Piece = { key: string; from: number; to: number; /** The list began in an earlier column, so its title comes again. */ continued: boolean; foot: boolean };

const GAP = 0.7; // between two lists
const EPSILON = 0.001;

/** Fills columns one after another. `height(i)` is how many rows fit in column i. */
export function flow(blocks: Block[], height: (column: number) => number): Piece[][] {
  const columns: Piece[][] = [[]];
  let left = height(0);
  const next = () => { columns.push([]); left = height(columns.length - 1); };
  for (const b of blocks) {
    let from = 0;
    for (;;) {
      const column = columns.length - 1;
      const empty = columns[column].length === 0;
      const room = left - (empty ? 0 : GAP) - b.head;
      const rest = b.rows - from;
      // How far down each row ends, for as many of them as there is room for.
      const ends = [0];
      while (ends.length <= rest) {
        const end = ends[ends.length - 1] + (b.tall?.(from + ends.length - 1, column) ?? 1);
        if (end > room + EPSILON) break;
        ends.push(end);
      }
      const fit = ends.length - 1;
      const all = fit === rest && ends[fit] + b.foot <= room + EPSILON;
      // A break leaves at least two rows on each side of it, and a title never sits at the bottom with nothing under it.
      let take = fit;
      if (!all && rest - take < 2 && rest > 2) take = Math.min(take, rest - 2);
      if (!all && (take < Math.min(2, rest) || take === 0 || (take === rest && b.foot > 0))) {
        // Nothing sensible fits here. In an empty column there is nothing to gain by moving on, so take what there is.
        if (!empty) { next(); continue; }
        take = Math.min(rest, Math.max(1, fit));
      }
      columns[column].push({ key: b.key, from, to: from + take, continued: from > 0, foot: all || from + take >= b.rows });
      left = room - (ends[take] ?? room) - (all ? b.foot : 0);
      from += take;
      if (from >= b.rows) break;
      next();
    }
  }
  return columns;
}

export type Area = { /** In millimetres. */ height: number; columns: number };

/** Deals columns out to pages: the first page has its own number of them, and every page after it another. */
export function paginate<T>(columns: T[], first: number, later: number): T[][] {
  const pages = [columns.slice(0, first)];
  for (let i = first; i < columns.length; i += later) pages.push(columns.slice(i, i + later));
  return pages;
}

/** Tries the row heights, tallest first, and keeps the tallest one that needs the fewest pages. */
export function fitPages(blocks: (rowHeight: number) => Block[], first: Area, later: Area, rowHeights: number[]): { row: number; pages: Piece[][][] } {
  let best: { row: number; pages: Piece[][][] } | null = null;
  for (const row of rowHeights) {
    const columns = flow(blocks(row), (i) => (i < first.columns ? first : later).height / row);
    const pages = paginate(columns, first.columns, later.columns);
    if (!best || pages.length < best.pages.length) best = { row, pages };
  }
  return best ?? { row: 4, pages: [[]] };
}

/** '4, 7, 8 and 15 to 20'. Numbers that follow on from each other are run together. */
export function runsOf(names: string[]): string {
  const parts: string[] = [];
  const split = (x: string) => { const m = /^(.*?)(\d+)$/.exec(x); return m ? { before: m[1], n: Number(m[2]) } : null; };
  for (let i = 0; i < names.length; i++) {
    const a = split(names[i]);
    let j = i;
    while (a && j + 1 < names.length) { const b = split(names[j + 1]); if (b?.before !== a.before || b.n !== a.n + (j + 1 - i)) break; j++; }
    if (j - i >= 2) { parts.push(`${names[i]} to ${a?.before.trim() ? names[j] : split(names[j])?.n}`); i = j; } else parts.push(names[i]);
  }
  return parts.join(', ');
}
