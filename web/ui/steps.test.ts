import { describe, expect, it } from 'vitest';
import { goTo, stepBack } from './steps.tsx';

describe('the steps somebody takes through a window', () => {
  it('goes on, and back again the way it came', () => {
    const there = goTo(goTo(['choose'], 'describe'), 'place');
    expect(there).toEqual(['choose', 'describe', 'place']);
    expect(stepBack(there)).toEqual(['choose', 'describe']);
    expect(stepBack(stepBack(there))).toEqual(['choose']);
  });
  it('stays at the first one, where only closing is left', () => {
    expect(stepBack(['choose'])).toEqual(['choose']);
  });
  it('counts a button that leads back as going back, so nothing piles up', () => {
    expect(goTo(['choose', 'place'], 'choose')).toEqual(['choose']);
    expect(goTo(goTo(goTo([null as string | null], 'a'), null), 'a')).toEqual([null, 'a']);
  });
  it('knows when it is there already', () => {
    const trail = ['choose', 'place'];
    expect(goTo(trail, 'place')).toBe(trail);
  });
});
