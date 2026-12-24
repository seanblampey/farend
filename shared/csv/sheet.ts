// Opening a sheet: what separates the cells, which row holds the headings, what each row is about and what each column is for.
import { readIp, readMac } from './addresses.ts';
import { hasBothEnds, hasNames, put, startWith, type About, type Column, type Columns, type Said } from './columns.ts';
import { readDeviceHeadings } from './device-headings.ts';
import { isGiver, readCableHeadings } from './headings.ts';
import { isFoot, isTotal } from './marks.ts';
import { oursOf, wroteThis } from './ours.ts';
import { remembering, unguard } from './rules.ts';
import { isBlank, letterOf, split, tidy, type Grid, type Line } from './table.ts';

/** What somebody has said about a sheet. Whatever is left out is worked out from the sheet itself. */
export type SheetOptions = {
  /** What there is one of on each row. */
  about?: About;
  /** What each column holds, from left to right. The ones nobody has said anything about are worked out around the others. */
  columns?: Said;
  /** False when the row that looks like headings is already a cable or a device. */
  headings?: boolean;
};

export type Opened = {
  about: About;
  /** The row the headings are on, or 0 when the sheet has none. */
  top: number;
  heads: string[];
  columns: Columns;
  /** The rows under the headings that say something. */
  under: Line[];
  /** Saved from Farend, going by its headings. */
  ours: boolean;
  /** Whether Farend wrote a row, rather than somebody who filled the sheet in. */
  isOurs: (cells: string[]) => boolean;
  /** Something to show for each column, so that one without a heading can be told from the next. */
  examples: string[];
  grid: Grid;
};

/** How far down to look for headings. A title and a date above them are common. */
const DEEP = 15;
/** Enough of a column to see what sort of thing is in it. */
const SOME = 200;

/** A number, a date or an address is something in a sheet, and never the name of a column. */
const isData = (s: string): boolean => /^[\s\d.,:/+%-]*\d[\s\d.,:/+%-]*$/.test(s) || /^\d{1,2} \p{L}{3,9} \d{4}$/u.test(s) || /^https?:/i.test(s) || !!readMac(s) || !!readIp(s);
const nothing = (): string[] => [];
/** No heading is longer than this, whatever somebody has put in the file. */
const headings = (cells: string[]): string[] => cells.map((c) => tidy(c.slice(0, 400)).slice(0, 160));
/** How much a row reads like headings. */
function score(cells: string[]): number {
  const words = headings(cells);
  return Math.max(readCableHeadings(words).size, readDeviceHeadings(words, nothing).size) - 2 * words.filter((s) => s && isData(s)).length;
}
const topRows = (grid: Grid): Line[] => grid.rows.filter((r) => !isBlank(r.cells)).slice(0, DEEP);
/** The row that reads most like headings, or the widest when none does. The first of equals. */
function pickTop(rows: Line[]): { row: Line; score: number } | null {
  const scored = rows.map((row) => ({ row, score: score(row.cells) }));
  const best = scored.reduce<{ row: Line; score: number } | null>((a, b) => (b.score > (a?.score ?? 0) ? b : a), null);
  const width = (r: Line): number => r.cells.filter((c) => c.trim()).length;
  return best ?? scored.reduce<{ row: Line; score: number } | null>((a, b) => (a && width(a.row) >= width(b.row) ? a : b), null);
}

/** The cells of a file saved as text, whatever separates them. */
export function gridOf(input: string): Grid {
  let text = input.replace(/^\uFEFF/, '');
  const hint = /^sep=(.)\r?\n/i.exec(text);
  if (hint) text = text.slice(hint[0].length);
  let best = { separator: hint?.[1] ?? ',', score: 0, width: 1 };
  if (!hint) for (const separator of [',', ';', '\t']) {
    const rows = topRows(split(text.slice(0, 8000), separator));
    // Without any headings to go by, it is whatever makes the most columns.
    const [score, width] = [Math.max(0, pickTop(rows)?.score ?? 0), Math.max(0, ...rows.map((r) => r.cells.length))];
    if (score > best.score || (!score && !best.score && width > best.width)) best = { separator, score, width };
  }
  return split(text, best.separator);
}

/** With no headings to go by, only addresses are plain enough to be sure of. */
function plainColumns(width: number, valuesOf: (i: number) => string[], said: Said): Columns {
  const found = startWith(said);
  for (const [column, read] of [['device.mac', readMac], ['device.ip', readIp]] as const) {
    const all = Array.from({ length: width }, (_, i) => i).filter((i) => { const values = said[i] === undefined ? valuesOf(i) : []; return values.length > 0 && values.every(read); });
    if (all.length === 1) put(found, column, all[0]);
  }
  return found;
}

/** Cables when both ends of one can be found, unless the rest is what only a list of devices would have. */
function aboutWhat(cables: Columns, devices: Columns, heads: string[]): About {
  const isInventory = hasNames(devices) && (['maker', 'model', 'serial', 'asset', 'firmware'] as const).some((fact) => devices.has(`device.${fact}`));
  const hasPort = (['from', 'via', 'to'] as const).some((end) => cables.has(`${end}.port`));
  // What feeds each device is often only one more thing to know about it.
  if (isGiver(heads[cables.get('to.device')?.[0] ?? -1] ?? '') && hasNames(devices) && (isInventory || devices.has('device.u') || (!hasPort && devices.size > 1))) return 'devices';
  if (hasBothEnds(cables)) return isInventory && !(cables.has('to.device') && hasPort) ? 'devices' : 'cables';
  return hasNames(devices) && (devices.size > 1 || !cables.has('from.port')) ? 'devices' : 'cables';
}

export function openSheet(input: string | Grid, options: SheetOptions = {}): Opened {
  const grid = typeof input === 'string' ? gridOf(input) : input;
  const top = pickTop(topRows(grid));
  const hasHeadings = !!top && (options.headings ?? (top.score > 0 || !headings(top.row.cells).some(isData)));
  const heads = hasHeadings ? headings(top.row.cells) : [];
  const ours = oursOf(heads);
  const isOurs = ours ? wroteThis(heads, ours) : () => false;
  const all = (cells: string[]): string => headings(cells).join('\n').toLowerCase().trim();
  const same = hasHeadings ? all(top.row.cells) : '';
  const isRow = ({ n, cells }: Line): boolean => {
    if (n === grid.open || isBlank(cells)) return false;
    if (isOurs(cells)) return true;
    // Headings come round again in sheets put together from several pages, and many end with a total, or with when they were printed.
    const at = cells.findIndex((c) => c.trim());
    const first = tidy(cells[at]);
    return all(cells) !== same && !isTotal(first) && !(isFoot(first) && isBlank(cells.slice(at + 1)));
  };
  const under = top ? grid.rows.slice(grid.rows.indexOf(top.row) + (hasHeadings ? 1 : 0)).filter(isRow) : [];

  const width = grid.rows.reduce((most, r) => Math.max(most, r.cells.length), 0);
  const examples = Array.from({ length: width }, () => '');
  let left = width;
  for (const { cells } of under) { if (!left) break; cells.forEach((c, i) => { if (!examples[i] && c.trim()) { examples[i] = tidy(unguard(c)).slice(0, 80); left--; } }); }
  const known = new Map<number, string[]>();
  const valuesOf = (i: number): string[] => {
    if (!known.has(i)) known.set(i, under.slice(0, SOME).map((r) => tidy(unguard(r.cells[i] ?? ''))).filter(Boolean));
    return known.get(i) as string[];
  };

  const said = options.columns ?? [];
  const read = (said: Said): [cables: Columns, devices: Columns] => (hasHeadings ? [readCableHeadings(heads, said), readDeviceHeadings(heads, valuesOf, said)] : [startWith(said), plainColumns(width, valuesOf, said)]);
  const first = said.find((column) => column);
  const about = options.about ?? (first ? (first.startsWith('device.') ? 'devices' : 'cables') : aboutWhat(...read([]), heads));
  const columns = read(said)[about === 'cables' ? 0 : 1];
  // Whatever is spread over several columns reads from left to right, whoever said so.
  if (first) for (const at of columns.values()) at.sort((a, b) => a - b);
  return { about, top: hasHeadings ? top.row.n : 0, heads, columns, under, ours: !!ours, isOurs, examples, grid };
}

export type Layout = {
  about: About;
  /** The row the headings are on, or 0 when the sheet has none. */
  top: number;
  /** Every column with something in it, from left to right. `i` counts from 0, and `letter` is what a spreadsheet calls it. */
  headings: { i: number; letter: string; heading: string; as: Column | null; example: string }[];
  /** The first few rows under the headings, for a look at what is in the sheet. */
  first: { n: number; cells: string[] }[];
  row: (n: number) => string[];
};
/** How many rows are enough to recognise a sheet by. */
const A_FEW = 3;
/** What planCsv() takes each column of a sheet for, and the cells of any row, so that a page can show them before anything is saved. */
export function sheetLayout(input: string | Grid, options?: SheetOptions): Layout {
  const { about, top, heads, columns, examples, grid, under } = remembering(() => openSheet(input, options));
  const as = new Map([...columns].flatMap(([column, at]) => at.map((i): [number, Column] => [i, column])));
  let rows: Map<number, Line> | null = null;
  return {
    about, top,
    headings: examples.map((example, i) => ({ i, letter: letterOf(i), heading: heads[i] ?? '', as: as.get(i) ?? null, example })).filter((h) => h.heading || h.example),
    first: under.slice(0, A_FEW).map(({ n, cells }) => ({ n, cells: cells.map((c) => tidy(unguard(c.slice(0, 400))).slice(0, 160)) })),
    row: (n) => ((rows ??= new Map(grid.rows.map((r) => [r.n, r]))).get(n)?.cells ?? []).map(tidy),
  };
}
