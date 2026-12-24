// Every text colour has to be readable on every surface it can sit on, with the lights on and off.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = (selector: RegExp): Record<string, string> => Object.fromEntries([...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => selector.test(m[1].trim())).flatMap((m) => [...m[2].matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-f]{6})\b/gi)].map((x) => [x[1], x[2]])));
const light = tokens(/^:root(,|$)/);
const themes = { 'lights on': light, 'lights off': { ...light, ...tokens(/data-theme=.?dark/) } };
/** How much jacket yellow is behind a chosen row, with the lights on and off. */
const yellow = (name: string): number[] => [...css.matchAll(new RegExp(`--${name}: color-mix\\(in srgb, var\\(--jacket\\) (\\d+)%, transparent\\)`, 'g'))].map((m) => Number(m[1]) / 100);
/** What `share` of one colour looks like over another. */
const over = (top: string, share: number, under: string): string => `#${[1, 3, 5].map((i) => Math.round(parseInt(top.slice(i, i + 2), 16) * share + parseInt(under.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, '0')).join('')}`;

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe.each(Object.entries(themes))('with the %s', (name, t) => {
  it.each(['--ink', '--ink-2', '--ink-3', '--good', '--slow', '--bad'].flatMap((ink) => ['--wall', '--panel', '--sheet'].map((on) => [ink, on])))('%s reads on %s', (ink, on) => {
    expect(contrast(t[ink], t[on])).toBeGreaterThanOrEqual(4.5);
  });
  it.each([
    ['--good', '--good-wash'], ['--slow', '--slow-wash'], ['--bad', '--bad-wash'], ['--ink', '--good-wash'], ['--ink', '--slow-wash'], ['--ink', '--bad-wash'],
    ['--ink', '--sunk'], ['--ink-2', '--sunk'], ['--on-solid', '--solid'], ['--tape-ink', '--tape'], ['--tape-ink', '--tape-look'],
  ])('%s reads on %s', (ink, on) => { expect(contrast(t[ink], t[on])).toBeGreaterThanOrEqual(4.5); });
  it('every word in a list reads on the row that is chosen', () => {
    const [chosen, pointedAt] = [yellow('chosen'), yellow('chosen-over')].map((shares) => shares[name === 'lights on' ? 0 : 1]);
    for (const share of [chosen, pointedAt]) for (const ink of ['--ink', '--good', '--slow', '--bad']) expect(contrast(t[ink], over(t['--jacket'], share, t['--wall'])), `${ink} at ${share}`).toBeGreaterThanOrEqual(4.5);
    for (const on of ['--panel', '--sheet']) expect(contrast(t['--ink'], over(t['--jacket'], pointedAt, t[on])), on).toBeGreaterThanOrEqual(4.5);
  });
  it.each(['--wall', '--panel', '--sheet'])('the paler words of a row under the pointer, or of a match, read on %s', (on) => { expect(contrast(t['--ink-2'], over(t['--ink'], 0.1, t[on]))).toBeGreaterThanOrEqual(4.5); });
  it('every word in a list reads on a row that is ticked', () => { for (const ink of ['--ink-3', '--good', '--slow', '--bad']) expect(contrast(t[ink], over(t['--ink'], 0.07, t['--wall'])), ink).toBeGreaterThanOrEqual(4.5); });
  it('the main button reads', () => { expect(contrast(t['--on-jacket'], t['--jacket'])).toBeGreaterThanOrEqual(4.5); });
  it('the edge of a control can be seen', () => { expect(contrast(t['--line-2'], t['--sheet'])).toBeGreaterThanOrEqual(3); });
});
