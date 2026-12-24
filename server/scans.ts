// Runs scans: one at a time for each site, two at most altogether, with progress sent to every open page.
import type { runScan } from '../discovery/index.ts';
import { type Look, type Place, placeOf } from '../discovery/place.ts';
import { ScanError, type listNetworks, longestScan } from '../discovery/plan.ts';
import type { Tested } from '../discovery/unifi/index.ts';
import { mergeScan } from '../shared/live.ts';
import { covering } from '../shared/live/targets.ts';
import { newId } from '../shared/make.ts';
import { type NewCredential, ScanReport, type ScanRequest, type SiteEvent, type SiteLive, type Stage } from '../shared/schema.ts';
import { count } from '../shared/words.ts';
import type { Credentials } from './credentials.ts';
import type { Events } from './events.ts';
import { waitWords } from './limits.ts';
import type { LiveStore } from './live.ts';
import { Refusal, asRefusal, badRequest } from './problems.ts';
import { hideSecrets, secretsIn } from './safe.ts';

/** The real one is in apart.ts. Without `placeNow`, a watch takes every network for the site's own. */
export type Scanner = {
  runScan: typeof runScan; listNetworks: typeof listNetworks;
  testCredential: (login: NewCredential, address: string, signal?: AbortSignal) => Promise<Tested>;
  placeNow?: (last: Look | null, targets: string[], signal?: AbortSignal) => Promise<Place>;
};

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
/** Minutes until a watch checks again whether this computer is back where it belongs. */
const BACK_YET = 15;
const elsewhere = (): Refusal => new Refusal(409, 'elsewhere', 'This computer isn’t on the site’s network. Farend looks again once it is back. If you moved it on purpose, scan the site once yourself.');

export type Scans = ReturnType<typeof createScans>;

export function createScans(o: {
  scanner: Scanner; live: LiveStore; events: Events; credentials: Credentials;
  allowPublic: boolean; /** The longest any scan may take. Without it, that goes by how much there is to look at. */ limitMs: number | undefined; log: (line: string) => void;
}) {
  const { scanner, live, events, credentials, log } = o;
  const running = new Map<string, Scan>();
  /** Where this computer was when it last looked at each site. The newest report may be a helper's, from another network. */
  const from = new Map<string, Look['vantage']>();
  /** Another network, by site, that a glance couldn't tell from the site's own. One look at it is enough. */
  const away = new Map<string, Look>();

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

  /** `last` is what to compare the report with when it isn't sure yet that this is the site's network. Someone who asks for a scan is always right. */
  const start = (siteId: string, request: ScanRequest, by: 'person' | 'watch', last: Look | null = null): Scan => {
    if (running.has(siteId)) throw new Refusal(409, 'already-scanning', 'This site is being scanned already. Wait for that to finish, or stop it first.');
    if (running.size >= AT_ONCE) throw new Refusal(409, 'busy', `${count(AT_ONCE, 'other site')} are being scanned right now. Wait for one to finish, then try again.`);
    const logins = by === 'watch' ? credentials.useWhatIsLeft(siteId, request.credentialIds) : credentials.use(siteId, request.credentialIds);
    live.looked(siteId); // a full disk stops the scan here, while there is nothing to tidy up yet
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
      stop: (reason) => { if (!why || reason === 'removed') why = reason; control.abort(); }, // nothing can be saved about a site that is gone
    };
    const limitMs = o.limitMs ?? longestScan(request);
    const limit = setTimeout(() => scan.stop('time'), limitMs);
    const settled = setTimeout(begin, SETTLE);
    if (by === 'watch') begin();
    const stopped: Record<Why, string> = {
      asked: 'The scan was stopped. Nothing from it was saved.',
      time: `The scan was still going after ${waitWords(limitMs)}, so it was stopped. Try fewer addresses at a time.`,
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
        if (placeOf(last, report) === 'elsewhere') {
          away.set(siteId, report);
          throw elsewhere();
        }
        from.set(siteId, report.vantage);
        if (by === 'person') away.delete(siteId); // whoever asks for a scan says that this is the place
        // Remember what was asked for, so a watch knows what to repeat. One that is already on keeps its own networks.
        const remember = (l: SiteLive): SiteLive => (l.watch.on ? l : { ...l, watch: { ...l.watch, request: { ...request, credentialIds: credentials.known(siteId, request.credentialIds) } } });
        return { ok: true, message: take(siteId, report, by === 'person' ? remember : undefined) };
      } catch (e) {
        if (why) return { ok: false, message: stopped[why] };
        if (e instanceof ScanError) return { ok: false, message: hide(e.message), refused: true };
        const said = asRefusal(e)?.message; // it could not be saved, for example because the disk is full
        log(`A scan failed: ${said ?? whyOf(e)}`);
        return { ok: false, message: said ?? 'The scan stopped because something went wrong inside Farend. Nothing from it was saved.' };
      }
    };

    running.set(siteId, scan);
    scan.done = run().then(({ ok, message, refused }) => {
      clearTimeout(limit);
      clearTimeout(settled);
      tell.cancel();
      running.delete(siteId);
      // The next look is counted from the end of this one, or from the start of it when the end can't be saved.
      try { if (why !== 'removed') live.looked(siteId); } catch (e) { log(`When a scan ended could not be saved: ${whyOf(e)}`); }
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
    /** Repeats a watched site's scan and waits for it to end. Nobody asked for this one, and a laptop may be in a cafe by now, so it makes sure of the place first. */
    look: async (siteId: string): Promise<void> => {
      const { watch: { request, every }, hosts, lastScan } = live.get(siteId);
      if (!request) return;
      const covered = covering(request.targets); // what a helper has found somewhere else says nothing about here
      const last = lastScan && { vantage: from.get(siteId) ?? lastScan.vantage, hosts: hosts.filter((h) => h.ips.some(covered)) };
      const at = async (known: Look | null): Promise<Place> => await scanner.placeNow?.(known, request.targets) ?? 'unsure';
      const place = await at(last);
      const isAway = place === 'elsewhere' || (place === 'unsure' && await at(away.get(siteId) ?? null) === 'same');
      // That took a moment. Someone may have pressed the button, or turned the watch off.
      if (!live.get(siteId).watch.on || running.has(siteId) || running.size >= AT_ONCE) return;
      if (isAway) {
        live.looked(siteId, Math.max(0, every - BACK_YET) * 60_000);
        throw elsewhere();
      }
      await start(siteId, request, 'watch', place === 'unsure' ? last : null).done;
    },
    async stop(siteId: string, why: Why = 'asked'): Promise<void> {
      const scan = running.get(siteId);
      scan?.stop(why);
      await scan?.done;
      if (why === 'removed') { from.delete(siteId); away.delete(siteId); }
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
