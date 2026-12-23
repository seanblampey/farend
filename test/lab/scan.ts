// Runs one scan inside the lab the way the server would, and writes down how it went.
//   node test/lab/scan.ts <order.json> <answer.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { listNetworks, runScan } from '../../discovery/index.ts';
import type { NetworkChoice, NewCredential, ScanReport, Stage } from '../../shared/schema.ts';

export type Order = {
  /** Left out: whatever network Farend itself suggests, which is what most people will press. */
  targets?: string[];
  speed: 'gentle' | 'normal';
  services: boolean;
  credentials: NewCredential[];
  allowPublic?: boolean;
  /** Presses Stop after this long. */
  stopAfter?: number;
};
export type Answer = {
  networks: NetworkChoice[]; targets: string[]; report: ScanReport | null; error: string;
  seconds: number; peakMb: number; found: number;
  /** How the eight steps ended, and how long each took. */
  steps: { id: string; state: string; note: string; seconds: number }[];
};

if (process.argv[1]?.endsWith('lab/scan.ts')) {
  const [, , orderFile, answerFile] = process.argv;
  const order = JSON.parse(readFileSync(orderFile, 'utf8')) as Order;
  const networks = await listNetworks();
  const targets = order.targets ?? networks.filter((n) => n.suggested).map((n) => n.cidr);
  const answer: Answer = { networks, targets, report: null, error: '', seconds: 0, peakMb: 0, found: 0, steps: [] };
  const began = performance.now();
  const started = new Map<string, number>();
  const ended = new Map<string, number>();
  let last: Stage[] = [];
  const stop = new AbortController();
  if (order.stopAfter) setTimeout(() => stop.abort(), order.stopAfter).unref();
  const weigh = setInterval(() => { answer.peakMb = Math.max(answer.peakMb, process.memoryUsage().rss / 1e6); }, 200);
  try {
    answer.report = await runScan({
      targets, speed: order.speed, services: order.services, credentials: order.credentials, allowPublic: order.allowPublic, signal: stop.signal,
      onFound: () => { answer.found++; },
      onStages: (stages) => {
        for (const s of stages) {
          if (s.state === 'running' && !started.has(s.id)) started.set(s.id, performance.now());
          if (['done', 'failed', 'skipped'].includes(s.state) && !ended.has(s.id)) ended.set(s.id, performance.now());
        }
        last = structuredClone(stages);
      },
    });
  } catch (e) { answer.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e); }
  clearInterval(weigh);
  answer.seconds = (performance.now() - began) / 1000;
  answer.steps = last.map((s) => ({ id: s.id, state: s.state, note: s.note, seconds: started.has(s.id) ? ((ended.get(s.id) ?? performance.now()) - started.get(s.id)!) / 1000 : 0 }));
  writeFileSync(answerFile, JSON.stringify(answer));
  // Anything still holding the program open after this is a leak, and shows up as a scan that never ends.
}
