import { describe, expect, it } from 'vitest';
import { Password } from '../../../shared/schema.ts';
import { bitsOfChoice, makePassphrase, pickBelow } from './passphrase.ts';
import { WORDS } from './words-list.ts';

const feed = (...numbers: number[]) => ({ getRandomValues: <T,>(box: T): T => { (box as unknown as Uint32Array)[0] = numbers.shift() ?? 0; return box; } });

describe('the word list', () => {
  it('has no word twice', () => {
    const seen = new Set<string>();
    expect(WORDS.filter((w) => seen.has(w) || !seen.add(w))).toEqual([]);
  });
  it('has only plain words that are quick to type', () => {
    expect(WORDS.filter((w) => !/^[a-z]{3,12}$/.test(w))).toEqual([]);
  });
  it('leaves out words that sound the same as each other', () => {
    const alike = [['bear', 'bare'], ['beach', 'beech'], ['flour', 'flower'], ['pear', 'pair'], ['night', 'knight'], ['sail', 'sale'], ['sun', 'son'], ['road', 'rode'], ['root', 'route'], ['blue', 'blew'], ['hour', 'our'], ['maize', 'maze']];
    for (const pair of alike) expect(pair.filter((w) => WORDS.includes(w)).length, pair.join(' and ')).toBeLessThan(2);
  });
});

describe('made-up passwords', () => {
  it('give at least 50 bits of choice', () => {
    expect(bitsOfChoice()).toBeGreaterThan(50);
  });
  it('are five words the server accepts', () => {
    for (let i = 0; i < 200; i++) {
      const made = makePassphrase();
      const words = made.split('-');
      expect(words).toHaveLength(5);
      expect(words.every((w) => WORDS.includes(w))).toBe(true);
      expect(Password.safeParse(made).success).toBe(true);
    }
  });
  it('are different every time', () => {
    expect(new Set(Array.from({ length: 500 }, () => makePassphrase())).size).toBe(500);
  });
});

describe('picking', () => {
  it('reaches the first and the last', () => {
    expect(pickBelow(10, feed(0))).toBe(0);
    expect(pickBelow(10, feed(9))).toBe(9);
    expect(pickBelow(10, feed(12))).toBe(2);
  });
  it('throws away numbers that would favour the early words', () => {
    // 2 ** 32 is 4294967296, so the last six numbers only reach 0 to 5.
    expect(pickBelow(10, feed(4294967290, 4294967295, 7))).toBe(7);
    expect(pickBelow(10, feed(4294967289))).toBe(9);
  });
  it('uses every word about equally', () => {
    const seen = new Array<number>(8).fill(0);
    for (let i = 0; i < 8000; i++) seen[pickBelow(8)]++;
    for (const n of seen) expect(n).toBeGreaterThan(800);
  });
});
