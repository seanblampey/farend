// Builds small zips and workbooks in code, so that the project needs no binary files. Each writer has habits of its own, and the options copy them.
import type { Grid } from '../table.ts';
import { openBook } from './open.ts';

const utf8 = new TextEncoder();
const bytesOf = (x: string | Uint8Array): Uint8Array => (typeof x === 'string' ? utf8.encode(x) : x);
export function join(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}
/** Little-endian numbers: pairs of a value and how many bytes it takes. */
function record(...fields: [number, number][]): Uint8Array {
  const out: number[] = [];
  for (const [value, size] of fields) for (let i = 0; i < size; i++) out.push(Math.floor(value / 2 ** (8 * i)) & 0xff);
  return Uint8Array.from(out);
}
function crc(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; }
  return (c ^ 0xffffffff) >>> 0;
}
export async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
}

export type Habits = {
  /** Copies files in as they are. */
  stored?: boolean;
  /** Writes sizes after each file and not in front of it, the way programs do that never go back. */
  streamed?: boolean;
  /** Uses the records for zips over 4 GB, whatever the size. */
  big?: boolean;
  /** Says that every file is locked with a password. */
  locked?: boolean;
  front?: string;
  comment?: string;
  /** Changes what the list of files says about a size. */
  claim?: (name: string, size: number) => number;
};
export async function zipOf(files: Record<string, string | Uint8Array>, habits: Habits = {}): Promise<Uint8Array> {
  const front = bytesOf(habits.front ?? '');
  const [bodies, list]: [Uint8Array[], Uint8Array[]] = [[], []];
  const flags = (habits.streamed ? 8 : 0) + (habits.locked ? 1 : 0);
  let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const [label, plain] = [bytesOf(name), bytesOf(content)];
    const packed = habits.stored ? plain : await deflate(plain);
    const [method, sum, size] = [habits.stored ? 0 : 8, crc(plain), habits.claim?.(name, plain.length) ?? plain.length];
    const known: [number, number][] = habits.streamed ? [[0, 4], [0, 4], [0, 4]] : [[sum, 4], [packed.length, 4], [size, 4]];
    const body = join(record([0x04034b50, 4], [20, 2], [flags, 2], [method, 2], [0, 4], ...known, [label.length, 2], [0, 2]), label, packed, habits.streamed ? record([0x08074b50, 4], [sum, 4], [packed.length, 4], [size, 4]) : new Uint8Array());
    const extra = habits.big ? record([1, 2], [24, 2], [size, 8], [packed.length, 8], [at, 8]) : new Uint8Array();
    const sizes: [number, number][] = habits.big ? [[0xffffffff, 4], [0xffffffff, 4]] : [[packed.length, 4], [size, 4]];
    list.push(join(record([0x02014b50, 4], [20, 2], [20, 2], [flags, 2], [method, 2], [0, 4], [sum, 4], ...sizes, [label.length, 2], [extra.length, 2], [0, 2], [0, 2], [0, 2], [0, 4], [habits.big ? 0xffffffff : at, 4]), label, extra));
    bodies.push(body);
    at += body.length;
  }
  const [directory, comment] = [join(...list), bytesOf(habits.comment ?? '')];
  const [count, length, start] = [list.length, directory.length, at];
  const big = habits.big ? [record([0x06064b50, 4], [44, 8], [45, 2], [45, 2], [0, 4], [0, 4], [count, 8], [count, 8], [length, 8], [start, 8]), record([0x07064b50, 4], [0, 4], [start + length, 8], [1, 4])] : [];
  const end = record([0x06054b50, 4], [0, 4], ...(habits.big ? [[0xffff, 2], [0xffff, 2], [0xffffffff, 4], [0xffffffff, 4]] : [[count, 2], [count, 2], [length, 4], [start, 4]]) as [number, number][], [comment.length, 2]);
  return join(front, ...bodies, directory, ...big, end, comment);
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rels = (...all: [id: string, type: string, target: string][]): string => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${all.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
/** The files of an .xlsx, from the rows of each sheet as XML. */
export function xlsxFiles(sheets: { name: string; data: string; after?: string; state?: string }[], extra: { strings?: string; styles?: string; book?: string } = {}): Record<string, string> {
  return {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    '_rels/.rels': rels(['rId1', 'officeDocument', 'xl/workbook.xml'], ['rId2', 'extended-properties', 'docProps/app.xml']),
    'xl/workbook.xml': `${HEAD}<workbook ${MAIN} xmlns:r="${REL}">${extra.book ?? ''}<sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}"${s.state ? ` state="${s.state}"` : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': rels(...sheets.map((_, i): [string, string, string] => [`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`]), ['rId90', 'styles', 'styles.xml'], ['rId91', 'sharedStrings', 'sharedStrings.xml']),
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, `${HEAD}<worksheet ${MAIN}><sheetData>${s.data}</sheetData>${s.after ?? ''}</worksheet>`])),
    ...(extra.styles ? { 'xl/styles.xml': `${HEAD}<styleSheet ${MAIN}>${extra.styles}</styleSheet>` } : {}),
    ...(extra.strings ? { 'xl/sharedStrings.xml': `${HEAD}<sst ${MAIN}>${extra.strings}</sst>` } : {}),
  };
}
const escape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const columnName = (i: number): string => (i < 26 ? '' : columnName(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
/** Rows of plain words as the XML of a sheet, starting from a row number. */
export const rowsOf = (rows: string[][], from = 1): string => rows.map((cells, y) => `<row r="${from + y}">${cells.map((c, x) => (c ? `<c r="${columnName(x)}${from + y}" t="inlineStr"><is><t>${escape(c)}</t></is></c>` : '')).join('')}</row>`).join('');

/** The files of an .ods, from the XML of its tables. */
export function odsFiles(tables: string, styles = ''): Record<string, string> {
  const names = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:calcext="urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0"';
  return {
    mimetype: 'application/vnd.oasis.opendocument.spreadsheet',
    'META-INF/manifest.xml': `${HEAD}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/></manifest:manifest>`,
    'content.xml': `${HEAD}<office:document-content ${names} office:version="1.3"><office:automatic-styles>${styles}</office:automatic-styles><office:body><office:spreadsheet>${tables}</office:spreadsheet></office:body></office:document-content>`,
  };
}

/** An old Office container with these names in its list of contents. */
export function oldOffice(...names: string[]): Uint8Array {
  const entry = (name: string): Uint8Array => { const out = new Uint8Array(128); [...name].forEach((c, i) => { out[i * 2] = c.charCodeAt(0); }); out[64] = (name.length + 1) * 2; return out; };
  const head = new Uint8Array(512);
  head.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  return join(head, new Uint8Array(1024), ...['Root Entry', ...names].map(entry), new Uint8Array(4096));
}

export async function read(files: Record<string, string | Uint8Array>, sheet = 0, habits: Habits = {}): Promise<Grid> {
  const book = await openBook(await zipOf(files, habits));
  return book!.sheets[sheet].read();
}
/** What went wrong with a file, or 'fine'. */
export async function troubleWith(bytes: Uint8Array): Promise<string> {
  try {
    const book = await openBook(bytes);
    for (const sheet of book?.sheets ?? []) await sheet.read();
    return book ? 'fine' : 'not a workbook';
  } catch (error) {
    return error instanceof Error && 'why' in error ? String(error.why) : `threw ${String(error)}`;
  }
}
