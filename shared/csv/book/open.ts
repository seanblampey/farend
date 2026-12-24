// Opening a file as a workbook, going by what is in it and not by what it is called.
import { hasBothEnds, hasNames, type Column } from '../columns.ts';
import { readKind } from '../kinds.ts';
import { remembering } from '../rules.ts';
import { openSheet } from '../sheet.ts';
import { tidy, type Grid } from '../table.ts';
import type { Book } from './cells.ts';
import { isOldOffice, whatIsInside } from './old-office.ts';
import { openOds } from './ods.ts';
import { BookError } from './trouble.ts';
import { mainPart, openXlsx } from './xlsx.ts';
import { openZip } from './zip.ts';

const isZip = (b: Uint8Array): boolean => b[0] === 0x50 && b[1] === 0x4b && ((b[2] === 3 && b[3] === 4) || (b[2] === 5 && b[3] === 6));

/** The workbook in a file, or null when it is text or something else altogether. Throws a BookError when it is one that can't be read. */
export async function openBook(bytes: Uint8Array): Promise<Book | null> {
  if (isOldOffice(bytes)) throw new BookError(whatIsInside(bytes));
  if (!isZip(bytes)) return null;
  const zip = openZip(bytes);
  const typed = new TextDecoder().decode(await zip.read('mimetype') ?? new Uint8Array());
  if (typed.startsWith('application/vnd.oasis.opendocument') || (zip.has('content.xml') && zip.has('META-INF/manifest.xml'))) {
    const manifest = new TextDecoder().decode(await zip.read('META-INF/manifest.xml') ?? new Uint8Array());
    if (/encryption-data|encrypted-package/.test(manifest) || zip.has('encrypted-package')) throw new BookError('password');
    if (typed && !/opendocument\.spreadsheet/.test(typed)) throw new BookError('document');
    return openOds(zip);
  }
  if (zip.has('_rels/.rels') || zip.has('[Content_Types].xml')) {
    const path = await mainPart(zip);
    if (/\.bin$/i.test(path)) throw new BookError('binary');
    if (!/^\/?xl\//i.test(path) && /^(word|ppt|visio)\//i.test(path)) throw new BookError('document');
    return openXlsx(zip, path);
  }
  throw new BookError(zip.names().some((name) => /(^|\/)index(\.zip|\/.*\.iwa)$/i.test(name)) ? 'numbers' : 'zip');
}

/** What a list of people wouldn't have. */
const GEAR = (['maker', 'model', 'ip', 'mac', 'hostname', 'serial', 'asset', 'firmware', 'rack', 'u'] as const).map((fact): Column => `device.${fact}`);
/** How sure it is that a sheet holds cables or devices: 2 when it does, 1 when it could be a list of anything with names, and 0 when it doesn't. */
function promise(grid: Grid): number {
  const { about, columns, under } = openSheet(grid);
  if (!under.length) return 0;
  if (about === 'cables') return hasBothEnds(columns) ? 2 : 0;
  if (!hasNames(columns)) return 0;
  const [kind] = columns.get('device.kind') ?? [];
  return GEAR.some((fact) => columns.has(fact)) || (kind !== undefined && under.some((r) => readKind(tidy(r.cells[kind] ?? '')))) ? 2 : 1;
}
/** The sheet to start with: the first one with cables or devices in it, and otherwise the first with anything at all. Hidden ones come last. */
export async function firstSheet({ sheets }: Book): Promise<number> {
  const inTurn = sheets.map((_, i) => i).sort((a, b) => Number(sheets[a].hidden) - Number(sheets[b].hidden) || a - b);
  let best = { i: inTurn[0], worth: -1 };
  for (const i of inTurn) {
    const grid = await sheets[i].read();
    const sure = remembering(() => promise(grid));
    // Sheets are hidden for a reason, so one is only used when there is nothing in the ones people can see.
    const worth = !grid.rows.length ? 0 : sheets[i].hidden ? [1, 3, 4][sure] : [2, 5, 6][sure];
    if (worth === 6) return i;
    if (worth > best.worth) best = { i, worth };
  }
  return best.i;
}
