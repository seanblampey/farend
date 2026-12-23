// Keeps track of the scan under way, also when live updates drop out in the middle of one.
import type { SiteEvent, SiteLive, Stage } from '../../shared/schema.ts';
import { sortStages } from './stages.ts';

export type ScanView = { id: string; /** Where it is looking. */ targets: string[]; stages: Stage[]; found: number; recent: string[] };
export type ScanState = {
  scan: ScanView | null;
  /** Where someone on this page asked it to look. Empty for a scan that somebody else, or Farend keeping watch, has started. */
  scanAsked: string[];
  /** How the last one ended, and whether it was started on this page. */
  scanEnded: { ok: boolean; message: string; at: number; mine: boolean } | null;
};

const LOST = 'The scan ended while the connection was down. Nothing from it was saved.';
/** When the connection is back, the server says straight away that a scan is still going. */
const MOMENT = 2000;

export function followScan(get: () => ScanState & { live: SiteLive }, set: (s: Partial<ScanState>) => void) {
  let isUp = true;
  /** Set while a scan may be going that nothing is heard about, to the newest results there were by then. */
  let missing: { last: string } | null = null;
  let waiting: ReturnType<typeof setTimeout> | undefined;

  const last = (): string => get().live.lastScan?.id ?? '';
  const settle = (): void => { missing = null; clearTimeout(waiting); };
  const end = (ok: boolean, message: string): void => { settle(); set({ scan: null, scanAsked: [], scanEnded: { ok, message, at: Date.now(), mine: get().scanAsked.length > 0 } }); };
  return {
    /** Someone here has asked for one. */
    ask(targets: string[]): void { set({ scanAsked: targets }); if (!isUp) missing ??= { last: last() }; },
    turnedDown(): void { set({ scanAsked: [] }); if (!get().scan) settle(); },
    hear(e: Extract<SiteEvent, { type: 'scan' | 'scan-ended' }>): void {
      if (e.type === 'scan-ended') { end(e.ok, e.message); return; }
      const isAnother = missing && get().scan && get().scan?.id !== e.scanId;
      settle();
      set({ scan: { id: e.scanId, targets: e.targets, stages: sortStages(e.stages), found: e.found, recent: e.recent }, scanEnded: null, ...(isAnother ? { scanAsked: [] } : {}) });
    },
    /** Live updates have dropped out. */
    dropped(): void {
      isUp = false;
      clearTimeout(waiting);
      if (get().scan || get().scanAsked.length) missing ??= { last: last() };
    },
    /** The whole site has just been fetched. New results mean that it finished. None, and no word of it, mean that it ended without any. */
    caughtUp(up: boolean): void {
      isUp = up;
      if (!missing) return;
      if (last() !== missing.last) end(true, '');
      else if (up) { clearTimeout(waiting); waiting = setTimeout(() => end(false, LOST), MOMENT); }
    },
    close(): void { clearTimeout(waiting); },
  };
}
