// My changes on their way to the server, in order and one at a time. While Farend can't be reached they are kept and tried again,
// so nothing is lost for as long as the page is open.
import { asBackendError, type BackendError } from './backend.ts';
import type { Mine } from './open-record.ts';

/** How it ended for whoever made the change: 'kept' means that it is still on its way, so there is no point in waiting for it. */
export type End = 'saved' | 'kept' | 'refused';

type Ears = {
  /** Sends one and takes in the answer. */
  post: (c: Mine) => Promise<void>;
  /** How many are still here, and whether they are stuck. */
  onCount: (left: number, isStuck: boolean) => void;
  /** They have just got stuck: Farend is away, or too busy. */
  onStuck: (isAway: boolean) => void;
  /** The server won't have this one. It has left the line already. */
  onRefused: (c: Mine, problem: BackendError, wasKept: boolean) => void;
};
type Waiting = { change: Mine; tries: number; isKept: boolean; end: (e: End) => void };

const FIRST_WAIT = 500;
const LONGEST_WAIT = 15_000;
/** Being asked to wait a moment is nothing to worry anybody with, unless it goes on. */
const PATIENT = 3;
/** Nobody has to look at a window for longer than this while a change is on its way. */
const LONG_ENOUGH = 5000;

export function openLine({ post, onCount, onStuck, onRefused }: Ears) {
  let line: Waiting[] = [];
  let isSending = false;
  let isStuck = false;
  /** Ends the wait before the next try. */
  let hurry = (): void => {};
  /** Makes the browser ask before it closes or reloads the page. */
  const ask = (e: Event): void => e.preventDefault();

  const count = (): void => {
    if (!line.length) isStuck = false;
    if (typeof window !== 'undefined') (line.length ? addEventListener : removeEventListener)('beforeunload', ask);
    onCount(line.length, isStuck);
  };
  const leave = (w: Waiting, how: End): void => {
    line = line.filter((x) => x !== w);
    w.end(how);
  };
  const keep = (): void => { for (const w of line) { w.isKept = true; w.end('kept'); } };
  /** Each wait before another try is longer than the one before. */
  const holdOn = (next: Waiting, isAway: boolean): Promise<void> => {
    next.tries++;
    if (!isStuck && (isAway || next.tries > PATIENT)) { isStuck = true; count(); onStuck(isAway); }
    if (isStuck) keep();
    return new Promise((go) => {
      const timer = setTimeout(go, Math.min(FIRST_WAIT * 2 ** (next.tries - 1), LONGEST_WAIT));
      hurry = () => { clearTimeout(timer); go(); };
    });
  };
  const sendAll = async (): Promise<void> => {
    if (isSending) return;
    isSending = true;
    while (line.length) {
      const [next] = line;
      const slow = setTimeout(keep, LONG_ENOUGH);
      try {
        await post(next.change);
        leave(next, 'saved');
      } catch (e) {
        const problem = asBackendError(e);
        const isAway = problem.kind === 'offline' || problem.kind === 'not-farend';
        if (isAway || problem.kind === 'busy' || problem.kind === 'slow-down') { await holdOn(next, isAway); continue; }
        leave(next, 'refused');
        onRefused(next.change, problem, next.isKept);
      } finally { clearTimeout(slow); }
      count();
    }
    isSending = false;
  };

  return {
    add: (change: Mine): Promise<End> => new Promise((end) => {
      const w: Waiting = { change, tries: 0, isKept: isStuck, end };
      line = [...line, w];
      if (isStuck) end('kept');
      count();
      void sendAll();
    }),
    /** Takes out one that has no point any more. */
    drop: (change: Mine): void => { for (const w of line) if (w.change === change) leave(w, 'refused'); },
    waiting: (): Mine[] => line.map((w) => w.change),
    /** Farend has been heard from, so this is a good moment to try again. */
    hurry: (): void => hurry(),
  };
}
