// Slows down anyone who keeps guessing.
import { Refusal } from './problems.ts';

export type Limit = {
  /** Counts one try, or refuses when there have been too many. Count before doing the work, so tries at the same moment all count. */
  take: (key: string) => void;
  /** Hands a try back, for when it turned out to be fine. */
  giveBack: (key: string) => void;
};

export function waitWords(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 60) return seconds === 1 ? '1 second' : `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

/** Remembering more callers than this would let a flood of made-up ones use up the memory. */
const MOST_KEYS = 20_000;

export function createLimit(o: { most: number; minutes: number; now: () => number; words?: string }): Limit {
  const { most, minutes, now, words = 'Too many tries.' } = o;
  const seen = new Map<string, { count: number; until: number }>();
  const tidy = (): void => {
    if (seen.size < MOST_KEYS) return;
    for (const [k, v] of seen) if (v.until <= now()) seen.delete(k);
    for (const k of seen.keys()) { if (seen.size < MOST_KEYS) break; seen.delete(k); }
  };
  return {
    take: (key) => {
      const at = now();
      const had = seen.get(key);
      if (!had || had.until <= at) {
        tidy();
        seen.set(key, { count: 1, until: at + minutes * 60_000 });
        return;
      }
      if (had.count >= most) throw new Refusal(429, 'slow-down', `${words} Wait ${waitWords(had.until - at)}, then try again.`, { wait: Math.ceil((had.until - at) / 1000) });
      had.count++;
    },
    giveBack: (key) => {
      const had = seen.get(key);
      if (had && had.count > 0) had.count--;
    },
  };
}
