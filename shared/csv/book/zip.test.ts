import { describe, expect, it } from 'vitest';
import { deflate, zipOf, type Habits } from './test-kit.ts';
import { openZip } from './zip.ts';

const words = new TextDecoder();
const FILES = { 'a.txt': 'The kettle and the fermenter', 'xl/Deep/b.xml': '<b/>'.repeat(5000), 'empty.txt': '' };
const readAll = async (bytes: Uint8Array): Promise<Record<string, string>> => {
  const zip = openZip(bytes);
  const out: Record<string, string> = {};
  for (const name of zip.names()) out[name] = words.decode((await zip.read(name))!);
  return out;
};
const whyNot = async (work: () => unknown): Promise<string> => { try { await work(); return 'fine'; } catch (e) { return String((e as { why?: string }).why ?? e); } };

describe('reading a zip', () => {
  const habits: [string, Habits][] = [['packed', {}], ['stored', { stored: true }], ['written in one go', { streamed: true }], ['with a comment at the end', { comment: 'Saved on a Tuesday. '.repeat(3000) }], ['with something in front of it', { front: 'MZ, a program that unpacks itself' }], ['with the numbers for big zips', { big: true }], ['with those and something in front', { big: true, front: 'x'.repeat(99) }]];
  it.each(habits)('gets back every file, %s', async (_, how) => expect(await readAll(await zipOf(FILES, how))).toEqual(FILES));

  it('finds a file whatever capitals or slashes its name is written with', async () => {
    const zip = openZip(await zipOf({ 'XL/Workbook.xml': 'here', '/xl\\styles.xml': 'there' }));
    expect(words.decode((await zip.read('xl/workbook.xml'))!)).toBe('here');
    expect(words.decode((await zip.read('/xl/styles.xml'))!)).toBe('there');
    expect(await zip.read('xl/sheet9.xml')).toBeNull();
    expect(zip.has('xl/STYLES.xml')).toBe(true);
  });

  it('stops as soon as more comes out than the list of files said', async () => {
    const zip = openZip(await zipOf({ 'bomb.xml': new Uint8Array(5_000_000) }, { claim: () => 1000 }));
    expect(await whyNot(() => zip.read('bomb.xml'))).toBe('damaged');
  });
  it('has a limit on what comes out in all, however small the file is', async () => {
    const packed = await zipOf({ 'a.xml': new Uint8Array(150_000_000), 'b.xml': new Uint8Array(100_000_000) });
    expect(packed.length).toBeLessThan(400_000);
    const zip = openZip(packed);
    expect(await whyNot(() => zip.read('b.xml'))).toBe('fine');
    expect(await whyNot(() => zip.read('a.xml'))).toBe('too-big');
  });
  it('makes no room for a size that nobody could mean', async () => {
    const zip = openZip(await zipOf({ 'a.xml': 'small' }, { claim: () => 0xfffffff0 }));
    expect(await whyNot(() => zip.read('a.xml'))).toBe('too-big');
  });
  it('says so when a file in it has a password', async () => expect(await whyNot(async () => openZip(await zipOf(FILES, { locked: true })).read('a.txt'))).toBe('password'));

  it('never throws anything but its own error, wherever the file is cut off', async () => {
    const whole = await zipOf({ 'a.txt': 'The kettle', 'b.txt': 'The fermenter' }, { comment: 'Hi' });
    for (let length = 0; length < whole.length; length++) expect([length, await whyNot(() => readAll(whole.slice(0, length)))]).toEqual([length, 'damaged']);
  });
  it('notices any byte that changed on the way, or reads the same files', async () => {
    const whole = await zipOf({ 'a.txt': 'The kettle', 'b.txt': 'The fermenter' });
    for (let at = 0; at < whole.length; at++) {
      const changed = whole.slice();
      changed[at] ^= 0x55;
      const said = await whyNot(async () => { for (const text of Object.values(await readAll(changed))) if (!['The kettle', 'The fermenter'].includes(text)) throw new Error(`read ${text}`); });
      expect(['fine', 'damaged', 'password', 'too-big'], `byte ${at} gave ${said}`).toContain(said);
    }
  });
  it('is not taken in by the end of a zip inside a comment, or by noise', async () => {
    const inner = await zipOf({ 'a.txt': 'inner' });
    expect(await readAll(await zipOf(FILES, { stored: true, comment: 'PK\u0005\u0006 is how a zip ends' }))).toEqual(FILES);
    expect(await readAll(await zipOf({ 'inner.zip': inner }, { stored: true })).then((x) => Object.keys(x))).toEqual(['inner.zip']);
    let seed = 7;
    const noise = (n: number): Uint8Array => Uint8Array.from({ length: n }, () => (seed = (seed * 48271) % 0x7fffffff) & 0xff);
    for (let i = 0; i < 200; i++) expect(await whyNot(() => readAll(noise(i * 3)))).toBe('damaged');
    expect((await deflate(noise(100))).length).toBeGreaterThan(50);
  });
});
