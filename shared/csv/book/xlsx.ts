// Excel workbooks: .xlsx and .xlsm. Everybody who writes them does it a little differently, so nothing that may be left out is counted on.
import type { Grid } from '../table.ts';
import { once, Rows, type Book } from './cells.ts';
import { builtIn, dateWords, lookOf, seen, type Look } from './numbers.ts';
import { damaged } from './trouble.ts';
import { readXml, textOf } from './xml.ts';
import type { Zip } from './zip.ts';

type Related = { type: string; path: string };
const MOST_ROW = 1_048_576;
const isYes = (s: string): boolean => s === '1' || s === 'true' || s === 'on';
/** Excel writes characters that XML can't hold as '_x000D_'. */
const unescapeX = (s: string): string => (s.includes('_x') ? s.replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16))) : s);

/** Where a link leads: from the top of the zip when it starts with a slash, and otherwise from beside the file it is in. */
function follow(from: string, target: string): string {
  const parts = target.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const part of target.split('/')) if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part);
  try { return decodeURIComponent(parts.join('/')); } catch { return parts.join('/'); }
}

async function xmlAt(zip: Zip, path: string): Promise<string | null> {
  const bytes = await zip.read(path);
  return bytes && textOf(bytes);
}
/** What a file says it goes with, by id. */
async function relatedTo(zip: Zip, path: string): Promise<Map<string, Related>> {
  const slash = path.lastIndexOf('/') + 1;
  const xml = await xmlAt(zip, `${path.slice(0, slash)}_rels/${path.slice(slash)}.rels`);
  const out = new Map<string, Related>();
  if (xml) readXml(xml, { open: (tag) => { if (tag.name === 'Relationship' && tag.get('TargetMode') !== 'External') out.set(tag.get('Id'), { type: tag.get('Type').split('/').at(-1) ?? '', path: follow(path, tag.get('Target')) }); }, close: () => {}, text: () => {} });
  return out;
}

/** The file everything else hangs off. */
export async function mainPart(zip: Zip): Promise<string> {
  return [...(await relatedTo(zip, '')).values()].find((r) => r.type === 'officeDocument')?.path ?? 'xl/workbook.xml';
}

/** The words that cells share. Some are in several runs, each with a look of its own, and Japanese ones can come with how to say them. */
function readStrings(xml: string): string[] {
  const out: string[] = [];
  let [words, spoken, takes] = ['', 0, false];
  readXml(xml, {
    open: ({ name }) => { if (name === 'si') words = ''; else if (name === 'rPh') spoken++; else if (name === 't') takes = !spoken; },
    text: (s) => { if (takes) words += s; },
    close: (name) => { if (name === 't') takes = false; else if (name === 'rPh') spoken--; else if (name === 'si') out.push(unescapeX(words)); },
  });
  return out;
}

/** How each style shows a number. */
function readStyles(xml: string): Look[] {
  const own = new Map<number, Look>();
  const out: Look[] = [];
  let inCells = false;
  readXml(xml, {
    open: (tag) => {
      if (tag.name === 'numFmt') own.set(Number(tag.get('numFmtId')), lookOf(tag.get('formatCode')));
      else if (tag.name === 'cellXfs') inCells = true;
      else if (tag.name === 'xf' && inCells) { const id = Number(tag.get('numFmtId')); out.push(own.get(id) ?? builtIn(id)); }
    },
    close: (name) => { if (name === 'cellXfs') inCells = false; },
    text: () => {},
  });
  return out;
}

/** 'AB12' is column 27 of row 12. */
function placeOf(ref: string): { row: number; column: number } | null {
  const [, letters, digits] = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/i.exec(ref) ?? [];
  if (!letters) return null;
  return { row: Number(digits), column: [...letters.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 };
}

function isoDate(s: string): string {
  const d = new Date(/T/.test(s) ? `${s.replace(/Z$/, '')}Z` : `${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? s : dateWords(d, 'date-time');
}

function readSheet(xml: string, strings: string[], styles: Look[], from1904: boolean): Grid {
  const rows = new Rows();
  const plain: Look = { is: 'number', code: '' };
  let [n, column, type, style, value] = [0, -1, '', '', ''];
  let [takes, spoken, inData] = [false, 0, false];
  const words = (): string => {
    if (type === 's') return strings[Number(value)] ?? '';
    if (type === 'str' || type === 'inlineStr') return unescapeX(value);
    if (type === 'e' || !value.trim()) return ''; // '#N/A' and its friends say nothing about a cable
    if (type === 'b') return isYes(value.trim()) ? 'TRUE' : 'FALSE';
    if (type === 'd') return isoDate(value.trim());
    const number = Number(value);
    return Number.isNaN(number) ? value : seen(number, styles[Number(style || 0)] ?? plain, from1904);
  };
  readXml(xml, {
    done: () => rows.isFull,
    open: (tag) => {
      switch (tag.name) {
        case 'sheetData': inData = true; break;
        case 'row': {
          const said = Number(tag.get('r'));
          n = Number.isInteger(said) && said > 0 ? said : n + 1;
          if (n > MOST_ROW) throw damaged();
          column = -1;
          break;
        }
        case 'c': {
          const place = placeOf(tag.get('r'));
          column = place ? place.column : column + 1;
          [type, style, value] = [tag.get('t'), tag.get('s'), ''];
          break;
        }
        case 'v': takes = inData; break;
        case 'rPh': spoken++; break;
        case 't': takes = inData && !spoken; break;
        case 'mergeCell': {
          const [first, last] = tag.get('ref').split(':').map(placeOf);
          if (first && last) rows.merge(first.row, last.row, first.column);
          break;
        }
      }
    },
    text: (s) => { if (takes) value += s; },
    close: (name) => {
      if (name === 'v' || name === 't') takes = false;
      else if (name === 'rPh') spoken--;
      else if (name === 'c') rows.put(column, words());
      else if (name === 'row') rows.end(n);
      else if (name === 'sheetData') inData = false;
    },
  });
  return rows.grid();
}

export async function openXlsx(zip: Zip, path: string): Promise<Book> {
  const xml = await xmlAt(zip, path);
  if (!xml) throw damaged();
  const related = await relatedTo(zip, path);
  const partOf = async <T>(type: string, read: (xml: string) => T[]): Promise<T[]> => {
    const part = [...related.values()].find((r) => r.type === type);
    const words = part ? await xmlAt(zip, part.path) : null;
    return words ? read(words) : [];
  };
  const strings = once(() => partOf('sharedStrings', readStrings));
  const styles = once(() => partOf('styles', readStyles));
  const listed: { name: string; hidden: boolean; id: string }[] = [];
  let from1904 = false;
  readXml(xml, {
    open: (tag) => {
      if (tag.name === 'workbookPr') from1904 = isYes(tag.get('date1904'));
      if (tag.name === 'sheet') listed.push({ name: tag.get('name'), hidden: /hidden/i.test(tag.get('state')), id: tag.get('id') });
    },
    close: () => {}, text: () => {},
  });
  const sheets = listed.flatMap(({ name, hidden, id }) => {
    const part = related.get(id);
    if (!part) return [];
    const isTable = part.type === 'worksheet';
    return [{ name, hidden, isTable, read: once(async () => {
      if (!isTable) return new Rows().grid();
      const words = await xmlAt(zip, part.path);
      if (words === null) throw damaged();
      return readSheet(words, await strings(), await styles(), from1904);
    }) }];
  });
  if (!sheets.length) throw damaged();
  // A chart can have a tab of its own too, with nothing in it to read.
  return { sheets: sheets.some((s) => s.isTable) ? sheets.filter((s) => s.isTable) : sheets };
}
