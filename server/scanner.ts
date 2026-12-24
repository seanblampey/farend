// The scanner as a program of its own. Farend starts one for each job, and gives it that as its first message: see apart.ts.
// It stays for as long as the line to Farend is open, so it never outlives Farend, however that ends.
import { writeFileSync } from 'node:fs';
import { ScanError, runScan, testCredential } from '../discovery/index.ts';
import { placeNow } from '../discovery/place.ts';
import type { UnifiLogin } from '../discovery/unifi/index.ts';
import type { NewCredential, ScanReport, StageId } from '../shared/schema.ts';
import type { Job, Word } from './apart.ts';

const PACE = 100; // ms
/** How long whatever is still going gets to put its things away once Farend has hung up. */
const GRACE = 1000;
/** Far more than Farend writes down about one scan. */
const MOST_PROBLEMS = 50;
const MOST_ABOUT_ONE = 4000;

// Should the whole computer run out of memory, Linux ends this first, and not somebody's work.
try { writeFileSync('/proc/self/oom_score_adj', '500'); } catch { /* another kind of computer */ }
// Ctrl+C reaches every program in a window at once, and so does the end of a service. Farend is the one to say when this is over.
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => {});

const control = new AbortController();
const { signal } = control;
const tell = (word: Word): void => { if (process.connected) process.send?.(word, undefined, undefined, () => {}); };
const wordsOf = (e: unknown): string => ((e instanceof Error ? e.stack : undefined) ?? String(e)).slice(0, MOST_ABOUT_ONE);

/** What to do about an error nobody was waiting for. */
let stray = (e: unknown): void => tell({ say: 'failed', why: wordsOf(e) });
process.on('uncaughtException', (e) => stray(e));

/** Farend keeps the logins, so it is told what a console shows. */
const relay = (login: NewCredential, of: number): NewCredential | UnifiLogin =>
  (login.type === 'unifi' ? { ...login, onCertificate: (certificate) => tell({ say: 'certificate', of, certificate }) } : login);

async function scan({ credentials, ...options }: Extract<Job, { do: 'scan' }>['options']): Promise<ScanReport> {
  // One device can go by many names before the best one is known, and only the newest matters.
  const found = new Map<string, { key: string; label: string }>();
  let total = 0;
  let timer: NodeJS.Timeout | undefined;
  const passOn = (): void => {
    clearTimeout(timer);
    timer = undefined;
    if (found.size) tell({ say: 'found', found: [...found.values()], total });
    found.clear();
  };

  let [step, problems]: [StageId, number] = ['network', 0];
  const onProblem = (at: StageId, e: unknown): void => { if (problems++ < MOST_PROBLEMS) tell({ say: 'problem', step: at, why: wordsOf(e) }); };
  // Gear of all sorts answers, and one odd reply shouldn't cost us the rest.
  stray = (e) => onProblem(step, e);
  const report = await runScan({
    ...options, credentials: credentials.map(relay), signal, onProblem,
    onStages: (stages) => { step = stages.find((s) => s.state === 'running')?.id ?? step; tell({ say: 'stages', stages }); },
    onFound: ({ key, label, total: now }) => { found.set(key, { key, label }); total = now; timer ??= setTimeout(passOn, PACE); },
  });
  passOn();
  return report;
}

function work(job: Job): Promise<unknown> {
  switch (job.do) {
    case 'scan': return scan(job.options);
    case 'try': return testCredential(relay(job.login, 0), job.address);
    case 'place': return placeNow(job.last, job.targets, signal);
  }
}

let working = Promise.resolve();
process.once('message', (job: Job) => {
  working = work(job).then(
    (answer) => tell({ say: 'done', answer }),
    (e: unknown) => tell(e instanceof ScanError ? { say: 'refused', message: e.message } : { say: 'failed', why: wordsOf(e) }),
  );
});
process.on('disconnect', () => {
  control.abort();
  setTimeout(() => process.exit(), GRACE);
  void working.then(() => process.exit());
});
