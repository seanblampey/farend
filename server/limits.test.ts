import { describe, expect, it } from 'vitest';
import { createLimit, takeAll, waitWords } from './limits.ts';

const MINUTE = 60_000;

describe('limits', () => {
  it('counts each caller on their own and starts again after the wait', () => {
    let now = 0;
    const limit = createLimit({ most: 2, minutes: 1, now: () => now, words: 'Too many knocks.' });
    limit.take('a'); limit.take('a'); limit.take('b');
    expect(() => limit.take('a')).toThrow('Too many knocks. Wait 1 minute, then try again.');
    limit.giveBack('a');
    limit.take('a');
    now = MINUTE;
    limit.take('a');
  });
  it('gives nothing extra for handing back tries that were never taken', () => {
    const limit = createLimit({ most: 1, minutes: 1, now: () => 0 });
    limit.giveBack('a'); limit.take('a'); limit.giveBack('a'); limit.giveBack('a'); limit.take('a');
    expect(() => limit.take('a')).toThrow();
  });
  it('keeps holding someone back, however many made-up callers come after them', () => {
    const limit = createLimit({ most: 10, minutes: 15, now: () => 0 });
    for (let i = 0; i < 10; i++) limit.take('guesser');
    for (let i = 0; i < 50_000; i++) limit.take(`caller ${i}`);
    expect(() => limit.take('guesser')).toThrow('Too many wrong tries from here. Wait 15 minutes, then try again.');
  });
  it('doesn’t remember callers without end', () => {
    const limit = createLimit({ most: 1, minutes: 1, now: () => 0 });
    for (let i = 0; i < 50_000; i++) limit.take(`caller ${i}`);
    limit.take('caller 0'); // forgotten to make room
    expect(() => limit.take('caller 49999')).toThrow();
  });
  it('keeps nobody waiting for hours after the clock has been put back', () => {
    let now = 600 * MINUTE;
    const limit = createLimit({ most: 1, minutes: 15, now: () => now });
    limit.take('a');
    now = 0;
    limit.take('a');
    expect(() => limit.take('a')).toThrow('Wait 15 minutes, then try again.');
  });
  it('counts a try against several limits or against none, and says the longest wait', () => {
    let now = 0;
    const quick = createLimit({ most: 1, minutes: 1, now: () => now });
    const slow = createLimit({ most: 1, minutes: 15, now: () => now, words: 'Too many knocks.' });
    const knock = (): (() => void) => takeAll([[quick, 'a'], [slow, 'a']]);
    slow.take('a');
    expect(knock).toThrow('Too many knocks. Wait 15 minutes, then try again.');
    quick.take('a'); // still there to take, because the knock that was refused didn't count
    expect(knock).toThrow('Too many knocks. Wait 15 minutes, then try again.');
    now = 15 * MINUTE;
    const handBack = knock();
    expect(knock).toThrow('Too many knocks. Wait 15 minutes, then try again.');
    handBack();
    knock();
  });
  it('says how long in words', () => {
    expect([0, 1000, 59_000, 60_000, 61_000, 15 * 60_000].map(waitWords)).toEqual(['1 second', '1 second', '59 seconds', '1 minute', '2 minutes', '15 minutes']);
  });
});
