// Runs scans: one at a time for each site, two at most altogether, with progress sent to every open page.
import { ScanError, type listNetworks, type runScan, type testCredential } from '../discovery/index.ts';
import { mergeScan } from '../shared/live.ts';
import { newId } from '../shared/make.ts';
import { ScanReport, type ScanRequest, type SiteEvent, type SiteLive, type Stage } from '../shared/schema.ts';
import { count } from '../shared/words.ts';
import type { Credentials } from './credentials.ts';
import type { Events } from './events.ts';
import { waitWords } from './limits.ts';
import type { LiveStore } from './live.ts';
import { Refusal, badRequest } from './problems.ts';
import { hideSecrets, secretsIn } from './safe.ts';

export type Scanner = { runScan: typeof runScan; listNetworks: typeof listNetworks; testCredential: typeof testCredential };

type Why = 'asked' | 'time' | 'removed' | 'closing';
type Scan = {
  id: string;
  targets: string[];
  stages: Stage[];
  found: number;
  /** The newest names, by host, so a better name replaces the first guess. */
  names: Map<string, string>;
  /** Settles once the scan is properly under way, or is refused, for example because a range is written wrongly. */
  begun: Promise<void>;
  done: Promise<void>;
  stop: (why: Why) => void;
};

const AT_ONCE = 2;
const SHOW_NAMES = 8;
const PACE = 250; // at most four updates a second
const SETTLE = 300;
const GRACE = 5000;
/** Lines one scan may add to the log when parts of it go wrong. A strange network could otherwise fill the disk. */
const MOST_LINES = 20;

export type Scans = ReturnType<typeof createScans>;

export function createScans(o: {
  scanner: Scanner; live: LiveStore; events: Events; credentials: Credentials;
  allowPublic: boolean; limitMs: number; log: (line: string) => void;
}) {
  const { scanner, live, events, credentials, log } = o;
  const running = new Map<string, Scan>();

  const progress = (s: Scan): SiteEvent => ({ type: 'scan', scanId: s.id, targets: s.targets, stages: s.stages, found: s.found, recent: [...s.names.values()].slice(-SHOW_NAMES) });

  /** Folds a report into what we know about a site. Also used for reports from an on-site helper. */
  const take = (siteId: string, report: ScanReport, also: (l: SiteLive) => SiteLive = (l) => l): string => {
    const known = new Set(live.get(siteId).hosts.map((h) => h.key));
    const { hosts } = live.update(siteId, (l) => also(mergeScan(l, report)));
    const here = report.hosts.filter((h) => h.online).length;
    // One we only knew by its IP address may have a new key now, but it keeps the day it was first seen.
    const fresh = hosts.filter((h) => h.online && !known.has(h.key) && Date.parse(h.firstSeen) >= Date.parse(report.startedAt)).length;
    if (!here) return 'Nothing answered.';
    return `Found ${count(here, 'device')}${known.size && fresh ? `, including ${count(fresh, 'new one')}` : ''}.`;
  };

  const start = (siteId: string, request: ScanRequest, by: 'person' | 'watch'): Scan => {
    if (running.has(siteId)) throw new Refusal(409, 'already-scanning', 'This site is being scanned already. Wait for that to finish, or stop it first.');
    if (running.size >= AT_ONCE) throw new Refusal(409, 'busy', `${count(AT_ONCE, 'other site')} are being scanned right now. Wait for one to finish, then try again.`);
    const logins = by === 'watch' ? credentials.useWhatIsLeft(request.credentialIds) : request.credentialIds.map(credentials.use);
    const secrets = logins.flatMap(secretsIn);
    const hide = (text: string): string => hideSecrets(text, secrets);
    const whyOf = (e: unknown): string => hide((e instanceof Error ? e.stack : undefined) ?? String(e));
    let lines = 0;

    const control = new AbortController();
    let why: Why | null = null;
    const begun = Promise.withResolvers<void>();
    begun.promise.catch(() => {}); // a watch has nobody waiting to be told
    let isBegun = false;
    const begin = (): void => { isBegun = true; begun.resolve(); };

    const tell = paced(PACE, () => { if (running.get(siteId) === scan) events.send(siteId, progress(scan)); });
    const scan: Scan = {
      id: newId('scan'), targets: request.targets, stages: [], found: 0, names: new Map(), begun: begun.promise, done: Promise.resolve(),
      stop: (reason) => { why ??= reason; control.abort(); },
    };
    const limit = setTimeout(() => scan.stop('time'), o.limitMs);
    const settled = setTimeout(begin, SETTLE);
    if (by === 'watch') begin();
    const stopped: Record<Why, string> = {
      asked: 'The scan was stopped. Nothing from it was saved.',
      time: `The scan was still going after ${waitWords(o.limitMs)}, so it was stopped. Try fewer addresses at a time.`,
      removed: 'The site was removed.',
      closing: 'Farend was closed, so the scan was stopped.',
    };

    const run = async (): Promise<{ ok: boolean; message: string; refused?: boolean }> => {
      try {
        const work = scanner.runScan({
          targets: request.targets, speed: request.speed, services: request.services, credentials: logins, signal: control.signal, allowPublic: o.allowPublic,
          onStages: (stages) => {
            scan.stages = stages.map((s) => ({ ...s, note: hide(s.note) }));
            if (stages.some((s) => s.state !== 'waiting')) begin();
            tell();
          },
          onFound: ({ key, label, total }) => { scan.names.set(key, hide(label)); scan.found = total; tell(); },
          onProblem: (step, e) => { if (lines++ < MOST_LINES) log(`Part of a scan went wrong, at “${step}”: ${whyOf(e)}`); },
        });
        const report = readReport(await Promise.race([work, tooLong(control.signal)]), scan.id, hide);
        if (why) return { ok: false, message: stopped[why] };
        // Remember what was asked for, so a watch knows what to repeat. One that is already on keeps its own networks.
        const remember = (l: SiteLive): SiteLive => (l.watch.on ? l : { ...l, watch: { ...l.watch, request } });
        return { ok: true, message: take(siteId, report, by === 'person' ? remember : undefined) };
      } catch (e) {
        if (why) return { ok: false, message: stopped[why] };
        if (e instanceof ScanError) return { ok: false, message: hide(e.message), refused: true };
        log(`A scan failed: ${whyOf(e)}`);
        return { ok: false, message: 'The scan stopped because something went wrong inside Farend. Nothing from it was saved.' };
      }
    };

    running.set(siteId, scan);
    live.looked(siteId);
    scan.done = run().then(({ ok, message, refused }) => {
      clearTimeout(limit);
      clearTimeout(settled);
      tell.cancel();
      running.delete(siteId);
      if (why !== 'removed') live.looked(siteId); // the next look is counted from the end of this one
      if (refused && !isBegun) begun.reject(badRequest(message)); // whoever pressed the button is told directly
      else { begin(); events.send(siteId, { type: 'scan-ended', scanId: scan.id, ok, message }); }
    });
    return scan;
  };

  return {
    /** Starts a scan someone asked for. Waits a moment first, so a mistake in what they typed comes straight back to them. */
    async start(siteId: string, request: ScanRequest): Promise<{ scanId: string }> {
      const scan = start(siteId, request, 'person');
      await scan.begun;
      return { scanId: scan.id };
    },
    /** Repeats a watched site's scan and waits for it to end. */
    look: async (siteId: string): Promise<void> => {
      const { request } = live.get(siteId).watch;
      if (request) await start(siteId, request, 'watch').done;
    },
    async stop(siteId: string, why: Why = 'asked'): Promise<void> {
      const scan = running.get(siteId);
      scan?.stop(why);
      await scan?.done;
    },
    stopAll: async (): Promise<void> => { await Promise.all([...running.values()].map((s) => { s.stop('closing'); return s.done; })); },
    take,
    isRunning: (siteId: string): boolean => running.has(siteId),
    hasRoom: (): boolean => running.size < AT_ONCE,
    /** Where a scan is up to, for a page that has just been opened. */
    progress: (siteId: string): SiteEvent[] => { const s = running.get(siteId); return s ? [progress(s)] : []; },
  };
}

/** Our own scanner made it, but it is full of words that came from the network, so it is checked like anything else. */
function readReport(report: ScanReport, id: string, hide: (text: string) => string): ScanReport {
  const read = ScanReport.safeParse({ ...report, id });
  if (!read.success) throw new Error(`The scan report doesn’t fit the contract at ${read.error.issues[0].path.join('.')}: ${read.error.issues[0].code}`);
  const { stages, advice } = read.data;
  return { ...read.data, stages: stages.map((s) => ({ ...s, note: hide(s.note) })), advice: advice.map((a) => ({ ...a, title: hide(a.title), text: hide(a.text) })) };
}

/** Rejects a few seconds after a scan was told to stop, in case something in it won't listen. */
const tooLong = (signal: AbortSignal): Promise<never> => new Promise((_, reject) => {
  signal.addEventListener('abort', () => { setTimeout(() => reject(new Error('The scan did not stop in time')), GRACE).unref(); }, { once: true });
});

/** Runs `fn` at most once every `ms`, and once more at the end if anything was held back. */
function paced(ms: number, fn: () => void): { (): void; cancel: () => void } {
  let timer: NodeJS.Timeout | null = null;
  let again = false;
  const run = (): void => {
    fn();
    timer = setTimeout(() => { timer = null; if (again) { again = false; run(); } }, ms);
  };
  return Object.assign(() => { if (timer) again = true; else run(); }, { cancel: () => { if (timer) clearTimeout(timer); timer = null; again = false; } });
}
