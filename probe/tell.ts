// Hands a report to Farend, and puts whatever comes back into words for whoever started the helper.
//
// The helper only stops for what is put right by starting it another way: another address, token, or copy of the helper.
// Everything else gets better by itself or on Farend's side, and then the helper should still be there.
import { request, type IncomingMessage, type RequestOptions } from 'node:http';
import { request as secureRequest } from 'node:https';
import { StartProblem } from '../server/config.ts';
import { Ok, Problem, routes, special } from '../shared/routes.ts';
import type { ScanReport } from '../shared/schema.ts';

/** Something only the person who started it can fix, in words for them. */
export class Stop extends StartProblem {}
/** The same, unless it has worked before. Then it is more likely passing trouble, such as a network that is down for a while. */
export class Doubt extends Stop {}

/** Why Farend didn't take a report. `soon` means that may be over in a moment. Otherwise the next look is early enough. */
export type Trouble = { why: string; soon: boolean };

const PATIENCE = 120_000;
const MEGABYTE = 1024 * 1024;
/** Farend answers in a line or two. */
const MOST_TO_READ = 256 * 1024;
const DATE = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

/** Gives back what went wrong when the helper should carry on, or null when the report arrived. */
export async function tell(server: string, token: string, report: ScanReport, signal: AbortSignal): Promise<Trouble | null> {
  const { method, path, limit = 0 } = routes.probeReport;
  const body = JSON.stringify(report);
  let [status, text, location] = [0, '', ''];
  try {
    const options = { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, signal: AbortSignal.any([signal, AbortSignal.timeout(PATIENCE)]) };
    [status, text, location] = await send(new URL(server + path), options, body);
  } catch (e) {
    if (signal.aborted) throw e;
    return { why: whyNoAnswer(e as Error, server), soon: true };
  }

  const said = readJson(text);
  if (status === 200 && Ok.safeParse(said).success) return null;
  if (status >= 300 && status < 400) {
    const advice = location.endsWith(path) ? 'Use that address for --server instead.' : 'If that is your Farend, use that address for --server. If it is a page to sign in at, the helper has to be let through without it.';
    throw new Doubt(`${server} sends visitors on to ${location.replace(path, '') || 'another address'}. ${advice}`);
  }
  if (status === 413) {
    return { why: `The report is ${Math.ceil(body.length / MEGABYTE)} MB, which is too big to get through. If another web server stands in front of Farend, let it take up to ${limit / MEGABYTE} MB. Otherwise look at fewer addresses with --targets.`, soon: false };
  }

  const problem = Problem.safeParse(said).data;
  if (!problem || !/^[a-z-]+$/.test(problem.error)) { // other programs refuse things in much the same shape, but not with Farend's codes
    const odd = `Something answered at ${server}, but it doesn’t look like Farend.`;
    if (status < 500) throw new Doubt(`${odd} Check the address, and that nothing in between asks people to sign in first.`);
    return { why: `${odd} If another web server stands in front of Farend, check that Farend itself is running.`, soon: true };
  }
  if (status === 401) throw new Stop(problem.message);
  const { origin } = new URL(server);
  if (status === 403 && server !== origin) throw new Doubt(`Farend is at ${origin}, not at ${server}. Use the shorter address for --server.`);
  if (status === 400 || status === 403 || status === 415) throw new Doubt(`This helper and your Farend are different versions. Fetch the helper again from ${server}${special.probeScript}, then start it again.`);
  return { why: problem.message, soon: status === 500 || status === 503 };
}

/**
 * Whatever answers may be anybody, so this does as little as it can with the answer: it reads only so much, unpacks nothing (which
 * `fetch` would), and goes nowhere else, because that could hand the token to somebody else.
 */
function send(to: URL, options: RequestOptions, body: string): Promise<[status: number, text: string, location: string]> {
  return new Promise((resolve, reject) => {
    const hear = (reply: IncomingMessage): void => {
      const parts: Buffer[] = [];
      let size = 0;
      const done = (): void => { resolve([reply.statusCode ?? 0, Buffer.concat(parts).toString('utf8'), reply.headers.location ?? '']); reply.destroy(); };
      reply.on('data', (part: Buffer) => { parts.push(part); size += part.length; if (size > MOST_TO_READ) done(); });
      reply.on('end', done);
      reply.on('error', reject);
    };
    const asking = (to.protocol === 'https:' ? secureRequest : request)(to, { ...options, agent: false }, hear);
    asking.on('error', reject);
    asking.end(body);
  });
}

function readJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; }
}

function whyNoAnswer(e: Error, server: string): string {
  const { code = '', cause } = e as NodeJS.ErrnoException;
  const { hostname } = new URL(server);
  if ((cause as Error | undefined)?.name === 'TimeoutError') return 'It took too long to answer.';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `This computer can’t find ${hostname}. Check the address.`;
  if (/NOT_YET_VALID|HAS_EXPIRED/.test(code)) return `This computer thinks it is ${DATE.format(Date.now())}, and Farend’s certificate isn’t valid then. If that is the wrong day, set the clock. If it is right, renew the certificate.`;
  if (/ALTNAME/.test(code)) return `Its certificate is for another name than ${hostname}. Use the address people open Farend at.`;
  if (/CERT|SELF_SIGNED|ISSUER|LEAF/.test(code)) return 'This computer doesn’t trust its certificate. If you made the certificate yourself, start the helper with NODE_EXTRA_CA_CERTS set to its file.';
  return `Nothing answered at ${server}. Check that Farend is running and that this computer can reach it.`;
}
