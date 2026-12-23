import { expect, it } from 'vitest';
import { begin, redo, step, undo } from './steps.ts';

it('undoes one step at a time and does them again', () => {
  let s = step(step(begin('a'), 'b'), 'c');
  s = undo(s);
  expect(s.now).toBe('b');
  s = undo(s);
  expect(undo(s).now).toBe('a');
  s = redo(redo(s));
  expect(s.now).toBe('c');
  expect(redo(s)).toBe(s);
});

it('treats typing in one box as one step, and a new step clears what was undone', () => {
  let s = begin('');
  for (const text of ['T', 'TP', 'TP-Link']) s = step(s, text, 'maker');
  expect(s.back).toHaveLength(1);
  s = step(s, 'TP-Link 16', 'model');
  expect(undo(s).now).toBe('TP-Link');
  s = step(undo(s), 'other', 'maker');
  expect(s.back).toEqual(['', 'TP-Link']); // typing again after an undo is a step of its own
  expect(s.ahead).toEqual([]);
  expect(step(s, s.now)).toBe(s);
});

it('forgets the oldest steps rather than growing for ever', () => {
  let s = begin(0);
  for (let i = 1; i <= 500; i++) s = step(s, i);
  expect(s.back).toHaveLength(200);
  expect(s.back.at(-1)).toBe(499);
});
