// Looks at watched sites again and again, however many there are and whatever else is going on.
import type { LiveStore } from './live.ts';
import type { Scans } from './scans.ts';

/**
 * Every few seconds, starts the most overdue site if none of our looks is still running. One at a time spreads the sites out
 * and always leaves room for a scan someone asks for. What is due is worked out from the database, so a restart changes nothing.
 */
export function createWatch({ live, scans, log, everyMs }: { live: LiveStore; scans: Scans; log: (line: string) => void; everyMs: number }) {
  let looking = false;
  const timer = setInterval(() => {
    if (looking || !scans.hasRoom()) return;
    const next = live.due().find((id) => !scans.isRunning(id));
    if (!next) return;
    looking = true;
    scans.look(next).catch((e: unknown) => log(`A watched site could not be looked at: ${String(e)}`)).finally(() => { looking = false; });
  }, everyMs);
  timer.unref();
  return { stop: (): void => clearInterval(timer) };
}
