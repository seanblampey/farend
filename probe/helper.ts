// The on-site helper. It runs on a computer at a place the main Farend can't reach, looks at the network there with the same
// scanner, and sends back what it finds. It only ever calls out to Farend: nothing listens, so no doors need opening.
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { ScanError, listNetworks, runScan } from '../discovery/index.ts';
import { routes } from '../shared/routes.ts';
import type { ScanReport } from '../shared/schema.ts';
import { count, listOf } from '../shared/words.ts';
import { StartProblem, checkNode, readSwitch } from '../server/config.ts';
import { isPublicAddress } from '../server/ip.ts';

export const USAGE = `Looks at the network this computer is on and tells your Farend what is there.

  node farend-probe.mjs --server http://10.0.0.5:4870 --token far_...

  --server    The address you open Farend at.
  --token     The token Farend showed when you added this helper. It can also go in FAREND_PROBE_TOKEN,
              which keeps it out of the list of running programs.
  --every     Minutes between looks, from 5 to 1440. It is 15 if you leave this out.
  --targets   What to look at, with commas in between: 10.0.0.0/24,10.0.1.10-50. If you leave this out, it is
              the network this computer is on.
  --once      Look once, then stop.`;

export type Tools = {
  scanner: { runScan: typeof runScan; listNetworks: typeof listNetworks };
  /** For whoever just started it. */
  say: (line: string) => void;
  /** For whoever looks later at how it has been going. */
  log: (line: string) => void;
  signal: AbortSignal;
  /** How long to wait before each new try at sending a report. */
  retries: number[];
  /** How long a minute takes. Only tests are in a hurry. */
  minute?: number;
};
type Settings = { server: string; token: string; every: number; targets: string[]; once: boolean; allowPublic: boolean };

/** Something only the person who started it can fix, in words for them. */
class Stop extends StartProblem {}
/** The same, unless it has worked before. Then it is more likely passing trouble, such as a network that is down for a while. */
class Doubt extends Stop {}
const MINUTE = 60_000;
/** Lines one look may add to the log when parts of it go wrong. */
const MOST_LINES = 5;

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
  let hasWorked = false;
  for (;;) {
    const began = Date.now();
    const outcome = await look(s, tools).catch((e: unknown) => {
      if (!hasWorked || !(e instanceof Doubt)) throw e;
      log(e.message);
      return 'failed' as const;
    });
    hasWorked ||= outcome === 'sent';
    if (s.once) return outcome === 'sent' ? 0 : 1;
    const rest = outcome === 'no-network' ? 0 : s.every * minute - (Date.now() - began);
    await wait(Math.max(minute, rest), undefined, { signal });
  }
}

/** One look at the network, and one report. Trouble that may pass by itself is mentioned and left for next time. */
async function look(s: Settings, { scanner, log, signal, retries }: Tools): Promise<'sent' | 'failed' | 'no-network'> {
  const targets = s.targets.length ? s.targets : await ownNetworks(scanner);
  if (!targets.length) {
    log(`This computer isn’t on a network that can be looked at. Connect it to one, or say where to look with --targets.${s.once ? '' : ' The helper will check again in a minute.'}`);
    return 'no-network';
  }
  log(`Looking at ${listOf(targets, 6)}.`);
  let lines = 0;
  let report: ScanReport;
  try {
    report = await scanner.runScan({
      targets, speed: 'normal', services: true, credentials: [], allowPublic: s.allowPublic, signal,
      onProblem: (step, e) => { if (lines++ < MOST_LINES) log(`Part of that look went wrong, at “${step}”: ${e instanceof Error ? e.message : String(e)}`); },
    });
  } catch (e) {
    if (signal.aborted) throw e;
    if (e instanceof ScanError) throw new Doubt(e.message);
    log(`That look didn’t work: ${e instanceof Error ? e.message : String(e)}`);
    return 'failed';
  }
  const found = `Found ${count(report.hosts.filter((h) => h.online).length, 'device')}`;
  for (const pause of [0, ...retries]) {
    if (pause) await wait(pause, undefined, { signal });
    const trouble = await send(s, report, signal);
    if (!trouble) { log(`${found} and told Farend.`); return 'sent'; }
    log(`${found}, but couldn’t tell Farend. ${trouble}`);
  }
  return 'failed';
}

/** Asked again each time, because a laptop moves between networks. */
async function ownNetworks(scanner: Tools['scanner']): Promise<string[]> {
  const all = await scanner.listNetworks();
  const best = all.filter((n) => n.suggested);
  return (best.length ? best : all.slice(0, 1)).map((n) => n.cidr);
}

/** Sends a report. Gives back what went wrong if it is worth trying again, or null when it arrived. */
async function send(s: Settings, report: ScanReport, signal: AbortSignal): Promise<string | null> {
  let reply: Response;
  try {
    reply = await fetch(s.server + routes.probeReport.path, {
      method: routes.probeReport.method, headers: { authorization: `Bearer ${s.token}`, 'content-type': 'application/json' }, body: JSON.stringify(report),
      redirect: 'manual', // following one could hand the token to somebody else
      signal: AbortSignal.any([signal, AbortSignal.timeout(2 * MINUTE)]),
    });
  } catch (e) {
    if (signal.aborted) throw e;
    return whyNoAnswer(e as Error, s.server);
  }
  const text = await reply.text().catch(() => '');
  if (reply.status === 200) return null;
  if (reply.status >= 300 && reply.status < 400) throw new Doubt(`${s.server} sends visitors on to ${reply.headers.get('location') ?? 'another address'}. Use that address for --server instead.`);
  const said = readMessage(text);
  if (!said) throw new Doubt(`Something answered at ${s.server}, but it doesn’t look like Farend. Check the address.`);
  if (reply.status === 401) throw new Stop(said);
  return said;
}

function readMessage(text: string): string {
  try {
    const { message } = JSON.parse(text) as { message?: unknown };
    return typeof message === 'string' ? message : '';
  } catch {
    return '';
  }
}

function whyNoAnswer(e: Error, server: string): string {
  const { code = '' } = (e.cause ?? {}) as { code?: string };
  if (e.name === 'TimeoutError') return 'It took too long to answer.';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `This computer can’t find ${new URL(server).hostname}. Check the address.`;
  if (/CERT|SELF_SIGNED|ISSUER/.test(code)) return 'This computer doesn’t trust its certificate. If you made the certificate yourself, start the helper with NODE_EXTRA_CA_CERTS set to its file.';
  return `Nothing answered at ${server}. Check that Farend is running and that this computer can reach it.`;
}

/* ------------------------------------------------------------------ settings */

export function readSettings(argv: string[], env: Record<string, string | undefined>): Settings {
  let given;
  try {
    given = parseArgs({ args: argv, options: { server: { type: 'string' }, token: { type: 'string' }, every: { type: 'string' }, targets: { type: 'string' }, once: { type: 'boolean' } } }).values;
  } catch {
    throw new Stop(`Part of that isn’t something the helper knows.\n\n${USAGE}`);
  }
  const token = (given.token ?? env.FAREND_PROBE_TOKEN ?? '').trim();
  const every = Number(given.every ?? 15);
  if (!given.server) throw new Stop(`Say where your Farend is with --server.\n\n${USAGE}`);
  if (!/^[\w-]{20,}$/.test(token)) throw new Stop('The helper needs the token Farend showed when you added it. Use --token, or put it in FAREND_PROBE_TOKEN.');
  if (!Number.isInteger(every) || every < 5 || every > 1440) throw new Stop('--every is the number of minutes between looks, from 5 to 1440.');
  return {
    server: readServer(given.server), token, every, once: given.once ?? false,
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

export function start(): void {
  const stop = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => stop.abort());
  const say = (line: string): void => console.log(line);
  const log = (line: string): void => say(`${new Date().toTimeString().slice(0, 5)}  ${line}`);
  const why = (e: unknown): string => (e instanceof Error ? e.stack : undefined) ?? String(e);
  // One odd reply from the network shouldn't end a helper nobody is sitting beside.
  process.on('uncaughtException', (e) => log(`Something unexpected went wrong, but the helper is still running. ${why(e)}`));
  runHelper(process.argv.slice(2), process.env, { scanner: { runScan, listNetworks }, say, log, signal: stop.signal, retries: [5000, 20_000, 60_000] })
    .then((code) => process.exit(code), (e: unknown) => { log(`The helper has stopped because something unexpected went wrong. ${why(e)}`); process.exit(1); });
}
