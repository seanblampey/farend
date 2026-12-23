import { describe, expect, it } from 'vitest';
import { eachLimit, orStop, pacer, pause } from './timing.ts';

describe('doing many things gently', () => {
  it('never runs more than the limit at once, and does every one', async () => {
    let now = 0;
    let most = 0;
    const done: number[] = [];
    await eachLimit(Array.from({ length: 40 }, (_, i) => i), 7, undefined, async (i) => {
      most = Math.max(most, ++now);
      await pause(1 + (i % 3));
      now--;
      done.push(i);
    });
    expect(most).toBe(7);
    expect(done.sort((a, b) => a - b)).toEqual(Array.from({ length: 40 }, (_, i) => i));
  });
  it('gives up waiting for work that won’t listen the moment it is stopped', async () => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 20);
    const at = performance.now();
    await expect(orStop(pause(2000), stop.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(performance.now() - at).toBeLessThan(300);
    await expect(orStop(pause(1), stop.signal)).rejects.toMatchObject({ name: 'AbortError' }); // stopped before it began
    await expect(orStop(Promise.resolve(5), new AbortController().signal)).resolves.toBe(5);
    await expect(orStop(Promise.reject(new Error('no')))).rejects.toThrow('no');
  });
  it('stops starting new work when it is stopped, and says so', async () => {
    const stop = new AbortController();
    let started = 0;
    const all = eachLimit(Array.from({ length: 1000 }, (_, i) => i), 4, stop.signal, async () => { if (++started === 10) stop.abort(); await pause(1); });
    await expect(all).rejects.toMatchObject({ name: 'AbortError' });
    expect(started).toBeLessThan(15);
  });
  it('passes on the first thing that goes wrong, once running work has finished', async () => {
    let running = 0;
    const all = eachLimit([1, 2, 3, 4, 5, 6], 3, undefined, async (i) => {
      running++;
      await pause(5);
      running--;
      if (i === 2) throw new Error('two');
    });
    await expect(all).rejects.toThrow('two');
    expect(running).toBe(0);
  });
  it('wakes a pause early when stopped', async () => {
    const stop = new AbortController();
    const at = performance.now();
    setTimeout(() => stop.abort(), 20);
    await expect(pause(5000, stop.signal)).rejects.toMatchObject({ name: 'AbortError' });
    await expect(pause(5000, stop.signal)).rejects.toMatchObject({ name: 'AbortError' }); // already stopped
    expect(performance.now() - at).toBeLessThan(1000);
  });
  it('keeps to a pace however many ask at once', async () => {
    const wait = pacer(200);
    const at = performance.now();
    await Promise.all(Array.from({ length: 60 }, () => wait()));
    expect(performance.now() - at).toBeGreaterThan(240); // 60 turns at 200 a second, less one small burst
  });
});
