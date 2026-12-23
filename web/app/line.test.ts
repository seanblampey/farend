import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { BackendError } from './backend.ts';
import { openLine } from './line.ts';
import type { Mine } from './open-record.ts';

const change = (id: string): Mine => ({ id, ops: [], undo: [], after: demoSite(), version: null, fits: true });
const [a, b, c] = ['a', 'b', 'c'].map(change);

/** A line to a server that does what `answer` says. */
function setUp() {
  const seen = { sent: [] as string[], counts: [] as string[], stuck: [] as boolean[], refused: [] as string[] };
  let answer: (id: string) => Promise<void> = async () => {};
  const line = openLine({
    post: async (m) => { seen.sent.push(m.id); await answer(m.id); },
    onCount: (left, isStuck) => seen.counts.push(`${left}${isStuck ? ' stuck' : ''}`),
    onStuck: (isAway) => seen.stuck.push(isAway),
    onRefused: (m, problem, wasKept) => seen.refused.push(`${m.id} ${problem.kind}${wasKept ? ' after waiting' : ''}`),
  });
  return { line, seen, answers: (fn: (id: string) => Promise<void>) => { answer = fn; }, fails: (kind: string) => { answer = async () => { throw new BackendError(kind, 'No.'); }; }, works: () => { answer = async () => {}; } };
}
const passing = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('the line to the server', () => {
  it('sends one at a time, in order', async () => {
    const { line, seen, answers } = setUp();
    const open: (() => void)[] = [];
    answers(() => new Promise((yes) => open.push(yes)));
    const ends = [a, b, c].map((m) => line.add(m));
    await passing(0);
    expect(seen.sent).toEqual(['a']);
    open.shift()!();
    await passing(0);
    expect(seen.sent).toEqual(['a', 'b']);
    open.shift()!();
    await passing(0);
    open.shift()!();
    expect(await Promise.all(ends)).toEqual(['saved', 'saved', 'saved']);
    expect(seen).toMatchObject({ sent: ['a', 'b', 'c'], counts: ['1', '2', '3', '2', '1', '0'], stuck: [], refused: [] });
  });
  it('goes on with the next after one is refused', async () => {
    const { line, seen, answers } = setUp();
    answers(async (id) => { if (id === 'a') throw new BackendError('space-taken', 'No.'); });
    expect(await Promise.all([a, b].map((m) => line.add(m)))).toEqual(['refused', 'saved']);
    expect(seen).toMatchObject({ refused: ['a space-taken'], stuck: [] });
  });
  it('keeps everything while Farend is away, and says so once', async () => {
    const { line, seen, fails, works } = setUp();
    for (const kind of ['offline', 'not-farend']) {
      fails(kind);
      const ends = [a, b].map((m) => line.add(m));
      await passing(0);
      expect(await Promise.all(ends)).toEqual(['kept', 'kept']);
      expect(await line.add(c)).toBe('kept');
      await passing(60_000);
      expect(line.waiting()).toEqual([a, b, c]);
      expect(seen.stuck).toEqual([true]);
      expect(seen.counts.at(-1)).toBe('3 stuck');
      works();
      seen.sent = [];
      await passing(15_000);
      expect(seen.sent).toEqual(['a', 'b', 'c']);
      expect(seen.counts.at(-1)).toBe('0');
      seen.stuck = [];
    }
  });
  it('doesn’t keep anybody waiting for a slow answer, and still goes by what it says', async () => {
    const { line, seen, answers } = setUp();
    let refuse = (): void => {};
    answers((id) => (id === 'a' ? new Promise((_, no) => { refuse = () => no(new BackendError('missing', 'No.')); }) : Promise.resolve()));
    const ends = [a, b].map((m) => line.add(m));
    await passing(5000);
    expect(await Promise.all(ends)).toEqual(['kept', 'kept']);
    expect(seen).toMatchObject({ sent: ['a'], stuck: [], refused: [] });
    refuse();
    await passing(0);
    expect(seen).toMatchObject({ sent: ['a', 'b'], refused: ['a missing after waiting'] });
    expect(line.waiting()).toEqual([]);
  });
  it('tries less and less often, but at least every 15 seconds', async () => {
    const { line, seen, fails } = setUp();
    fails('offline');
    void line.add(a);
    await passing(0);
    const tries: number[] = [];
    for (let s = 0; s < 120; s++) { const before = seen.sent.length; await passing(1000); tries.push(seen.sent.length - before); }
    expect(tries.slice(0, 5).reduce((x, y) => x + y)).toBeGreaterThanOrEqual(3);
    expect(tries.slice(60).reduce((x, y) => x + y)).toBe(4);
  });
  it('doesn’t worry anybody when it is only asked to wait a moment', async () => {
    const { line, seen, answers, fails } = setUp();
    let busy = 2;
    answers(async () => { if (busy-- > 0) throw new BackendError('slow-down', 'No.'); });
    const end = line.add(a);
    await passing(5000);
    expect(await end).toBe('saved');
    expect(seen).toMatchObject({ stuck: [], refused: [] });
    fails('busy');
    void line.add(b);
    await passing(30_000);
    expect(seen.stuck).toEqual([false]);
  });
  it('tries again straight away when Farend has been heard from', async () => {
    const { line, seen, fails, works } = setUp();
    fails('offline');
    void line.add(a);
    await passing(60_000);
    works();
    const before = seen.sent.length;
    line.hurry();
    await passing(0);
    expect(seen.sent).toHaveLength(before + 1);
    expect(line.waiting()).toEqual([]);
    line.hurry(); // with nothing waiting it does nothing
    await passing(60_000);
    expect(seen.sent).toHaveLength(before + 1);
  });
  it('says when one was refused after it had been kept', async () => {
    const { line, seen, fails } = setUp();
    fails('offline');
    void line.add(a);
    await passing(3000);
    fails('missing');
    await passing(15_000);
    expect(seen.refused).toEqual(['a missing after waiting']);
    expect(seen.counts.at(-1)).toBe('0');
  });
  it('takes out one that has no point any more', async () => {
    const { line, seen, answers } = setUp();
    let refuse = (): void => {};
    answers((id) => (id === 'a' ? new Promise((_, no) => { refuse = () => { line.drop(b); no(new BackendError('missing', 'No.')); }; }) : Promise.resolve()));
    const ends = [a, b, c].map((m) => line.add(m));
    await passing(0);
    refuse();
    expect(await Promise.all(ends)).toEqual(['refused', 'refused', 'saved']);
    expect(seen).toMatchObject({ sent: ['a', 'c'], refused: ['a missing'] });
  });
  it('treats our own mistakes as a refusal, so the rest still get through', async () => {
    const { line, seen, answers } = setUp();
    const shown = vi.spyOn(console, 'error').mockImplementation(() => {});
    answers(async (id) => { if (id === 'a') throw new TypeError('x is not a function'); });
    expect(await Promise.all([a, b].map((m) => line.add(m)))).toEqual(['refused', 'saved']);
    expect(seen.refused).toEqual(['a unexpected']);
    expect(shown).toHaveBeenCalled();
    shown.mockRestore();
  });
  it('has the browser ask before the page closes, for as long as something is waiting', async () => {
    const asks = new Set<unknown>();
    vi.stubGlobal('window', {});
    vi.stubGlobal('addEventListener', (name: string, fn: unknown) => { if (name === 'beforeunload') asks.add(fn); });
    vi.stubGlobal('removeEventListener', (name: string, fn: unknown) => { if (name === 'beforeunload') asks.delete(fn); });
    const { line, fails, works } = setUp();
    fails('offline');
    void line.add(a);
    void line.add(b);
    await passing(10_000);
    expect(asks.size).toBe(1);
    works();
    await passing(15_000);
    expect(asks.size).toBe(0);
  });
});
