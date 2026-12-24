// The on-site helper. It runs on a computer at a place the main Farend can't reach, looks at the network there with the same
// scanner, and sends back what it finds. It only ever calls out to Farend: nothing listens, so no doors need opening.
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { ScanError, listNetworks, runScan } from '../discovery/index.ts';
import { isSelfAssigned } from '../discovery/net/interfaces.ts';
import { type Look, type Place, placeNow, placeOf } from '../discovery/place.ts';
import { StartProblem, checkNode, readSwitch } from '../server/config.ts';
import { isPublicAddress } from '../server/ip.ts';
import type { ScanReport } from '../shared/schema.ts';
import { count, listOf } from '../shared/words.ts';
import { type Note, openNote } from './note.ts';
import { Doubt, Stop, tell } from './tell.ts';

export const USAGE = `Looks at the network this computer is on and tells your Farend what is there.

  node farend-probe.mjs --server http://10.0.0.5:4870 --token far_...

  --server    The address you open Farend at.
  --token     The token Farend showed when you added this helper. It can also go in FAREND_PROBE_TOKEN,
              which keeps it out of the list of running programs.
  --every     Minutes between looks, from 5 to 1440. It is 15 if you leave this out.
  --targets   What to look at, with commas in between: 10.0.0.0/24,10.0.1.10-50. If you leave this out, it is
              the network this computer is on.
  --gentle    Go slowly, for old or delicate equipment.
  --once      Look once, then stop.`;

export type Tools = {
  /** Without `placeNow` every network is taken for the right one. */
  scanner: { runScan: typeof runScan; listNetworks: typeof listNetworks; placeNow?: typeof placeNow };
  /** For whoever just started it. */
  say: (line: string) => void;
  /** For whoever looks later at how it has been going. */
  log: (line: string) => void;
  signal: AbortSignal;
  /** How long to wait before each new try at sending a report. */
  retries: number[];
  /** How long a minute takes. Only tests are in a hurry. */
  minute?: number;
  /** Where it may leave its note. Without one it has to get to know its network again each time it starts. */
  folder?: string;
};
type Settings = { server: string; token: string; every: number; targets: string[]; once: boolean; gentle: boolean; allowPublic: boolean };
/** How a look ended. `why` there was none is only said once, not each time. `again` is the minutes until the next. */
type Ended = { sent: boolean; why: string; again: number };

const MINUTE = 60_000;
/** Lines one look may add to the log when parts of it go wrong. */
const MOST_LINES = 5;
/** The same reason is repeated after this many times, for whoever only reads the end of the log. */
const REMIND = 60;
/** Minutes between checks whether a computer that was carried off is back. */
const BACK_YET = 15;

/** Runs until it is told to stop, or once. Gives back 0 when all went well and 1 when someone needs to do something. */
export async function runHelper(argv: string[], env: Record<string, string | undefined>, tools: Tools): Promise<number> {
  const { say, log, signal } = tools;
  if (argv.includes('--help')) { say(USAGE); return 0; }
  let settings: Settings | null = null;
  try {
    checkNode();
    settings = readSettings(argv, env);
    if (isInTheOpen(settings.server)) say('Take care: this address starts with http, so anyone on the way can read what is sent. Use https if you can.');
    return await keepLooking(settings, tools);
  } catch (e) {
    if (signal.aborted) return 0;
    if (!(e instanceof StartProblem)) throw e;
    (settings ? log : say)(e.message);
    return 1;
  }
}

async function keepLooking(s: Settings, tools: Tools): Promise<number> {
  const { log, signal, minute = MINUTE } = tools;
  const note = openNote(tools.folder ?? '', [s.server, s.token, ...s.targets]);
  let [why, times] = ['', 0];
  for (;;) {
    const since = stopwatch();
    const ended = await lookUndisturbed(s, note, tools).catch((e: unknown): Ended => {
      if (!note.last || !(e instanceof Doubt)) throw e;
      log(e.message);
      return { sent: false, why: '', again: s.every };
    });
    times = ended.why === why ? times + 1 : 0;
    why = ended.why;
    if (why && times % REMIND === 0) log(why);
    if (s.once) return ended.sent ? 0 : 1;
    do await wait(minute, undefined, { signal }); while (since() < ended.again * minute);
  }
}

/** Time gone by. The clock can be set to another time, and what counts on regardless may stop while the computer sleeps. */
function stopwatch(): () => number {
  const [clock, steady] = [Date.now(), performance.now()];
  return () => Math.max(Date.now() - clock, performance.now() - steady);
}

/**
 * One look, dropped as soon as the computer has slept or its clock has been changed. It may have woken up somewhere else, whatever
 * didn't answer in time would be called quiet, and the dates in the report would be wrong.
 */
async function lookUndisturbed(s: Settings, note: Note, tools: Tools): Promise<Ended> {
  const spoilt = new AbortController();
  let at = Date.now();
  const check = setInterval(() => { if (Math.abs(Date.now() - at) > MINUTE) spoilt.abort(); at = Date.now(); }, 1000);
  try {
    return await look(s, note, { ...tools, signal: AbortSignal.any([tools.signal, spoilt.signal]) });
  } catch (e) {
    if (tools.signal.aborted || !spoilt.signal.aborted) throw e;
    return { sent: false, again: 1, why: `The computer slept, or its clock was changed, in the middle of a look. Nothing from it was sent.${s.once ? '' : ' The helper will look again in a minute.'}` };
  } finally { clearInterval(check); }
}

/** One look at the network, and one report. Trouble that may pass by itself is mentioned and left for next time. */
async function look(s: Settings, note: Note, { scanner, log, signal, retries }: Tools): Promise<Ended> {
  const targets = await whereToLook(s, scanner);
  if (!targets.length) {
    const what = s.targets.length ? 'This computer isn’t on a network. Connect it to one.' : 'This computer isn’t on a network that can be looked at. Connect it to one, or say where to look with --targets.';
    return { sent: false, again: 1, why: `${what}${s.once ? '' : ' The helper will check again in a minute.'}` };
  }
  const elsewhere = (): Ended => ({
    sent: false, again: Math.min(s.every, BACK_YET),
    why: `This computer isn’t on the network this helper looks after, so nothing ${s.once ? 'was sent to Farend' : 'is sent to Farend until it is back'}. If you moved it on purpose, ${note.file && `delete ${note.file} and `}start it again.`,
  });
  const at = async (known: Look | null): Promise<Place> => await scanner.placeNow?.(known, targets, signal) ?? 'unsure';
  const place = await at(note.last);
  if (place === 'elsewhere' || (place === 'unsure' && await at(note.away) === 'same')) return elsewhere();

  log(`Looking at ${listOf(targets, 6)}.`);
  let lines = 0;
  let report: ScanReport;
  try {
    report = await scanner.runScan({
      targets, speed: s.gentle ? 'gentle' : 'normal', services: true, credentials: [], allowPublic: s.allowPublic, allowOwn: true, signal,
      onProblem: (step, e) => { if (lines++ < MOST_LINES) log(`Part of that look went wrong, at “${step}”: ${e instanceof Error ? e.message : String(e)}`); },
    });
  } catch (e) {
    if (signal.aborted) throw e;
    if (e instanceof ScanError) throw new Doubt(e.message);
    log(`That look didn’t work: ${e instanceof Error ? e.message : String(e)}`);
    return { sent: false, why: '', again: s.every };
  }
  if (place === 'unsure' && placeOf(note.last, report) === 'elsewhere') {
    note.away = report;
    return elsewhere();
  }

  const found = `Found ${count(report.hosts.filter((h) => h.online).length, 'device')}`;
  for (const pause of [0, ...retries]) {
    if (pause) await wait(pause, undefined, { signal });
    const trouble = await tell(s.server, s.token, report, signal);
    if (!trouble) {
      log(`${found} and told Farend.`);
      note.keep(report);
      return { sent: true, why: '', again: s.every };
    }
    log(`${found}, but couldn’t tell Farend. ${trouble.why}`);
    if (!trouble.soon) break;
  }
  return { sent: false, why: '', again: s.every };
}

/** Asked again each time, because networks come and go. Nothing, while there is none. */
async function whereToLook(s: Settings, scanner: Tools['scanner']): Promise<string[]> {
  // An address the computer made up for itself only means that the network isn't there yet.
  const all = (await scanner.listNetworks()).filter((n) => !isSelfAssigned(n.cidr));
  if (s.targets.length) return all.length ? s.targets : [];
  // A VPN leads to somebody else's network, and a virtual one with no way out only to what runs on this computer.
  const real = all.filter((n) => n.type !== 'vpn' && (n.type !== 'virtual' || n.gateway));
  const best = real.find((n) => n.suggested) ?? real[0];
  return best ? [best.cidr] : [];
}

/* ------------------------------------------------------------------ settings */

export function readSettings(argv: string[], env: Record<string, string | undefined>): Settings {
  let given;
  try {
    given = parseArgs({ args: argv, options: { server: { type: 'string' }, token: { type: 'string' }, every: { type: 'string' }, targets: { type: 'string' }, gentle: { type: 'boolean' }, once: { type: 'boolean' } } }).values;
  } catch {
    throw new Stop(`Part of that isn’t something the helper knows.\n\n${USAGE}`);
  }
  const token = (given.token ?? env.FAREND_PROBE_TOKEN ?? '').trim();
  const every = Number(given.every ?? 15);
  if (!given.server) throw new Stop(`Say where your Farend is with --server.\n\n${USAGE}`);
  if (!/^[\w-]{20,}$/.test(token)) throw new Stop('The helper needs the token Farend showed when you added it. Use --token, or put it in FAREND_PROBE_TOKEN.');
  if (!Number.isInteger(every) || every < 5 || every > 1440) throw new Stop('--every is the number of minutes between looks, from 5 to 1440.');
  return {
    server: readServer(given.server), token, every, once: given.once ?? false, gentle: given.gentle ?? false,
    targets: (given.targets ?? '').split(',').map((x) => x.trim()).filter(Boolean),
    allowPublic: readSwitch('FAREND_ALLOW_PUBLIC', env.FAREND_ALLOW_PUBLIC ?? ''),
  };
}

/** Takes 'nas.local:4870' as well as a full address, because that is how people say it. */
function readServer(text: string): string {
  try {
    const u = new URL(text.includes('://') ? text : `http://${text}`);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error('not a plain web address');
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    throw new Stop(`“${text}” isn’t an address the helper can use. Use the one you open Farend at, such as http://10.0.0.5:4870`);
  }
}

const isInTheOpen = (server: string): boolean => {
  const { protocol, hostname } = new URL(server);
  return protocol === 'http:' && (isPublicAddress(hostname.replace(/^\[|\]$/g, '')) || /\.(?!local$|lan$|home$|internal$|arpa$|localhost$)[a-z]+$/i.test(hostname));
};

/* ------------------------------------------------------------------ running it for real */

/** `folder` is where it leaves its note: beside itself, unless told otherwise. */
export function start(folder = import.meta.dirname): void {
  const stop = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => stop.abort());
  const say = (line: string): void => console.log(line);
  const log = (line: string): void => say(`${new Date().toTimeString().slice(0, 5)}  ${line}`);
  const why = (e: unknown): string => (e instanceof Error ? e.stack : undefined) ?? String(e);
  // One odd reply from the network shouldn't end a helper nobody is sitting beside.
  process.on('uncaughtException', (e) => log(`Something unexpected went wrong, but the helper is still running. ${why(e)}`));
  runHelper(process.argv.slice(2), process.env, { scanner: { runScan, listNetworks, placeNow }, say, log, signal: stop.signal, retries: [5000, 20_000, 60_000], folder })
    .then((code) => process.exit(code), (e: unknown) => { log(`The helper has stopped because something unexpected went wrong. ${why(e)}`); process.exit(1); });
}
