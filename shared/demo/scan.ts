// A pretend scan of the sample brewery, so people can see one without a network.
import { hostTitle } from '../live/names.ts';
import { newId, nowIso } from '../make.ts';
import { STAGES, type Host, type ScanReport, type Stage, type StageId } from '../schema.ts';
import { count } from '../words.ts';
import { demoReport } from './live.ts';

export type PlayOptions = {
  onStages: (stages: Stage[]) => void;
  onFound: (found: { key: string; label: string; total: number }) => void;
  signal?: AbortSignal;
  /** 1 is the normal pace (about 8 seconds). 0 finishes at once, for tests and reduced motion. */
  pace?: number;
  /** ISO time the scan starts. Defaults to now. */
  at?: string;
};

/** When each step starts and ends at the normal pace, in milliseconds. The next gets going before the last has quite finished. */
const TIMES: Record<StageId, [from: number, to: number]> = {
  network: [0, 500], sweep: [350, 3200], addresses: [2600, 3700], names: [3100, 5300], services: [3600, 6100], switches: [5300, 7000], cables: [6700, 7500], kinds: [7200, 8000],
};
const LENGTH = TIMES.kinds[1];
const FRAME = 100; // often enough for the lights to look alive
/** Answers come in the order the addresses are called, a few at once and then a gap. */
const UNEVEN = [0.1, 0.2, 0.9, 0.4, 0.5, 0.95, 0.1, 0.6, 0.7, 0.3, 0.9];
const answersAt = (i: number, n: number): number => { const [from, to] = [450, TIMES.sweep[1] - 100]; return from + ((to - from) * (i + UNEVEN[i % UNEVEN.length])) / n; };

/** What a step says about itself while it is still going. `part` runs from 0 to 1. */
function noteFor(id: StageId, part: number, hosts: Host[], found: number): string {
  const n = hosts.length;
  const some = (all: number): number => Math.floor(part * all);
  if (id === 'sweep') return `Calling 254 addresses, ${found} answered so far`;
  if (id === 'names') return `Asked ${count(n, 'device')} for their names, ${some(hosts.filter((h) => h.name).length)} answered so far`;
  if (id === 'services') return `Looked at ${count(some(n), 'device')}, ${some(hosts.filter((h) => h.services.length).length)} with something open`;
  return '';
}

function stagesAt(t: number, { stages, hosts }: ScanReport, found: number): Stage[] {
  return STAGES.map((id, i): Stage => {
    const [from, to] = TIMES[id];
    if (t >= to) return { ...stages[i] };
    if (t < from) return { id, state: 'waiting', progress: 0, note: '' };
    const part = (t - from) / (to - from);
    return { id, state: 'running', progress: Math.round(part * 100) / 100, note: noteFor(id, part, hosts, found) };
  });
}

const stopped = (): DOMException => new DOMException('The scan was stopped', 'AbortError');
function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = (): void => { clearTimeout(timer); reject(stopped()); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** Plays the eight steps, then gives back the same kind of report a real scan does. */
export async function playScan({ onStages, onFound, signal, pace = 1, at = nowIso() }: PlayOptions): Promise<ScanReport> {
  const lasts = pace > 0 ? LENGTH * pace : 0;
  const report = demoReport(newId('scan'), at, new Date(Date.parse(at) + lasts).toISOString());
  const { hosts } = report;
  let found = 0;
  const tell = (say: () => void): void => {
    if (signal?.aborted) throw stopped();
    say();
    if (signal?.aborted) throw stopped(); // whoever was listening may have been the one to stop it
  };
  const show = (t: number): void => {
    while (found < hosts.length && answersAt(found, hosts.length) <= t) {
      const h = hosts[found++];
      tell(() => onFound({ key: h.key, label: hostTitle(h), total: found }));
    }
    tell(() => onStages(stagesAt(t, report, found)));
  };

  // At once still means one step after another, so whoever is watching sees each of them start and finish.
  if (!lasts) for (const t of [...new Set(Object.values(TIMES).flat())].sort((a, b) => a - b)) show(t);
  else {
    // Goes by the clock, because browsers slow timers down on a page nobody is looking at.
    const began = performance.now();
    for (let t = 0; ; t = Math.min(LENGTH, (performance.now() - began) / pace)) {
      show(t);
      if (t >= LENGTH) break;
      await wait(Math.min(FRAME, lasts), signal);
    }
  }
  return report;
}
