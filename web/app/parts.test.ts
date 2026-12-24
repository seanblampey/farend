import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchAhead, isMissingPart, mayOpenAfresh, waitForFarend } from './parts.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('fetching parts ahead', () => {
  it('fetches them one after the other, and each only once', async () => {
    const order: string[] = [];
    const part = (name: string) => async () => { order.push(`${name} asked`); await new Promise((go) => { setTimeout(go, 100); }); order.push(`${name} here`); };
    const parts = [part('map'), part('devices')];
    const all = Promise.all([fetchAhead(parts), fetchAhead(parts)]);
    await vi.runAllTimersAsync();
    await all;
    expect(order.filter((x) => x.startsWith('map'))).toEqual(['map asked', 'map here']);
    expect(order.filter((x) => x.startsWith('devices'))).toEqual(['devices asked', 'devices here']);
  });

  it('leaves the rest alone once one can’t be had', async () => {
    const last = vi.fn(async () => {});
    const all = fetchAhead([async () => { throw new Error('Failed to fetch dynamically imported module: /assets/a.js'); }, last]);
    await vi.runAllTimersAsync();
    await all;
    expect(last).not.toHaveBeenCalled();
  });
});

describe('telling a missing part from a broken page', () => {
  it.each([
    'Failed to fetch dynamically imported module: http://10.20.0.10:4870/assets/MapPage-CK74nnFK.js', // Chrome, Edge
    'error loading dynamically imported module: http://10.20.0.10:4870/assets/MapPage-CK74nnFK.js', // Firefox
    'Importing a module script failed.', // Safari
    'Unable to preload CSS for /assets/MapPage-vXcS92Kw.css', // any of them, for a stylesheet
  ])('knows “%s”', (words) => expect(isMissingPart(new Error(words))).toBe(true));
  it('leaves other trouble alone', () => expect(isMissingPart(new TypeError('Cannot read properties of undefined (reading \'id\')'))).toBe(false));
});

describe('opening the page afresh', () => {
  const store = () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
  };

  it('is tried once, and again only when that is a while ago', () => {
    store();
    const now = Date.parse('2026-12-24T10:00:00Z');
    expect(mayOpenAfresh(now)).toBe(true);
    expect(mayOpenAfresh(now + 2000)).toBe(false);
    expect(mayOpenAfresh(now + 61_000)).toBe(true);
  });

  it('is left to the person when nothing can be remembered', () => {
    vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('The operation is insecure.'); } });
    expect(mayOpenAfresh()).toBe(false);
  });
});

describe('waiting for Farend', () => {
  const ears = () => ({ onAway: vi.fn(), onBack: vi.fn() });

  it('says so at once when it is there', async () => {
    const e = ears();
    waitForFarend(async () => true, e);
    await vi.advanceTimersByTimeAsync(0);
    expect(e.onBack).toHaveBeenCalledTimes(1);
    expect(e.onAway).not.toHaveBeenCalled();
  });

  it('keeps asking while it is away, and stops once it is back', async () => {
    const e = ears();
    const isThere = vi.fn().mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('no network')).mockResolvedValue(true);
    waitForFarend(isThere, e);
    await vi.advanceTimersByTimeAsync(0);
    expect(e.onAway).toHaveBeenCalled();
    expect(e.onBack).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(e.onBack).toHaveBeenCalledTimes(1);
    expect(isThere).toHaveBeenCalledTimes(3);
  });

  it('asks right away when hurried, but never twice at the same time', async () => {
    const e = ears();
    let answer = (_: boolean): void => {};
    const isThere = vi.fn(() => new Promise<boolean>((go) => { answer = go; }));
    const wait = waitForFarend(isThere, e);
    wait.hurry();
    expect(isThere).toHaveBeenCalledTimes(1);
    answer(false);
    await vi.advanceTimersByTimeAsync(0);
    wait.hurry();
    expect(isThere).toHaveBeenCalledTimes(2);
    answer(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(e.onBack).toHaveBeenCalledTimes(1);
  });

  it('is quiet once stopped', async () => {
    const e = ears();
    let answer = (_: boolean): void => {};
    const wait = waitForFarend(() => new Promise<boolean>((go) => { answer = go; }), e);
    wait.stop();
    answer(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(e.onBack).not.toHaveBeenCalled();
    expect(e.onAway).not.toHaveBeenCalled();
  });
});
