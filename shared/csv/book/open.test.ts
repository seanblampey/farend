import { describe, expect, it } from 'vitest';
import { firstSheet, openBook } from './open.ts';
import { join, oldOffice, rowsOf, troubleWith, xlsxFiles, zipOf } from './test-kit.ts';

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);

describe('telling files apart by what is in them', () => {
  it('knows an old workbook from one with a password', async () => {
    expect(await troubleWith(oldOffice('Workbook', '\u0005SummaryInformation'))).toBe('old');
    expect(await troubleWith(oldOffice('Book'))).toBe('old');
    expect(await troubleWith(oldOffice('\u0006DataSpaces', 'EncryptionInfo', 'EncryptedPackage'))).toBe('password');
    expect(await troubleWith(oldOffice('WordDocument'))).toBe('document');
    expect(await troubleWith(oldOffice())).toBe('old-or-password');
    expect(await troubleWith(oldOffice('Workbook').slice(0, 700))).toBe('old-or-password');
  });
  it('knows other files that are zips underneath', async () => {
    const files = xlsxFiles([{ name: 'A', data: '' }]);
    const pointing = (at: string): Record<string, string> => ({ '_rels/.rels': files['_rels/.rels'].replace('xl/workbook.xml', at), [at]: '<x/>' });
    expect(await troubleWith(await zipOf(pointing('xl/workbook.bin')))).toBe('binary');
    expect(await troubleWith(await zipOf(pointing('word/document.xml')))).toBe('document');
    expect(await troubleWith(await zipOf(pointing('ppt/presentation.xml')))).toBe('document');
    expect(await troubleWith(await zipOf({ 'Index/Document.iwa': 'x', 'Index/Tables/DataList.iwa': 'x', 'preview.jpg': 'x' }))).toBe('numbers');
    expect(await troubleWith(await zipOf({ 'Index.zip': 'x', 'Metadata/Properties.plist': 'x' }))).toBe('numbers');
    expect(await troubleWith(await zipOf({ 'cables.csv': 'From,To' }))).toBe('zip');
    expect(await troubleWith(await zipOf({}))).toBe('zip');
  });
  it('leaves text and everything else to somebody else', async () => {
    for (const bytes of [new Uint8Array(), utf8('From,To\nA,B'), utf8('PK,To\nA,B'), utf8('%PDF-1.7'), Uint8Array.from([0x89, 0x50, 0x4e, 0x47])]) expect(await troubleWith(bytes)).toBe('not a workbook');
  });
  it('never throws anything of its own for noise that starts like a workbook', async () => {
    let seed = 11;
    const noise = (n: number): Uint8Array => Uint8Array.from({ length: n }, () => (seed = (seed * 48271) % 0x7fffffff) & 0xff);
    const starts = [Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Uint8Array.from([0x50, 0x4b, 3, 4])];
    for (let i = 0; i < 300; i++) expect(['old-or-password', 'damaged']).toContain(await troubleWith(join(starts[i % 2], noise(i * 11))));
  });
});

describe('the sheet to start with', () => {
  const cables = rowsOf([['From device', 'From port', 'To device', 'To port'], ['Core switch', '1', 'Till 1', '1']]);
  const devices = rowsOf([['Name', 'IP address', 'MAC'], ['Till 1', '10.20.0.31', '00:00:5e:00:53:31']]);
  const people = rowsOf([['Name', 'Phone', 'Role'], ['Priya', '5550 1234', 'Head brewer']]);
  const words = rowsOf([['This workbook is for the brewery network.'], ['Ask Priya before changing it.']]);
  const first = async (...sheets: [name: string, data: string, state?: string][]): Promise<string> => {
    const book = (await openBook(await zipOf(xlsxFiles(sheets.map(([name, data, state]) => ({ name, data, state }))))))!;
    return book.sheets[await firstSheet(book)].name;
  };
  it('is the first with cables or devices in it', async () => {
    expect(await first(['Read me', words], ['Cables', cables], ['Devices', devices])).toBe('Cables');
    expect(await first(['Blank', ''], ['Devices', devices], ['Cables', cables])).toBe('Devices');
  });
  it('is not a list of people when there is something better further on', async () => {
    expect(await first(['Contacts', people], ['Cables', cables])).toBe('Cables');
    expect(await first(['Contacts', people], ['Read me', words])).toBe('Contacts');
  });
  it('is a hidden one only when nothing people can see will do', async () => {
    expect(await first(['Cables 2019', cables, 'hidden'], ['Cables', cables])).toBe('Cables');
    expect(await first(['Read me', words], ['Data', cables, 'hidden'])).toBe('Data');
    expect(await first(['Old cables', cables, 'hidden'], ['Things', rowsOf([['Name', 'Location'], ['Till 1', 'Taproom']])])).toBe('Things');
    expect(await first(['Read me', words], ['Lists', words, 'hidden'])).toBe('Read me');
  });
  it('is the first with anything in it when none of them will do, and the first of all when they are blank', async () => {
    expect(await first(['Blank', ''], ['Read me', words])).toBe('Read me');
    expect(await first(['One', ''], ['Two', ''])).toBe('One');
  });
  it('isn’t one with headings and nothing under them', async () => expect(await first(['Template', rowsOf([['From device', 'To device']])], ['Cables', cables])).toBe('Cables'));
});
