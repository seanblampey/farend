// Slows down anyone who keeps guessing.
import { Refusal } from './problems.ts';

export type Limit = {
  /** Why this caller has to wait, or null when they may go on. */
  whyNot: (key: string) => Refusal | null;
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
type Count = { count: number; until: number };

export function createLimit(o: { most: number; minutes: number; now: () => number; words?: string }): Limit {
  const { most, minutes, now, words = 'Too many wrong tries from here.' } = o;
  const lasts = minutes * 60_000;
  const seen = new Map<string, Count>();
  /** One that would last longer than any should was counted before the clock was put back. */
  const isOver = ({ until }: Count, at: number): boolean => until <= at || until > at + lasts;
  const makeRoom = (at: number): void => {
    if (seen.size < MOST_KEYS) return;
    for (const [key, had] of seen) if (isOver(had, at)) seen.delete(key);
    if (seen.size < MOST_KEYS) return;
    // Those who have tried least go first, so a flood of made-up callers never frees anyone who is being held back.
    const leastFirst = [...seen].sort(([, a], [, b]) => a.count - b.count);
    for (const [key] of leastFirst.slice(0, MOST_KEYS / 2)) seen.delete(key);
  };
  const whyNot = (key: string): Refusal | null => {
    const [at, had] = [now(), seen.get(key)];
    if (!had || had.count < most || isOver(had, at)) return null;
    return new Refusal(429, 'slow-down', `${words} Wait ${waitWords(had.until - at)}, then try again.`, { wait: Math.ceil((had.until - at) / 1000) });
  };
  return {
    whyNot,
    take: (key) => {
      const refusal = whyNot(key);
      if (refusal) throw refusal;
      const [at, had] = [now(), seen.get(key)];
      if (had && !isOver(had, at)) { had.count++; return; }
      makeRoom(at);
      seen.set(key, { count: 1, until: at + lasts });
    },
    giveBack: (key) => {
      const had = seen.get(key);
      if (had && had.count > 0) had.count--;
    },
  };
}

/** Counts a try against each of these, or against none when one of them has had enough. Then it says the longest wait. Returns how to hand it back. */
export function takeAll(tries: [limit: Limit, key: string][]): () => void {
  const [longest] = tries.flatMap(([limit, key]) => limit.whyNot(key) ?? []).sort((a, b) => (b.wait ?? 0) - (a.wait ?? 0));
  if (longest) throw longest;
  for (const [limit, key] of tries) limit.take(key);
  return () => { for (const [limit, key] of tries) limit.giveBack(key); };
}
