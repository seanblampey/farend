// Sifting, sorting and windowing for long lists. No React in here, so it can all be tested.

/** Rows that pass every test, and for each test the rows that pass all the others, so a filter can say what choosing it would leave. */
export function sift<T, K extends string>(rows: T[], tests: Record<K, (row: T) => boolean>): { rows: T[]; but: Record<K, T[]> } {
  const names = Object.keys(tests) as K[];
  const but = Object.fromEntries(names.map((k) => [k, [] as T[]])) as Record<K, T[]>;
  const all: T[] = [];
  for (const row of rows) {
    const failed = names.filter((k) => !tests[k](row));
    if (!failed.length) { all.push(row); for (const k of names) but[k].push(row); } else if (failed.length === 1) but[failed[0]].push(row);
  }
  return { rows: all, but };
}

/** How many rows there are of each. */
export function tally<T, V>(rows: T[], of: (row: T) => V): Map<V, number> {
  const out = new Map<V, number>();
  for (const row of rows) { const v = of(row); out.set(v, (out.get(v) ?? 0) + 1); }
  return out;
}

export type Sort = { key: string; down?: boolean };
const order = new Intl.Collator('en-AU', { numeric: true, sensitivity: 'base' });
export const byWords = (a: string, b: string): number => order.compare(a, b);

/** Port 9 comes before port 10, and rows with nothing to go by come last whichever way it is sorted. */
export function sortBy<T>(rows: T[], by: (row: T) => string | number | null, down = false): T[] {
  const way = down ? -1 : 1;
  return rows.map((row) => ({ row, v: by(row) ?? '' })).sort(({ v: x }, { v: y }) => {
    if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1;
    return way * (typeof x === 'number' && typeof y === 'number' ? x - y : byWords(String(x), String(y)));
  }).map((x) => x.row);
}

/** Drawn a little past both edges of the screen, and moved in steps, so scrolling rarely has to draw anything. */
const SPARE = 14;
const STEP = 8;
/** Up to this many are all drawn, so the browser's own Find and a screen reader can reach every one. */
const WHOLE = 150;
/** Which rows to draw when `above` pixels of the list have scrolled past the top of a screen `tall` pixels high. */
export function rowsInView(above: number, tall: number, rowHeight: number, total: number): { from: number; to: number } {
  if (total <= WHOLE) return { from: 0, to: total };
  if (!(rowHeight > 0)) return { from: 0, to: Math.min(total, SPARE) };
  const first = Math.floor(Math.max(0, above) / rowHeight);
  const last = Math.ceil(Math.max(0, above + tall) / rowHeight);
  const from = Math.floor(Math.max(0, first - SPARE) / STEP) * STEP;
  const to = Math.ceil((last + SPARE) / STEP) * STEP;
  return { from: Math.min(from, Math.max(0, total - 1)), to: Math.min(total, to) };
}

/** Everything between two rows, for holding Shift. */
export function between<T extends { id: string }>(rows: T[], a: string | null, b: string): string[] {
  const [i, j] = [rows.findIndex((r) => r.id === a), rows.findIndex((r) => r.id === b)];
  if (j < 0) return [];
  return i < 0 ? [b] : rows.slice(Math.min(i, j), Math.max(i, j) + 1).map((r) => r.id);
}

/** 'saltbush-brewing-devices.csv': plain letters only, so every computer can save it. Matches what the server calls a saved site. */
export function fileName(name: string, end: string): string {
  const plain = name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${plain || 'site'}${end}`;
}
