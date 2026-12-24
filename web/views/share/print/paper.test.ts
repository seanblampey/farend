import { expect, test } from 'vitest';
import { A5, PAPER, onItsSide, paperWords } from './paper.ts';

test('paper is called what a print window calls it', () => {
  expect(paperWords(PAPER.a4)).toBe('A4, portrait');
  expect(paperWords(onItsSide(PAPER.a4))).toBe('A4, landscape');
  expect(paperWords(onItsSide(PAPER.letter))).toBe('Letter, landscape');
  expect(paperWords(A5)).toBe('A5, portrait');
  expect(paperWords({ width: 60, height: 12 })).toBe('60 by 12 mm');
});
