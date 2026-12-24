// What people send, from the bytes that arrived to something a handler can use.
import type { FastifyInstance } from 'fastify';
import { canOpen } from '../discovery/net/json.ts';
import { routes } from '../shared/routes.ts';
import { Refusal } from './problems.ts';

declare module 'fastify' {
  interface FastifyRequest {
    /** The photos that were taken out of a site file before it was read. See putBack(). */
    lifted: Buffer[];
  }
}

const START = '"data:image/';
const IN_ITS_PLACE = 'data:image/lifted-';
const BACKSLASH = 0x5c;
/** Longer than anything else a site may hold: a note of 4,000 letters that take three bytes each. */
const LONG = 12_000;

/**
 * Takes the photos out of a file with a site in it, because as text they can take up four times the room, and leaves something short in
 * the place of each. What it returns still points into `raw`. One written in an unusual way stays where it is, which only costs memory.
 */
export function liftPhotos(raw: Buffer): { rest: Buffer; photos: Buffer[] } {
  const photos: Buffer[] = [];
  const rest: Buffer[] = [];
  let done = 0;
  for (let at = raw.indexOf(START); at >= 0;) {
    const end = raw.indexOf('"', at + START.length);
    if (end < 0) break;
    const photo = raw.subarray(at + 1, end);
    if (photo.length > LONG && raw[at - 1] !== BACKSLASH && !photo.includes(BACKSLASH)) {
      rest.push(raw.subarray(done, at + 1), Buffer.from(IN_ITS_PLACE + photos.length));
      photos.push(photo);
      done = end;
    }
    at = raw.indexOf(START, end);
  }
  return { rest: photos.length ? Buffer.concat([...rest, raw.subarray(done)]) : raw, photos };
}

/** The photo that something in the file stands for, or the thing itself when it was left where it was. */
export function putBack(url: string, lifted: Buffer[]): string {
  return url.startsWith(IN_ITS_PLACE) ? lifted[Number(url.slice(IN_ITS_PLACE.length))]?.toString('latin1') ?? '' : url;
}

/** Plain text is what a form on another website can send, so only JSON is read. A request with nothing in it is fine too. */
export function readJsonOnly(app: FastifyInstance): void {
  const read = app.getDefaultJsonParser('error', 'error');
  app.removeAllContentTypeParsers();
  app.decorateRequest('lifted');
  app.addContentTypeParser<Buffer>('application/json', { parseAs: 'buffer' }, (req, body, done) => {
    if (!body.length) { done(null, undefined); return; }
    const { rest, photos } = req.routeOptions.url === routes.importSite.path ? liftPhotos(body) : { rest: body, photos: [] };
    req.lifted = photos;
    if (canOpen(rest)) read(req, rest.toString(), done); else done(new Refusal(413, 'too-big', 'There is more in that than Farend can take in at once.'));
  });
}
