// Looks at watched sites again and again, however many there are and whatever else is going on.
import type { LiveStore } from './live.ts';
import { asRefusal } from './problems.ts';
import type { Scans } from './scans.ts';

/**
 * Every few seconds, starts the most overdue site if none of our looks is still running. One at a time spreads the sites out
 * and always leaves room for a scan someone asks for. What is due is worked out from the database, so a restart changes nothing.
 */
export function createWatch({ live, scans, log, everyMs }: { live: LiveStore; scans: Scans; log: (line: string) => void; everyMs: number }) {
  let looking = false;
  /** What went wrong with each site last time. It is tried again within seconds, so the same trouble is only mentioned once. */
  const trouble = new Map<string, string>();
  const look = async (): Promise<void> => {
    if (looking || !scans.hasRoom()) return;
    looking = true;
    let next = '';
    try {
      next = live.due().find((id) => !scans.isRunning(id)) ?? '';
      if (!next) return;
      await scans.look(next);
      trouble.delete(next);
    } catch (e) {
      const why = asRefusal(e)?.message ?? String(e);
      if (why !== trouble.get(next)) log(`A watched site could not be looked at: ${why}`);
      trouble.set(next, why);
    } finally {
      looking = false;
    }
  };
  const timer = setInterval(() => void look(), everyMs);
  timer.unref();
  return { stop: (): void => clearInterval(timer) };
}
