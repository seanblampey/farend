import { describe, expect, it } from 'vitest';
import { createLimit, waitWords } from './limits.ts';

describe('limits', () => {
  it('counts each caller on their own and starts again after the wait', () => {
    let now = 0;
    const limit = createLimit({ most: 2, minutes: 1, now: () => now, words: 'Too many knocks.' });
    limit.take('a'); limit.take('a'); limit.take('b');
    expect(() => limit.take('a')).toThrow('Too many knocks. Wait 1 minute, then try again.');
    limit.giveBack('a');
    limit.take('a');
    now = 60_000;
    limit.take('a');
  });
  it('gives nothing extra for handing back tries that were never taken', () => {
    const limit = createLimit({ most: 1, minutes: 1, now: () => 0 });
    limit.giveBack('a'); limit.take('a'); limit.giveBack('a'); limit.giveBack('a'); limit.take('a');
    expect(() => limit.take('a')).toThrow();
  });
  it('doesn’t remember callers without end', () => {
    const limit = createLimit({ most: 1, minutes: 1, now: () => 0 });
    for (let i = 0; i < 50_000; i++) limit.take(`caller ${i}`);
    limit.take('caller 0'); // forgotten to make room
    expect(() => limit.take('caller 49999')).toThrow();
  });
  it('says how long in words', () => {
    expect([0, 1000, 59_000, 60_000, 61_000, 15 * 60_000].map(waitWords)).toEqual(['1 second', '1 second', '59 seconds', '1 minute', '2 minutes', '15 minutes']);
  });
});
