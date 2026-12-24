import { describe, expect, it } from 'vitest';
import { openNudger } from './nudge.ts';

const computer = { home: '127.0.0.1', port: () => 1 };

describe('nudging neighbours', () => {
  it('keeps a gentle scan at its own pace beside a fast one, and goes on when that one is stopped', async () => {
    const stop = new AbortController();
    const [fast, gentle] = await Promise.all([openNudger(computer, 'normal', stop.signal), openNudger(computer, 'gentle')]);
    let sent = 0;
    const busy = (async () => { for (;;) { await fast!.nudge('127.0.1.1'); sent++; } })();
    const at = performance.now();
    for (let i = 0; i < 24; i++) await gentle!.nudge('127.0.1.2');
    const took = performance.now() - at;
    expect(took).toBeGreaterThan(330); // 60 a second, less one small burst
    expect(took).toBeLessThan(2500); // 400 ms with nothing else going on, and never held up for long by the other
    expect(sent).toBeGreaterThan(24);
    stop.abort();
    await expect(busy).rejects.toMatchObject({ name: 'AbortError' });
    const after = performance.now();
    for (let i = 0; i < 6; i++) await gentle!.nudge('127.0.1.2');
    expect(performance.now() - after).toBeLessThan(1500);
    await Promise.all([fast!.close(), gentle!.close()]);
  });
});
