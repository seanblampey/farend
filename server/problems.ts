// Turns anything that goes wrong into a short code for the website and a plain sentence for the person.
import type { z } from 'zod';
import { OpError } from '../shared/ops.ts';
import type { Problem } from '../shared/routes.ts';

export class Refusal extends Error {
  status: number;
  kind: string;
  /** Which change in a list was refused. */
  index: number | undefined;
  /** Seconds until it is worth trying again. */
  wait: number | undefined;
  constructor(status: number, kind: string, message: string, more: { index?: number; wait?: number } = {}) {
    super(message);
    this.name = 'Refusal';
    this.status = status;
    this.kind = kind;
    this.index = more.index;
    this.wait = more.wait;
  }
}

export const notFound = (message = 'That isn’t here. It may have been removed, or the address may be wrong.'): Refusal => new Refusal(404, 'not-found', message);
export const badRequest = (message: string, index?: number): Refusal => new Refusal(400, 'bad-request', message, { index });
export const signedOut = (): Refusal => new Refusal(401, 'signed-out', 'Sign in to do that.');
export const siteGone = (): Refusal => notFound('That site isn’t here. It may have been removed.');

/* ------------------------------------------------------------------ things typed in wrongly */

const FIELDS: Record<string, string> = {
  name: 'The name', email: 'The email address', password: 'The password', next: 'The new password', current: 'The current password',
  code: 'The code', address: 'The address', notes: 'The notes', note: 'The note', label: 'The label', caption: 'The caption', vlan: 'The VLAN',
  ip: 'The IP address', mac: 'The hardware address (MAC)', hostname: 'The network name', serial: 'The serial number', firmware: 'The firmware version',
  asset: 'The asset tag', link: 'The web address', publicUrl: 'The web address', text: 'The name of that end', spot: 'The place', model: 'The model',
  maker: 'The maker', color: 'The colour', meters: 'The length', watts: 'The power', speed: 'The speed', units: 'The height', every: 'The time between looks',
  targets: 'The networks to scan', community: 'The community', user: 'The user name', apiKey: 'The API key', q: 'The search',
};
const fieldName = (path: PropertyKey[] | undefined): string => {
  const last = path?.findLast((x) => typeof x === 'string') as string | undefined;
  return last ? FIELDS[last] ?? `“${last}”` : 'That';
};

type RawIssue = Parameters<z.core.$ZodErrorMap>[0];

/** Words for problems the shared shapes have no wording of their own for. */
function plainIssue(issue: RawIssue): string {
  const what = fieldName(issue.path);
  switch (issue.code) {
    case 'invalid_type': return issue.input === undefined ? `${what} is missing.` : `${what} isn’t something Farend can use.`;
    case 'too_big':
      if (issue.origin === 'string') return `${what} is too long. The most is ${issue.maximum} characters.`;
      if (issue.origin === 'array') return `${what} has too many entries. The most is ${issue.maximum}.`;
      return `${what} has to be ${issue.maximum} or less.`;
    case 'too_small':
      if (issue.origin === 'string' || issue.origin === 'array') return `${what} is missing.`;
      return `${what} has to be ${issue.minimum} or more.`;
    case 'invalid_value': return `${what} isn’t one of the choices.`;
    case 'invalid_format': return `${what} isn’t written the right way.`;
    case 'unrecognized_keys': return `Farend doesn’t know what “${issue.keys[0]}” means here.`;
    case 'invalid_union': {
      // Each shape it could have been has its own complaint. The last one is the real shape; the first is usually 'left empty'.
      const closest = issue.errors.at(-1)?.[0]?.message;
      return closest ? closest.replace(/^That(?= )/, what) : `${what} isn’t something Farend can use.`;
    }
    default: return `${what} isn’t something Farend can use.`;
  }
}

/** Checks something sent to us. Returns it tidied, or refuses with the first problem in plain words. */
export function check<T>(schema: z.ZodType<T>, value: unknown): T {
  const read = schema.safeParse(value, { error: plainIssue });
  if (read.success) return read.data;
  const [issue] = read.error.issues;
  const [list, position] = issue.path;
  // Messages written in the shared shapes have no full stop, because the website also shows them beside a field.
  const message = /[.!?]$/.test(issue.message) ? issue.message : `${issue.message}.`;
  throw badRequest(message, list === 'ops' && typeof position === 'number' ? position : undefined);
}

/* ------------------------------------------------------------------ from any error to a reply */

const megabytes = (bytes: number): string => `${Math.floor(bytes / (1024 * 1024))} MB`;
type Coded = Error & { code?: string; errcode?: number; statusCode?: number };

/** What to send back, or null when this is a fault in Farend rather than in what was asked. */
export function asRefusal(error: unknown, limit = 0): Refusal | null {
  if (error instanceof Refusal) return error;
  if (error instanceof OpError) return new Refusal(409, error.problem, error.message, { index: error.index });
  const { code = '', errcode, statusCode = 500 } = (error ?? {}) as Coded;
  if (code === 'ENOSPC' || errcode === 13) return new Refusal(507, 'disk-full', 'The disk is full, so that could not be saved. Free up some space where Farend is running, then try again.');
  if (code === 'FST_ERR_CTP_BODY_TOO_LARGE' || code === 'FST_REQ_FILE_TOO_LARGE') return new Refusal(413, 'too-big', `That is too big to send. The most Farend takes here is ${megabytes(limit)}.`);
  if (code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE') return new Refusal(415, 'wrong-type', 'Farend can’t read that kind of request.');
  if (code === 'FST_ERR_CTP_INVALID_JSON_BODY') return badRequest('That request arrived damaged. Try again.');
  // Whatever else the web framework turned away. Its own words are for programmers, so they stay out of the reply.
  if (statusCode >= 400 && statusCode < 500) return new Refusal(statusCode === 413 ? 413 : 400, 'bad-request', 'Farend couldn’t make sense of that request.');
  return null;
}

export const ourFault = (): Refusal => new Refusal(500, 'server-fault', 'Something went wrong inside Farend. Try again. If it keeps happening, look at the messages where Farend is running.');

export const toProblem = (r: Refusal): Problem => ({ error: r.kind, message: r.message, ...(r.index === undefined ? {} : { index: r.index }) });
