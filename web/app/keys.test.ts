import { describe, expect, it } from 'vitest';
import { keyText } from './keys.ts';

describe('how a shortcut is written', () => {
  it('names the keys as they are printed', () => {
    expect(['mod+k', 'mod+shift+z', 'shift+up', 'escape', 'l', '0', '/', 'arrows'].map(keyText)).toEqual(['Ctrl K', 'Ctrl Shift Z', 'Shift ↑', 'Esc', 'L', '0', '/', 'Arrow keys']);
  });
  it('can name plus and minus themselves', () => {
    expect(['+', '-', 'mod++'].map(keyText)).toEqual(['+', '−', 'Ctrl +']);
  });
});
