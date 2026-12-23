import { expect, it } from 'vitest';
import { JACKETS } from '../../../../shared/words.ts';
import { glowOf, isDarkJacket, towardsWhite } from './colour.ts';

const bright = (hex: string): number => Math.max(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));

it('gives every jacket a colour bright enough to see in the dark', () => { for (const j of JACKETS) expect(bright(glowOf(j.hex)), j.name).toBeGreaterThan(125); });
it('keeps a colour its own colour', () => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(glowOf('#1f5fd0').slice(i, i + 2), 16));
  expect(b).toBeGreaterThan(g);
  expect(g).toBeGreaterThan(r);
});
it('glows a pale neutral for black, grey and white', () => expect(new Set(['#111111', '#888888', '#ffffff'].map(glowOf)).size).toBe(1));
it('knows which jackets disappear against a dark wall', () => { expect(isDarkJacket('#23282a')).toBe(true); expect(isDarkJacket('#ffc61a')).toBe(false); });
it('lightens', () => expect(towardsWhite('#000000', 0.5)).toBe('#808080'));
