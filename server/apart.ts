// Keeps the scanner apart from the website. What a network says about itself comes from anybody who is on it, so whatever listens
// to one is a program of its own, started for one job: see scanner.ts. Should it run out of memory, get stuck in a long sum or fall
// over, the website carries on and can say what happened.
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { getHeapStatistics } from 'node:v8';
import type { ScanOptions } from '../discovery/index.ts';
import { ScanError, stopped } from '../discovery/net/errors.ts';
import { checkStopped } from '../discovery/net/timing.ts';
import type { Look, Place } from '../discovery/place.ts';
import { listNetworks, planFor } from '../discovery/plan.ts';
import type { Tested, UnifiLogin } from '../discovery/unifi/index.ts';
import type { NewCredential, ScanReport, Stage, StageId } from '../shared/schema.ts';
import { Refusal } from './problems.ts';
import type { Scanner } from './scans.ts';

/** What Farend asks of it. It gets one of these, as its first message. */
export type Job =
  | { do: 'scan'; options: Pick<ScanOptions, 'targets' | 'speed' | 'services' | 'credentials' | 'allowPublic' | 'allowOwn'> }
  | { do: 'try'; login: NewCredential; address: string }
  | { do: 'place'; last: Look; targets: string[] };
/** What it says back. The last three end the job. */
export type Word =
  | { say: 'stages'; stages: Stage[] }
  | { say: 'found'; found: { key: string; label: string }[]; total: number }
  | { say: 'problem'; step: StageId; why: string }
  | { say: 'certificate'; /** Which of the logins it belongs to. */ of: number; certificate: string }
  | { say: 'done'; answer: unknown }
  | { say: 'refused'; message: string }
  | { say: 'failed'; why: string };

/** Beside the finished server, or beside this file when running straight from the source. */
const PROGRAM = [join(import.meta.dirname, 'scanner.mjs'), join(import.meta.dirname, 'scanner.ts')].find(existsSync) ?? join(import.meta.dirname, 'scanner.mjs');
/** The most memory one job may fill, in MB. On a small computer that is what Node would give the website too. */
const MEMORY = Math.min(2048, Math.floor(getHeapStatistics().heap_size_limit / 1024 / 1024));
/** How long it may take to leave when told to, in ms. */
const GRACE = 2000;
/** How much is kept of what it prints when it falls over. The first lines say why. */
const MOST_PRINTED = 4000;

const TOO_MUCH = 'There was more on that network than fits in this computer’s memory, so the scan was stopped. Nothing from it was saved. Try fewer addresses at a time.';

function start(file: string, memory: number): ChildProcess {
  const node = [process.execPath, `--max-old-space-size=${memory}`, '--disable-warning=ExperimentalWarning', file];
  // Without this, many computers save everything a program had in memory each time one falls over, which would fill the disk.
  const [program, ...args] = process.platform !== 'win32' && existsSync('/bin/sh') ? ['/bin/sh', '-c', 'ulimit -c 0; exec "$0" "$@"', ...node] : node;
  return spawn(program, args, { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], windowsHide: true });
}

/** Node says so itself when it has no room left. When the whole computer runs out, Linux ends the program without a word. */
function whyItEnded(code: number | null, how: NodeJS.Signals | null, printed: string): Error {
  if (how === 'SIGKILL' || /out of memory|bad_alloc/i.test(printed)) return new Refusal(500, 'too-much', TOO_MUCH);
  return new Error(`The scanner ended before it was done (${how ?? `code ${code}`}). ${printed}`);
}

/** The scanner, with a program of its own for everything that listens to a network. */
export function scannerApart({ file = PROGRAM, memory = MEMORY }: { file?: string; memory?: number } = {}): Required<Scanner> {
  /** Starts one, gives it the job and hands on what it says. It leaves once the line to it is closed. */
  const ask = <T>(job: Job, signal: AbortSignal | undefined, hear: (word: Word) => void): Promise<T> => new Promise((resolve, reject) => {
    checkStopped(signal);
    const child = start(file, memory);
    let printed = '';
    let late: NodeJS.Timeout | undefined;
    const hangUp = (): void => {
      if (late || child.exitCode !== null || child.signalCode !== null) return;
      late = setTimeout(() => child.kill('SIGKILL'), GRACE); // in the middle of a long sum it hears nothing
      if (child.connected) child.disconnect();
    };
    const end = (code: number | null, how: NodeJS.Signals | null): void => {
      clearTimeout(late);
      signal?.removeEventListener('abort', hangUp);
      reject(signal?.aborted ? stopped() : whyItEnded(code, how, printed)); // which changes nothing if it had an answer
    };
    signal?.addEventListener('abort', hangUp, { once: true });
    child.stderr?.setEncoding('utf8').on('data', (text: string) => { if (printed.length < MOST_PRINTED) printed += text; });
    child.on('message', (word: Word) => {
      switch (word.say) {
        case 'done': resolve(word.answer as T); break;
        case 'refused': reject(new ScanError(word.message)); break;
        case 'failed': reject(new Error(word.why)); break;
        default: hear(word); return;
      }
      hangUp();
    });
    child.on('error', reject); // it could not even be started
    child.on('close', end); // by now everything it said has arrived
    child.on('exit', (code, how) => { if (late) end(code, how); }); // Node never says 'close' about one we hung up on
    child.send(job, () => {}); // when it is gone already, 'close' says why
  });

  /** Whoever keeps the logins is on this side. */
  const remember = (logins: NewCredential[], word: Word): void => {
    if (word.say === 'certificate') (logins[word.of] as UnifiLogin | undefined)?.onCertificate?.(word.certificate);
  };

  return {
    listNetworks, // only reads this computer's own settings
    async runScan(o): Promise<ScanReport> {
      checkStopped(o.signal);
      planFor(o); // so that a mistake in what somebody typed comes straight back to them
      const { targets, speed, services, credentials, allowPublic, allowOwn } = o;
      return ask<ScanReport>({ do: 'scan', options: { targets, speed, services, credentials, allowPublic, allowOwn } }, o.signal, (word) => {
        switch (word.say) {
          case 'stages': o.onStages?.(word.stages); break;
          case 'found': for (const f of word.found) o.onFound?.({ ...f, total: word.total }); break;
          case 'problem': o.onProblem?.(word.step, word.why); break;
          default: remember(credentials, word);
        }
      });
    },
    testCredential: async (login, address, signal) => ask<Tested>({ do: 'try', login, address }, signal, (word) => remember([login], word)),
    async placeNow(last, targets, signal): Promise<Place> {
      if (!last) return 'unsure';
      const hosts = last.hosts.map(({ mac, ips, kind, online, privateMac }) => ({ mac, ips, kind, online, privateMac }));
      try {
        return await ask<Place>({ do: 'place', last: { vantage: last.vantage, hosts }, targets }, signal, () => {});
      } catch {
        checkStopped(signal);
        return 'unsure'; // whatever is wrong, a proper look has better words for it
      }
    },
  };
}
