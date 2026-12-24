import { describe, expect, it } from 'vitest';
import type { Grid } from '../table.ts';
import { openBook } from './open.ts';
import { odsFiles, read, troubleWith, zipOf } from './test-kit.ts';

const cellsOf = (grid: Grid): [number, string[]][] => grid.rows.map((r) => [r.n, r.cells]);
const word = (s: string, more = ''): string => `<table:table-cell office:value-type="string"${more}><text:p>${s}</text:p></table:table-cell>`;
const float = (value: string, shown: string): string => `<table:table-cell office:value-type="float" office:value="${value}"><text:p>${shown}</text:p></table:table-cell>`;
const row = (cells: string, more = ''): string => `<table:table-row${more}>${cells}</table:table-row>`;
const table = (rows: string, name = 'Sheet1', style = 'ta1'): string => `<table:table table:name="${name}" table:style-name="${style}"><table:table-column table:number-columns-repeated="1024"/>${rows}</table:table>`;
const one = async (rows: string): Promise<[number, string[]][]> => cellsOf(await read(odsFiles(table(rows))));

describe('a LibreOffice workbook', () => {
  it('reads words, with spaces, tabs, lines, links and changes of look inside them', async () => {
    const odd = '<table:table-cell office:value-type="string"><text:p>Core<text:s/>switch<text:s text:c="2"/><text:span text:style-name="T1">B</text:span></text:p><text:p>see <text:a href="x">the map</text:a><text:tab/>now<text:line-break/>then</text:p></table:table-cell>';
    expect(await one(row(word('From') + word('R&amp;D') + odd))).toEqual([[1, ['From', 'R&D', 'Core switch  B\nsee the map\tnow\nthen']]]);
  });
  it('reads numbers as they are shown, without the ways of writing them that differ by country', async () => {
    const all: [string, string, string][] = [['7', '7', '7'], ['7', '7,00', '7.00'], ['1234', '1.234', '1234'], ['1234.5', '1 234,50', '1234.50'], ['12', '00012', '00012'], ['12', 'SW-012', 'SW-012'], ['123456789012', '1.23456789012E+11', '123456789012'], ['2.5', '2.5', '2.5'], ['-4', '-4', '-4'], ['5', '###', '5'], ['0.1', '', '0.1'], ['5551234', '555-1234', '555-1234']];
    expect(await one(row(all.map(([value, shown]) => float(value, shown)).join('')))).toEqual([[1, all.map(([, , as]) => as)]]);
  });
  it('reads dates, yes and no, and leaves out what went wrong in a formula', async () => {
    const cells = '<table:table-cell office:value-type="date" office:date-value="2026-05-03"><text:p>03.05.26</text:p></table:table-cell><table:table-cell office:value-type="date" office:date-value="2026-05-03T09:30:00.000000000"><text:p>x</text:p></table:table-cell><table:table-cell office:value-type="boolean" office:boolean-value="true"><text:p>WAHR</text:p></table:table-cell><table:table-cell office:value-type="percentage" office:value="0.5"><text:p>50%</text:p></table:table-cell><table:table-cell table:formula="of:=1/0" office:value-type="string" office:string-value="" calcext:value-type="error"><text:p>#DIV/0!</text:p></table:table-cell><table:table-cell office:value-type="float" office:value="0" calcext:value-type="error"><text:p>Err:502</text:p></table:table-cell><table:table-cell office:value-type="string" office:string-value="Said only here"/>';
    expect(await one(row(cells))).toEqual([[1, ['3 May 2026', '3 May 2026 9:30', 'TRUE', '50%', '', '', 'Said only here']]]);
  });
  it('costs nothing to skip a million empty rows, and keeps the row numbers', async () => {
    const blank = '<table:table-cell table:number-columns-repeated="1024"/>';
    const started = performance.now();
    expect(await one(row(word('a') + '<table:table-cell table:number-columns-repeated="3"/>' + word('b') + blank) + row(blank, ' table:number-rows-repeated="4"') + row(word('c')) + row(blank, ' table:number-rows-repeated="1048570"'))).toEqual([[1, ['a', '', '', '', 'b']], [6, ['c']]]);
    expect(performance.now() - started).toBeLessThan(500);
  });
  it('writes out rows and cells that are the same as the one before', async () => {
    expect(await one(row(word('x', ' table:number-columns-repeated="3"'), ' table:number-rows-repeated="2"') + row(word('y')))).toEqual([[1, ['x', 'x', 'x']], [2, ['x', 'x', 'x']], [3, ['y']]]);
    const { rows, cut } = await read(odsFiles(table(row(word('x', ' table:number-columns-repeated="16384"'), ' table:number-rows-repeated="1048576"'))));
    expect([rows.length, rows[0].cells.length, cut]).toEqual([50_000, 200, 50_001]);
  });
  it('gives the value of merged cells to the ones below, and not to the ones beside', async () => {
    const top = word('Core switch', ' table:number-rows-spanned="2" table:number-columns-spanned="2"') + '<table:covered-table-cell/>' + word('1');
    expect(await one(row(top) + row('<table:covered-table-cell table:number-columns-repeated="2"/>' + word('2')) + row(word('Till')))).toEqual([[1, ['Core switch', '', '1']], [2, ['Core switch', '', '2']], [3, ['Till']]]);
  });
  it('reads rows inside groups and headings, and leaves out comments, pictures and linked tables', async () => {
    const noted = '<table:table-cell office:value-type="string"><office:annotation><dc:date xmlns:dc="d">2026</dc:date><text:p>Ask Priya</text:p></office:annotation><draw:frame xmlns:draw="d"><draw:text-box><text:p>A box</text:p></draw:text-box></draw:frame><text:p>Till</text:p></table:table-cell>';
    const links = '<table:dde-links><table:dde-link><table:table><table:table-row><table:table-cell office:value-type="string"><text:p>Elsewhere</text:p></table:table-cell></table:table-row></table:table></table:dde-link></table:dde-links>';
    const book = await openBook(await zipOf(odsFiles(table(`<table:table-header-rows>${row(word('Name'))}</table:table-header-rows><table:table-row-group>${row(noted)}</table:table-row-group>`) + links)));
    expect(book!.sheets).toHaveLength(1);
    expect(cellsOf(await book!.sheets[0].read())).toEqual([[1, ['Name']], [2, ['Till']]]);
  });
  it('lists the sheets and says which are hidden', async () => {
    const styles = '<style:style style:name="ta1" style:family="table"><style:table-properties table:display="true"/></style:style><style:style style:name="ta2" style:family="table"><style:table-properties table:display="false" style:writing-mode="lr-tb"/></style:style>';
    const book = await openBook(await zipOf(odsFiles(table('', 'Leads') + table(row(word('x')), 'Old', 'ta2'), styles)));
    expect(book!.sheets.map((s) => [s.name, s.hidden])).toEqual([['Leads', false], ['Old', true]]);
  });

  it('says what is wrong with one that is locked, damaged or not a spreadsheet', async () => {
    const files = odsFiles(table(row(word('x'))));
    expect(await troubleWith(await zipOf(files, { stored: true }))).toBe('fine');
    const locked = { ...files, 'META-INF/manifest.xml': files['META-INF/manifest.xml'].replace('spreadsheet"/>', 'spreadsheet"><manifest:encryption-data/></manifest:file-entry>') };
    expect(await troubleWith(await zipOf({ ...locked, 'content.xml': 'z8#kq' }))).toBe('password');
    expect(await troubleWith(await zipOf({ mimetype: files.mimetype, 'META-INF/manifest.xml': '<x/>', 'encrypted-package': 'z8#kq' }))).toBe('password');
    expect(await troubleWith(await zipOf({ ...files, mimetype: 'application/vnd.oasis.opendocument.text' }))).toBe('document');
    expect(await troubleWith(await zipOf({ mimetype: files.mimetype }))).toBe('damaged');
    expect(await troubleWith(await zipOf({ ...files, 'content.xml': files['content.xml'].slice(0, -40) }))).toBe('damaged');
  });
  it('never hangs or fails in a way of its own, wherever the file is cut off', async () => {
    const whole = await zipOf(odsFiles(table(row(word('From') + word('To')))));
    for (let length = 4; length < whole.length; length++) expect([length, await troubleWith(whole.slice(0, length))]).toEqual([length, 'damaged']);
  });
});
