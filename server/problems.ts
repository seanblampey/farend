// Turns anything that goes wrong into a short code for the website and a plain sentence for the person.
import type { z } from 'zod';
import { checkShape } from '../shared/checking.ts';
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

/** Checks something sent to us. Returns it tidied, or refuses with the first problem in plain words. */
export function check<T>(shape: z.ZodType<T>, value: unknown): T {
  const read = checkShape(shape, value);
  if (read.ok) return read.value;
  throw badRequest(read.message, read.index);
}

/* ------------------------------------------------------------------ from any error to a reply */

const sizeWords = (bytes: number): string => (bytes < 1024 * 1024 ? `${Math.floor(bytes / 1024)} kB` : `${Math.floor(bytes / (1024 * 1024))} MB`);
type Coded = Error & { code?: string; errcode?: number; statusCode?: number };

/** What to send back, or null when this is a fault in Farend rather than in what was asked. */
export function asRefusal(error: unknown, limit = 0): Refusal | null {
  if (error instanceof Refusal) return error;
  if (error instanceof OpError) return new Refusal(409, error.problem, error.message, { index: error.index });
  const { code = '', errcode = 0, statusCode = 500 } = (error ?? {}) as Coded;
  const kind = errcode & 0xff; // SQLite puts the details in the rest
  if (code === 'ENOSPC' || kind === 13) return new Refusal(507, 'disk-full', 'The disk is full, so that could not be saved. Free up some space where Farend is running, then try again.');
  if (code === 'EROFS' || kind === 8) return new Refusal(507, 'disk-locked', 'Farend isn’t allowed to save anything in its data folder. Its disk may have been locked after a fault. Look into that where Farend is running, then try again.');
  if (code === 'EIO' || kind === 10) return new Refusal(507, 'disk-failing', 'The disk Farend keeps its data on isn’t working properly, so that could not be saved. Save a copy of your sites while you still can, then have that disk looked at.');
  if (code === 'FST_ERR_CTP_BODY_TOO_LARGE' || code === 'FST_REQ_FILE_TOO_LARGE') return new Refusal(413, 'too-big', `That is too big to send. The most Farend takes here is ${sizeWords(limit)}.`);
  if (code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE') return new Refusal(415, 'wrong-type', 'Farend can’t read that kind of request.');
  if (code === 'FST_ERR_CTP_INVALID_JSON_BODY') return badRequest('That request arrived damaged. Try again.');
  // Whatever else the web framework turned away. Its own words are for programmers, so they stay out of the reply.
  if (statusCode >= 400 && statusCode < 500) return new Refusal(statusCode === 413 ? 413 : 400, 'bad-request', 'Farend couldn’t make sense of that request.');
  return null;
}

export const ourFault = (): Refusal => new Refusal(500, 'server-fault', 'Something went wrong inside Farend. Try again. If it keeps happening, look at the messages where Farend is running.');

export const toProblem = (r: Refusal): Problem => ({ error: r.kind, message: r.message, ...(r.index === undefined ? {} : { index: r.index }) });
