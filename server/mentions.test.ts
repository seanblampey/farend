import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { dice } from '../shared/live/muddle.ts';
import { mentionsOf, wordsIn } from './mentions.ts';

/** The slow and obvious way: from the start of every word, every piece of what follows. */
function slowly(text: string, names: Set<string>): Set<string> {
  const [words, found] = [wordsIn(text), new Set<string>()];
  words.forEach((_, from) => {
    let before = '';
    for (const word of words.slice(from)) {
      for (let n = 1; n <= word.length; n++) {
        const name = before + word.slice(0, n);
        const isCutOff = n < word.length && (name.length < 6 || /^\d\d$/.test(word.slice(n - 1, n + 1)));
        if (names.has(name) && !isCutOff) found.add(name);
      }
      before += word;
    }
  });
  return found;
}

describe('names mentioned in a text', () => {
  it.each([
    ['bar', 'The bar', true], ['bar', 'behind-BAR', true], ['bar', 'Barrel room', false], ['bar', 'Minibar', false],
    ['till1', 'Till 1', true], ['till1', 'Till 12', false], ['till1', 'Still 1', false],
    ['saferoomcam', 'Old spot of Safe Room Camera', true], ['saferoomcam', 'unsafe room cam', false], ['10200', '10.20.0.4', true], ['1020004', '10.20.0.045', false],
    ['zoesiphone', 'Zoë’s iPhone', true], ['zoesiphone', 'Zoes iPhone', true], ['zoesiphone', 'iPhone', false],
  ])('%s in “%s”: %s', (name, text, is) => { expect(mentionsOf(new Set([name])).any(text)).toBe(is); });

  it('agrees with the slow and obvious way, whatever the letters', () => {
    const d = dice(41);
    const some = (letters: string, most: number): string => Array.from({ length: 1 + d.under(most) }, () => d.pick([...letters])).join('');
    let hits = 0;
    for (let round = 0; round < 4000; round++) {
      const names = new Set(Array.from({ length: 1 + d.under(8) }, () => some(round % 2 ? 'ab1' : 'ab12é', 8)).flatMap((x) => wordsIn(x)));
      const text = some(round % 2 ? 'aab1 ' : 'ab12é -ﷺ', 40);
      const { all, any } = mentionsOf(names);
      const found = all(text);
      expect([...found].sort(), `${[...names].join()} in “${text}”`).toEqual([...slowly(text, names)].sort());
      expect(any(text)).toBe(found.size > 0);
      hits += found.size;
    }
    expect(hits).toBeGreaterThan(1000);
  });

  it('finds nothing when there is nothing to look for, and leaves nothing unsaid', () => {
    const none = mentionsOf(new Set());
    expect([none.any('anything'), none.all('anything').size, none.any('ﷺ'.repeat(500))]).toEqual([false, 0, false]);
  });
  it('takes a text that is too long to go through, or far too many names, for one that mentions something', () => {
    expect(mentionsOf(new Set(['cam'])).any(`${'x '.repeat(3000)}`)).toBe(true);
    expect(mentionsOf(new Set(Array.from({ length: 6000 }, (_, i) => String(i).padStart(200, 'x')))).any('Till 1')).toBe(true);
  });

  it('is quick, however awkward the names and the text are', () => {
    const names = new Set(Array.from({ length: 200 }, (_, i) => 'a'.repeat(i + 1)));
    const began = performance.now();
    const { any } = mentionsOf(names);
    for (const text of [`b${'a'.repeat(199)}`, 'ab '.repeat(66), 'ﷺ'.repeat(200), `${'a '.repeat(99)}b`]) for (let i = 0; i < 500; i++) any(`${text}${i}`);
    expect(performance.now() - began).toBeLessThan(2000); // it takes about a tenth of that, and the obvious way takes minutes
  });
});
