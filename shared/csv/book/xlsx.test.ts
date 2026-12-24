import { describe, expect, it } from 'vitest';
import type { Grid } from '../table.ts';
import { openBook } from './open.ts';
import { columnName, read, rowsOf, troubleWith, xlsxFiles, zipOf } from './test-kit.ts';

/** Each row as its number and its cells. */
const cellsOf = (grid: Grid): [number, string[]][] => grid.rows.map((r) => [r.n, r.cells]);
const one = async (data: string, extra: Parameters<typeof xlsxFiles>[1] = {}, after = ''): Promise<[number, string[]][]> => cellsOf(await read(xlsxFiles([{ name: 'Sheet1', data, after }], extra)));

describe('an Excel workbook', () => {
  it('reads shared words, in one run or several, without how to say them', async () => {
    const strings = '<si><t>From device</t></si><si><r><t>Core</t></r><r><rPr><b/></rPr><t xml:space="preserve"> switch</t></r></si><si><t>東京</t><rPh sb="0" eb="2"><t>トウキョウ</t></rPh><phoneticPr fontId="1"/></si><si><t>two_x000A_lines _x005F_x0041_</t></si><si/>';
    const row = [0, 1, 2, 3, 4, 99].map((s, i) => `<c r="${columnName(i)}1" t="s"><v>${s}</v></c>`).join('');
    expect(await one(`<row r="1" spans="1:6">${row}</row>`, { strings })).toEqual([[1, ['From device', 'Core switch', '東京', 'two\nlines _x0041_']]]);
  });
  it('reads words, numbers, yes and no, dates and what a formula came to', async () => {
    const styles = '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="00000"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="16"/></cellXfs>';
    const cells = ['<c t="inlineStr"><is><t>In place</t></is></c>', '<c><v>7.0</v></c>', '<c t="n"><v>0.30000000000000004</v></c>', '<c><v>123456789012</v></c>', '<c t="b"><v>1</v></c>', '<c t="b"><v>0</v></c>', '<c s="1"><v>46145</v></c>', '<c s="2"><v>12</v></c>', '<c s="3"><v>46054</v></c>', '<c t="str"><f>A1&amp;"!"</f><v>In place!</v></c>', '<c t="e"><f>1/0</f><v>#DIV/0!</v></c>', '<c><f>NOW()</f></c>', '<c t="d"><v>2026-05-03T09:30:00Z</v></c>', '<c><v>1.5E-7</v></c>'];
    expect(await one(`<row r="1">${cells.join('')}</row>`, { styles })).toEqual([[1, ['In place', '7', '0.3', '123456789012', 'TRUE', 'FALSE', '3 May 2026', '00012', '1-Feb', 'In place!', '', '', '3 May 2026 9:30', '0.00000015']]]);
  });
  it('counts years from 1904 where the workbook says so', async () => {
    const [styles, data] = ['<cellXfs><xf numFmtId="14"/></cellXfs>', '<row r="1"><c r="A1" s="0"><v>44683</v></c></row>'];
    expect(await one(data, { styles, book: '<workbookPr date1904="1"/>' })).toEqual([[1, ['3 May 2026']]]);
    expect(await one(data, { styles, book: '<workbookPr/>' })).toEqual([[1, ['2 May 2022']]]);
  });
  it('keeps the row numbers and columns people see when blank ones are left out', async () => {
    expect(await one('<row r="3"><c r="B3"><v>1</v></c><c r="E3"><v>2</v></c></row><row r="4"/><row r="5"><c r="A5" s="4"/></row><row r="90"><c r="AB90"><v>3</v></c></row>')).toEqual([[3, ['', '1', '', '', '2']], [90, [...Array.from({ length: 27 }, () => ''), '3']]]);
  });
  it('counts for itself when rows and cells don’t say where they are', async () => {
    expect(await one('<row><c><v>1</v></c><c><v>2</v></c></row><row/><row><c/><c><v>3</v></c></row>')).toEqual([[1, ['1', '2']], [3, ['', '3']]]);
    expect(await one('<row r="8"><c r="C8"><v>1</v></c><c><v>2</v></c></row><row><c><v>3</v></c></row>')).toEqual([[8, ['', '', '1', '2']], [9, ['3']]]);
  });
  it('gives the value of merged cells to the ones below, and not to the ones beside', async () => {
    const data = rowsOf([['Core switch', '1', 'x'], ['', '2', ''], ['', '3', ''], ['Till', '4', '']]);
    const after = '<mergeCells count="3"><mergeCell ref="A1:A3"/><mergeCell ref="C1:E2"/><mergeCell ref="A4:B9"/><mergeCell ref="nonsense"/></mergeCells>';
    expect(await one(data, {}, after)).toEqual([[1, ['Core switch', '1', 'x']], [2, ['Core switch', '2', 'x']], [3, ['Core switch', '3']], [4, ['Till', '4']]]);
  });
  it('reads files with a prefix on every tag, and links from the top of the zip', async () => {
    const files = xlsxFiles([{ name: 'Leads', data: rowsOf([['From', 'To'], ['A', 'B']]) }]);
    const dressed = Object.fromEntries(Object.entries(files).map(([name, xml]) => [name, name.startsWith('xl/w') && !name.endsWith('.rels') ? xml.replace(/<(\/?)(?=[a-z])/g, '<$1x:').replace('xmlns=', 'xmlns:x=') : xml.replace(/Target="(?=worksheets)/g, 'Target="/xl/').replace('Target="xl/', 'Target="/xl/')]));
    expect(dressed['xl/worksheets/sheet1.xml']).toContain('<x:row r="1"><x:c r="A1"');
    expect(cellsOf(await read(dressed))).toEqual([[1, ['From', 'To']], [2, ['A', 'B']]]);
  });
  it('finds a workbook that is somewhere else in the zip', async () => {
    const files = xlsxFiles([{ name: 'Leads', data: rowsOf([['From', 'To']]) }]);
    const moved = Object.fromEntries(Object.entries(files).map(([name, xml]) => [name.replace('xl/_rels/workbook', 'data/_rels/book').replace('xl/workbook', 'data/book'), xml.replace('xl/workbook.xml', './data/book.xml').replaceAll('"worksheets/', '"../xl/worksheets/')]));
    expect(cellsOf(await read(moved))).toEqual([[1, ['From', 'To']]]);
  });
  it('lists the sheets in order, says which are hidden and leaves out charts', async () => {
    const files = xlsxFiles([{ name: 'Tom &amp; Jo', data: '' }, { name: 'Old', data: '', state: 'hidden' }, { name: 'Lists', data: '', state: 'veryHidden' }, { name: 'Chart', data: '' }, { name: 'Leads', data: '', state: 'visible' }]);
    files['xl/_rels/workbook.xml.rels'] = files['xl/_rels/workbook.xml.rels'].replace(/worksheet"( Target="worksheets\/sheet4)/, 'chartsheet"$1');
    const book = await openBook(await zipOf(files));
    expect(book!.sheets.map((s) => [s.name, s.hidden])).toEqual([['Tom & Jo', false], ['Old', true], ['Lists', true], ['Leads', false]]);
  });
  it('puts rows back in order, and ignores what is far off to the right', async () => {
    const wide = `<row r="1">${Array.from({ length: 300 }, (_, i) => `<c r="${columnName(i)}1"><v>${i}</v></c>`).join('')}<c r="XFD1"><v>9</v></c></row>`;
    const rows = await one(`<row r="5"><c><v>5</v></c></row>${wide}<row r="3"><c><v>3</v></c></row>`);
    expect(rows.map(([n, cells]) => [n, cells.length])).toEqual([[1, 200], [3, 1], [5, 1]]);
  });
  it('stops at the 50,000th row, and says which one it didn’t read', async () => {
    const data = Array.from({ length: 50_010 }, (_, i) => `<row r="${i + 2}"><c><v>${i}</v></c></row>`).join('');
    const { rows, cut } = await read(xlsxFiles([{ name: 'Long', data }]));
    expect([rows.length, rows.at(-1)?.n, cut]).toEqual([50_000, 50_001, 50_002]);
  });
  it('is not held up by merged cells on top of one another', async () => {
    const data = Array.from({ length: 20_000 }, (_, i) => `<row r="${i + 1}"><c><v>${i}</v></c></row>`).join('');
    const started = performance.now();
    await one(data, {}, `<mergeCells>${'<mergeCell ref="A1:XFD1048576"/><mergeCell ref="CV1:CV1048576"/>'.repeat(20_000)}</mergeCells>`);
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it('says what is wrong with one that has parts missing or changed', async () => {
    const files = xlsxFiles([{ name: 'Leads', data: rowsOf([['From', 'To']]) }]);
    const without = (name: string): Record<string, string> => Object.fromEntries(Object.entries(files).filter(([n]) => n !== name));
    expect(await troubleWith(await zipOf(files))).toBe('fine');
    expect(await troubleWith(await zipOf(without('_rels/.rels')))).toBe('fine');
    for (const name of ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/worksheets/sheet1.xml']) expect([name, await troubleWith(await zipOf(without(name)))]).toEqual([name, 'damaged']);
    for (const data of ['<row r="1">', '<row r="9999999"/>', '<row r="1"><c></row></c>', '<!DOCTYPE x [<!ENTITY a "b">]>']) expect([data, await troubleWith(await zipOf(xlsxFiles([{ name: 'A', data }])))]).toEqual([data, 'damaged']);
    expect(await troubleWith(await zipOf({ ...files, 'xl/_rels/workbook.xml.rels': files['xl/_rels/workbook.xml.rels'].replace('worksheets/sheet1', 'worksheets/%zz') }))).toBe('damaged');
  });
  it('never hangs or fails in a way of its own, wherever the file is cut off', async () => {
    const whole = await zipOf(xlsxFiles([{ name: 'Leads', data: rowsOf([['From', 'To'], ['A', 'B']]) }]));
    for (let length = 0; length < whole.length; length++) {
      const said = await troubleWith(whole.slice(0, length));
      expect([length, said]).toEqual([length, length < 4 ? 'not a workbook' : 'damaged']);
    }
  });
});
