import { describe, expect, it } from 'vitest';
import { oldOffice, rowsOf, xlsxFiles, zipOf } from '../../../../../shared/csv/book/test-kit.ts';
import { demoSite } from '../../../../../shared/demo/site.ts';
import { createReader, type Opened } from './reader.ts';
import type { Reading } from './reading.ts';

const site = demoSite();
const file = (name: string, ...parts: (string | Uint8Array)[]): File => new File(parts as BlobPart[], name);
const book = async (...sheets: { name: string; rows: string[][]; hidden?: boolean }[]): Promise<File> =>
  file('network.xlsx', await zipOf(xlsxFiles(sheets.map((s) => ({ name: s.name, data: rowsOf(s.rows), state: s.hidden ? 'hidden' : undefined })))));
const open = (f: File): Promise<Opened | { why: string }> => createReader().open({ file: f });

const DEVICES = { name: 'Gear', rows: [['Name', 'Kind', 'Serial number'], ['Bar TV', 'TV', 'TV-9']] };
const CABLES = { name: 'Leads', rows: [['From device', 'From port', 'To device'], ['Core switch', '20', 'Bar TV']] };

describe('opening a file', () => {
  it('reads one saved as text', async () => {
    const reader = createReader();
    expect(await reader.open({ file: file('cables.csv', 'From device,From port,To device\nCore switch,20,Café till') })).toEqual({ sheets: [{ name: '', hidden: false }], first: 0 });
    expect(await reader.read(site, 0, {})).toMatchObject({ about: 'cables', leads: [{ b: { name: 'Café till' } }] });
  });
  it('reads a workbook, and starts with the sheet that is about cables or devices', async () => {
    const reader = createReader();
    const opened = await reader.open({ file: await book({ name: 'Front page', rows: [['Saltbush Brewing']] }, { ...CABLES, name: 'Old leads', hidden: true }, CABLES, DEVICES) }) as Opened;
    expect(opened.sheets).toEqual([{ name: 'Front page', hidden: false }, { name: 'Old leads', hidden: true }, { name: 'Leads', hidden: false }, { name: 'Gear', hidden: false }]);
    expect(opened.first).toBe(2);
    expect(await reader.read(site, 2, {})).toMatchObject({ about: 'cables', leads: [{ a: { port: '20' }, b: { name: 'Bar TV' } }] });
    expect(await reader.read(site, 3, {})).toMatchObject({ about: 'devices', devices: [{ name: 'Bar TV', kind: 'tv' }] });
    expect(await reader.read(site, 0, {})).toMatchObject({ stuck: 'columns' });
  });
  it('goes by the choices somebody made', async () => {
    const reader = createReader();
    await reader.open({ text: 'Von\tBuchse\tNach\nCore switch\t20\tBar TV' });
    expect((await reader.read(site, 0, {}) as Reading).leads).toEqual([]);
    expect(await reader.read(site, 0, { columns: ['from.device', 'from.port', 'to.device'] })).toMatchObject({ leads: [{ b: { name: 'Bar TV' } }] });
  });
});

describe('a file that is no use', () => {
  it.each([
    ['a photo', () => file('rack.png', Uint8Array.from([0x89, 0x50, 0x4E, 0x47, 13, 10])), 'picture'],
    ['nothing in it', () => file('cables.csv'), 'empty'],
    ['only empty lines in it', () => file('cables.csv', '\uFEFF\r\n  \r\n'), 'empty'],
    ['a workbook that was cut short', async () => file('cables.xlsx', (await zipOf(xlsxFiles([{ name: 'A', data: rowsOf(CABLES.rows) }]))).slice(0, 700)), 'damaged'],
    ['a workbook with a password', () => file('cables.xlsx', oldOffice('EncryptedPackage', 'EncryptionInfo')), 'password'],
    ['a workbook from before 2007', () => file('cables.xls', oldOffice('Workbook')), 'old'],
    ['a letter', async () => file('letter.docx', await zipOf({ '[Content_Types].xml': '<Types/>', '_rels/.rels': '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>', 'word/document.xml': '<w/>' })), 'document'],
    ['several files in one', async () => file('all.zip', await zipOf({ 'a.txt': 'a', 'b.txt': 'b' })), 'zip'],
  ])('says why with %s', async (_name, make, why) => expect(await open(await make())).toEqual({ why }));

  it('never reads all of something huge', async () => {
    let read = 0;
    const huge = { name: 'holiday.csv', type: '', size: 9e9, slice: (_from: number, to: number) => { read = to; return new Blob(['a,b']); }, arrayBuffer: () => { throw new Error('all of it'); } } as unknown as File;
    expect(await open(huge)).toEqual({ why: 'too-big' });
    expect(read).toBeLessThan(10_000);
  });
  it('explains when the browser is not allowed to', async () => {
    const no = () => Promise.reject(new Error('NotReadableError'));
    expect(await open({ name: 'cables', type: '', size: 4096, slice: () => ({ arrayBuffer: no }) } as unknown as File)).toEqual({ why: 'gone' });
    // It was there a moment ago.
    expect(await open({ name: 'cables', type: '', size: 4096, slice: () => new Blob(['a,b']), arrayBuffer: no } as unknown as File)).toEqual({ why: 'gone' });
  });
  it('says so when a sheet in a good workbook can’t be read, and still reads the others', async () => {
    const files = xlsxFiles([{ name: 'Leads', data: rowsOf(CABLES.rows) }, { name: 'Broken', data: '' }]);
    files['xl/worksheets/sheet2.xml'] = '<worksheet><sheetData><row r="1"><c r="A1"><v>1</v>';
    const reader = createReader();
    const opened = await reader.open({ file: file('network.xlsx', await zipOf(files)) });
    expect(opened).toMatchObject({ first: 0 });
    expect(await reader.read(site, 0, {})).toMatchObject({ leads: [{ b: { name: 'Bar TV' } }] });
    expect(await reader.read(site, 1, {})).toEqual({ why: 'damaged' });
  });
});
