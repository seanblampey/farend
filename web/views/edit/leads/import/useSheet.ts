import { useEffect, useState } from 'react';
import type { PlanOptions } from '../../../../../shared/csv.ts';
import type { Site } from '../../../../../shared/schema.ts';
import { askReader, type Asker } from './ask.ts';
import type { Given, Opened } from './reader.ts';
import type { Reading } from './reading.ts';
import type { Why } from './sheet-file.ts';

export type Source = { /** What to call it: a file name, or 'Pasted rows'. */ name: string; given: Given };
type Book = { source: Source; ask: Asker; opened: Opened | { why: Why }; sheet: number; options: PlanOptions };
type Got = { book: Book; site: Site; is: Reading | { why: Why } };

const NONE: Opened['sheets'] = [];

/** Opens a spreadsheet and reads one sheet of it against the record as it is now, and again whenever the record or somebody's choices change. */
export function useSheet(site: Site, source: Source | null) {
  const [book, setBook] = useState<Book | null>(null);
  const [got, setGot] = useState<Got | null>(null);
  const mine = book?.source === source ? book : null;

  useEffect(() => {
    if (!source) return;
    const ask = askReader();
    void ask.open(source.given).then((opened) => setBook({ source, ask, opened, sheet: 'why' in opened ? 0 : opened.first, options: {} }));
    return () => ask.stop();
  }, [source]);
  useEffect(() => {
    if (mine && !('why' in mine.opened)) void mine.ask.read(site, mine.sheet, mine.options).then((is) => setGot({ book: mine, site, is }));
  }, [mine, site]);

  const opened = mine && !('why' in mine.opened) ? mine.opened : null;
  const last = got?.book.source === source ? got : null;
  return {
    /** Every sheet in the workbook, once it is open. */
    sheets: opened?.sheets ?? NONE,
    sheet: mine?.sheet ?? 0,
    options: mine?.options ?? {},
    reading: last && !('why' in last.is) ? last.is : null,
    /** Why it can't be read, or this sheet of it. */
    why: mine && 'why' in mine.opened ? mine.opened.why : last && 'why' in last.is ? last.is.why : null,
    /** What is here is missing or out of date. */
    busy: !!source && !(mine && 'why' in mine.opened) && (!mine || last?.book !== mine || last.site !== site),
    pick: (sheet: number): void => setBook((b) => b && { ...b, sheet, options: {} }),
    change: (options: PlanOptions): void => setBook((b) => b && { ...b, options: { ...b.options, ...options } }),
    /** Reads it from the start again, with nothing to show until that is done. */
    again: (): void => { setGot(null); setBook((b) => b && { ...b }); },
  };
}
export type SheetState = ReturnType<typeof useSheet>;
