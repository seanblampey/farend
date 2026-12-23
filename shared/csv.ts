// Spreadsheets in and out. STUB: being built.
import type { Op, Site } from './schema.ts';

export function cablesToCsv(_site: Site): string { return ''; }
export function devicesToCsv(_site: Site): string { return ''; }
export type CsvPlan = {
  ops: Op[];
  /** What will happen, in words: '12 cables and 3 new devices'. */
  summary: string;
  /** Rows that can't be used, with the spreadsheet row number and the reason. */
  problems: { row: number; message: string }[];
};
/** Reads a spreadsheet of connections and works out the changes, without making them. */
export function planCsv(_site: Site, _text: string): CsvPlan { return { ops: [], summary: '', problems: [] }; }
