// Sites: listing, adding, changing, finding things in them, their photos, and saving them to a file.
import { Readable } from 'node:stream';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { breathe } from '../discovery/net/timing.ts';
import { makePhoto } from '../shared/make.ts';
import { PhotoUpload, type SiteFile } from '../shared/routes.ts';
import type { Photo, Site, SiteCard } from '../shared/schema.ts';
import { readyToSearch, searchSites } from '../shared/search.ts';
import { siteCard } from '../shared/site-card.ts';
import { starterSite } from '../shared/starters.ts';
import { fileName } from '../shared/words.ts';
import { MOST_PHOTO, checkFits, readSiteFile, writeSiteFile } from './files.ts';
import { checkParams, type Handlers } from './http.ts';
import { cleanPicture } from './images.ts';
import type { LiveStore } from './live.ts';
import type { Photos } from './photos.ts';
import { asRefusal, badRequest, check } from './problems.ts';
import type { Scans } from './scans.ts';
import type { Shares } from './shares.ts';
import { freshSiteId, type SiteStore } from './sites.ts';

type Tools = { sites: SiteStore; live: LiveStore; photos: Photos; scans: Scans; shares: Shares; now: () => number };
type Names = 'sites' | 'addSite' | 'importSite' | 'site' | 'removeSite' | 'changeSite' | 'activity' | 'pastChange' | 'search';
const MOST_HITS = 50;

export function siteHandlers({ sites, live, photos, scans, shares, now }: Tools): Pick<Handlers, Names> {
  const iso = (): string => new Date(now()).toISOString();
  /** Looks at every site, and lets everybody else have a turn after each, because a big one takes a while the first time after a change. */
  const oneByOne = async (look: (id: string) => void): Promise<void> => {
    for (const id of sites.ids()) {
      if (sites.has(id)) look(id); // somebody may have removed it by now
      await breathe();
    }
  };
  return {
    sites: async () => {
      const cards: SiteCard[] = [];
      await oneByOne((id) => cards.push(siteCard(sites.get(id), live.get(id))));
      return cards.sort((a, b) => a.name.localeCompare(b.name, 'en-AU', { numeric: true }));
    },

    addSite: ({ body, user }) => {
      const { starter, ...about } = body;
      const at = iso();
      const site: Site = { ...starterSite(starter, about), id: freshSiteId(), version: 1, createdAt: at, updatedAt: at, photos: [] };
      return sites.add(site, user.name, 'Started this site');
    },

    importSite: ({ body, user, req }) => readSiteFile(body as SiteFile, { lifted: req.lifted, sites, photos, who: user.name, at: iso(), checkAgain: req.checkAgain }),

    site: ({ params, req }) => ({ site: sites.get(params.id), live: live.get(params.id), share: shares.get(params.id, req) }),

    removeSite: async ({ params }) => {
      sites.remove(params.id);
      live.forget(params.id);
      // Photos first, because the same site may be brought back while its scan is still stopping.
      await Promise.all([photos.remove(params.id), scans.stop(params.id, 'removed')]);
      return { ok: true };
    },

    changeSite: ({ params, body, user }) => ({ version: sites.change(params.id, body.ops, user.name, body.from).version }),
    activity: ({ params, query }) => sites.activity(params.id, query.before),
    pastChange: ({ params }) => sites.pastChange(params.id, params.entry),

    search: async ({ query }) => {
      await oneByOne((id) => readyToSearch(sites.get(id), live.get(id)));
      return searchSites(sites.ids().map((id) => ({ site: sites.get(id), live: live.get(id) })), query.q, MOST_HITS);
    },
  };
}

/** Takes one photo and its details, whichever order they arrive in, and puts it on the site. */
export async function addPhoto({ sites, photos, now }: Tools, req: FastifyRequest): Promise<Photo> {
  const { id: siteId } = checkParams(req.params);
  sites.get(siteId);
  if (!req.isMultipart()) throw badRequest('Choose a photo to add.');
  let file: Buffer | null = null;
  let meta: unknown;
  try {
    for await (const part of req.parts({ limits: { fileSize: MOST_PHOTO, files: 1, fields: 4, parts: 5, fieldSize: 20_000 } })) {
      if (part.type === 'file' && part.fieldname === 'photo') file = await part.toBuffer();
      else if (part.type === 'file') part.file.resume();
      else if (part.fieldname === 'meta') meta = part.value;
    }
  } catch (e) {
    throw asRefusal(e) ? e : badRequest('Only part of that photo arrived. Try again.');
  }
  if (!file?.length) throw badRequest('Choose a photo to add.');
  const details = check(PhotoUpload, readJson(meta));
  const picture = cleanPicture(file);
  const at = new Date(now()).toISOString();
  // Measured here rather than believed, so the page always leaves the right amount of room.
  const photo = makePhoto({ on: details.on, caption: details.caption, width: picture.width, height: picture.height, takenAt: at, by: req.caller.user?.name ?? '' });
  const row = await photos.write(siteId, photo.id, picture);
  try {
    req.checkAgain();
    sites.change(siteId, [{ op: 'photo.add', photo }], photo.by, '', () => photos.record(siteId, row));
  } catch (e) {
    await photos.removeOne(siteId, row);
    throw e;
  }
  return photo;
}

function readJson(text: unknown): unknown {
  if (typeof text !== 'string') return text;
  try { return JSON.parse(text); } catch { throw badRequest('The details sent with that photo were damaged. Try again.'); }
}

/** Stops partway when whoever is still being sent something may not have it any more. */
async function* whileAllowed(req: FastifyRequest, pieces: AsyncIterable<string>): AsyncGenerator<string> {
  for await (const piece of pieces) {
    req.checkAgain();
    yield piece;
  }
}

/** Sends the whole site as a file to keep. */
export function exportSite({ sites, photos, now }: Tools, req: FastifyRequest, reply: FastifyReply): FastifyReply {
  const site = sites.get(checkParams(req.params).id);
  const rows = photos.rows(site.id);
  checkFits(site, rows);
  return reply.type('application/json; charset=utf-8').header('content-disposition', `attachment; filename="${fileName(site.name, '.farend.json')}"`)
    .send(Readable.from(whileAllowed(req, writeSiteFile(site, rows, photos, new Date(now()).toISOString())), { objectMode: false }));
}
