import { describe, expect, it } from 'vitest';
import { decode, openSheet, whyNotPasted, whyNotRead } from './sheet-file.ts';

const raw = (s: string): Uint8Array => Uint8Array.from([...s].map((ch) => ch.charCodeAt(0)));
const why = (name: string, bytes: Uint8Array, type = '') => whyNotRead({ name, type, size: bytes.length }, bytes);

describe('files that are not spreadsheets', () => {
  it.each([
    ['IMG_2031.JPG', raw('ÿØÿáabc'), 'image/jpeg', /photo/],
    ['cables.csv', raw('\u0089PNG\r\n\u001A\n'), 'text/csv', /photo/], // a picture with the wrong name
    ['rack.heic', raw('\u0000\u0000\u0000\u0018ftypheic'), '', /photo/],
    ['walkthrough.mov', raw('\u0000\u0000\u0000\u0018ftypqt  '), 'video/quicktime', /recording/],
    ['cabling.pdf', raw('%PDF-1.7'), 'application/pdf', /PDF/],
    ['cabling.xlsx', raw('PK\u0003\u0004abc'), '', /Excel.*Save as.*paste/],
    ['cabling.xls', raw('ÐÏ\u0011à¡'), '', /Excel/],
    ['cabling.numbers', raw('PK\u0003\u0004abc'), '', /Numbers.*Export/],
    ['cabling.ods', raw('PK\u0003\u0004abc'), '', /LibreOffice/],
    ['cabling.docx', raw('PK\u0003\u0004abc'), '', /document/],
    ['cabling.zip', raw('PK\u0003\u0004abc'), 'application/zip', /Unpack/],
    ['brewery.json', raw('{"farend":1,"exportedAt":'), 'application/json', /list of sites/],
    ['cables.csv', raw(''), 'text/csv', /empty/],
    ['tool.bin', raw('ab\u0000\u0001\u0002cd'), '', /CSV/],
  ])('says what to do with %s', (name, bytes, type, words) => expect(why(name, bytes, type)).toMatch(words));

  it('turns away something enormous', () => expect(whyNotRead({ name: 'a.csv', type: 'text/csv', size: 48 * 1024 * 1024 }, raw('From,To'))).toMatch(/48 MB/));
  it('lets a spreadsheet through, whatever it is called', () => {
    expect(why('cables.csv', raw('From device,To device\n'), 'text/csv')).toBeNull();
    expect(why('cables.txt', raw('From device\tTo device\n'), 'text/plain')).toBeNull();
    expect(why('cables.csv', raw('BMS controller,17\n'), 'application/vnd.ms-excel')).toBeNull(); // what Windows calls a CSV
    expect(why('cables.txt', Uint8Array.from([0xFF, 0xFE, 70, 0, 114, 0, 111, 0, 109, 0]))).toBeNull();
  });
});

describe('reading the words', () => {
  const words = 'Café switch,Zoë’s desk';
  it('copes with UTF-8, with or without a mark at the front', () => {
    expect(decode(new TextEncoder().encode(words))).toBe(words);
    expect(decode(new TextEncoder().encode(`﻿${words}`))).toBe(words);
  });
  it('copes with older Excel', () => expect(decode(Uint8Array.from([0x43, 0x61, 0x66, 0xE9, 0x20, 0x92]))).toBe('Café ’'));
  it('copes with Excel’s Unicode text', () => {
    const two = (s: string, mark: boolean) => Uint8Array.from([...(mark ? [0xFF, 0xFE] : []), ...[...s].flatMap((ch) => [ch.charCodeAt(0) & 255, ch.charCodeAt(0) >> 8])]);
    expect(decode(two(words, true))).toBe(words);
    expect(decode(two('From device\tTo device', false))).toBe('From device\tTo device');
  });
});

describe('opening a file', () => {
  const file = (name: string, ...parts: BlobPart[]) => new File(parts, name);
  it('hands back the words', async () => expect(await openSheet(file('cables.csv', 'From device,To device\nCafé switch,Till'))).toEqual({ text: 'From device,To device\nCafé switch,Till' }));
  it('gives advice instead of reading the wrong thing', async () => expect(await openSheet(file('rack.png', raw('\u0089PNG\r\n') as Uint8Array<ArrayBuffer>))).toMatchObject({ advice: expect.stringMatching(/photo/) }));
  it('sees that there is nothing in it, even with a few empty lines', async () => {
    expect(await openSheet(file('cables.csv'))).toMatchObject({ advice: expect.stringMatching(/empty/) });
    expect(await openSheet(file('cables.csv', '\uFEFF\r\n  \r\n'))).toMatchObject({ advice: expect.stringMatching(/empty/) });
  });
  it('never reads all of something huge', async () => {
    let read = 0;
    const huge = { name: 'holiday.csv', type: '', size: 9e9, slice: (_from: number, to: number) => { read = to; return new Blob(['a,b']); }, arrayBuffer: () => { throw new Error('all of it'); } } as unknown as File;
    expect(await openSheet(huge)).toMatchObject({ advice: expect.stringMatching(/far more than/) });
    expect(read).toBeLessThan(10_000);
  });
  it('explains when the browser is not allowed to', async () => {
    const gone = { name: 'cables', type: '', size: 4096, slice: () => ({ arrayBuffer: () => Promise.reject(new Error('NotReadableError')) }) } as unknown as File;
    expect(await openSheet(gone)).toMatchObject({ advice: expect.stringMatching(/couldn’t open/) });
  });
});

describe('pasted words', () => {
  it('takes rows from any spreadsheet', () => {
    expect(whyNotPasted('From device\tTo device\nCore switch\tTill')).toBeNull();
    expect(whyNotPasted('From device,To device')).toBeNull();
  });
  it('says what to copy when it is only one cell, or nothing', () => {
    expect(whyNotPasted('Core switch\n')).toMatch(/one cell/);
    expect(whyNotPasted(' \n')).toMatch(/nothing/);
  });
});
