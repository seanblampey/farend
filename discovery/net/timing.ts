// Doing many things at once, but never too many, and stopping promptly when asked.
import { stopped } from './errors.ts';

export function checkStopped(signal?: AbortSignal): void {
  if (signal?.aborted) throw stopped();
}

/** Waits, or rejects straight away when stopped. */
export function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(stopped());
    const stop = (): void => { clearTimeout(timer); reject(stopped()); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** Lets everything else have a turn. For long sums on what a device said. */
export const breathe = (): Promise<void> => new Promise((ok) => { setImmediate(ok); });

/** Does something with each thing on a list that could be long, and lets everything else have a turn after so many of them. */
export async function inTurns<T, R>(list: readonly T[], atOnce: number, work: (item: T) => R[]): Promise<R[]> {
  const out: R[] = [];
  for (const [i, item] of list.entries()) {
    if (i && i % atOnce === 0) await breathe();
    for (const x of work(item)) out.push(x);
  }
  return out;
}

/** For work that might not listen: gives up waiting for it the moment someone presses stop. */
export function orStop<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = (): void => reject(stopped());
    if (signal?.aborted) stop();
    signal?.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal?.removeEventListener('abort', stop));
  });
}

/** Works through a list with at most `limit` on the go. Waits for running work before passing on a problem, so nothing is left behind. */
export async function eachLimit<T>(items: Iterable<T>, limit: number, signal: AbortSignal | undefined, work: (item: T) => Promise<void>): Promise<void> {
  const queue = items[Symbol.iterator]();
  const problems: unknown[] = [];
  const lane = async (): Promise<void> => {
    while (!signal?.aborted && !problems.length) {
      const next = queue.next();
      if (next.done) return;
      try { await work(next.value); } catch (e) { problems.push(e); }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, limit) }, lane));
  checkStopped(signal);
  if (problems.length) throw problems[0];
}

/** Hands out turns so that no more than so many happen each second, even when many parts of a scan ask together. */
export function pacer(perSecond: number): (signal?: AbortSignal) => Promise<void> {
  const gap = 1000 / perSecond;
  const burst = 25; // ms: timers are not finer than this on every computer, so let a few go together
  let next = 0;
  return async (signal) => {
    const now = performance.now();
    next = Math.max(next, now) + gap;
    if (next - now > burst) await pause(next - now, signal); else checkStopped(signal);
  };
}

/** A few workers for jobs that turn up along the way. Jobs must look after their own problems. */
export function crew(limit: number): { add(job: () => Promise<void>): void; finish(): Promise<void> } {
  const waiting: (() => Promise<void>)[] = [];
  const working = new Set<Promise<void>>();
  const start = (): void => {
    while (working.size < limit && waiting.length) {
      const job: Promise<void> = waiting.shift()!().catch(() => {}).then(() => { working.delete(job); start(); });
      working.add(job);
    }
  };
  return {
    add(job) { waiting.push(job); start(); },
    async finish() { while (working.size) await Promise.all(working); },
  };
}
