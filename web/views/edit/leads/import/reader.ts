// Opens a spreadsheet and reads it against a site. The same code runs in a worker, on the page when a worker can't start, and in the tests.
import { BookError, firstSheet, gridOf, openBook, type Book, type PlanOptions } from '../../../../../shared/csv.ts';
import type { Site } from '../../../../../shared/schema.ts';
import { readSheet, type Reading } from './reading.ts';
import { decode, whyNotOpen, type Why } from './sheet-file.ts';

/** A file as it was chosen, or the words that were pasted. */
export type Given = { file: File } | { text: string };
export type Opened = { /** The names are for people to choose from, so a CSV file has one without a name. */ sheets: { name: string; hidden: boolean }[]; /** The sheet to start with. */ first: number };
export type Reader = {
  open: (given: Given) => Promise<Opened | { why: Why }>;
  read: (site: Site, sheet: number, options: PlanOptions) => Promise<Reading | { why: Why }>;
};

/** Stops the work and says why. */
class Unreadable extends Error {
  why: Why;
  constructor(why: Why) { super(why); this.why = why; }
}
const reason = (e: unknown): { why: Why } => ({ why: e instanceof BookError || e instanceof Unreadable ? e.why : 'broken' });

function words(text: string): Book {
  if (!text.replace('\uFEFF', '').trim()) throw new Unreadable('empty');
  const grid = gridOf(text);
  return { sheets: [{ name: '', hidden: false, read: () => Promise.resolve(grid) }] };
}
/** Only the start of a file is read until it looks like a spreadsheet, however big it is. */
async function open(file: File): Promise<Book> {
  const bytes = async (part: Blob): Promise<Uint8Array> => { try { return new Uint8Array(await part.arrayBuffer()); } catch { throw new Unreadable('gone'); } };
  const why = whyNotOpen(file, await bytes(file.slice(0, 4096)));
  if (why) throw new Unreadable(why);
  const all = await bytes(file);
  const book = await openBook(all) ?? words(decode(all));
  if (!book.sheets.length) throw new Unreadable('damaged');
  return book;
}

export function createReader(): Reader {
  let book: Book | null = null;
  return {
    async open(given) {
      try {
        book = 'text' in given ? words(given.text) : await open(given.file);
        return { sheets: book.sheets.map(({ name, hidden }) => ({ name, hidden })), first: book.sheets.length > 1 ? await firstSheet(book) : 0 };
      } catch (e) { return reason(e); }
    },
    async read(site, sheet, options) {
      try { return readSheet(site, await (book as Book).sheets[sheet].read(), options); } catch (e) { return reason(e); }
    },
  };
}
