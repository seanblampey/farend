// Sites: listing, adding, changing, finding things in them, their photos, and saving them to a file.
import { Readable } from 'node:stream';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { deviceLive, suggestions } from '../shared/live.ts';
import { makePhoto } from '../shared/make.ts';
import { PhotoUpload, type SiteFile } from '../shared/routes.ts';
import type { Photo, Site, SiteCard, SiteLive } from '../shared/schema.ts';
import { searchSites } from '../shared/search.ts';
import { starterSite } from '../shared/starters.ts';
import { MOST_PHOTO, checkFits, fileName, readSiteFile, writeSiteFile } from './files.ts';
import { checkParams, type Handlers } from './http.ts';
import { cleanPicture } from './images.ts';
import type { LiveStore } from './live.ts';
import type { Photos } from './photos.ts';
import { Refusal, badRequest, check } from './problems.ts';
import type { Scans } from './scans.ts';
import type { Shares } from './shares.ts';
import { freshSiteId, type SiteStore } from './sites.ts';

type Tools = { sites: SiteStore; live: LiveStore; photos: Photos; scans: Scans; shares: Shares; now: () => number };
type Names = 'sites' | 'addSite' | 'importSite' | 'site' | 'removeSite' | 'changeSite' | 'activity' | 'search';
const MOST_HITS = 50;

export function siteHandlers({ sites, live, photos, scans, shares, now }: Tools): Pick<Handlers, Names> {
  const iso = (): string => new Date(now()).toISOString();
  let importing = false;
  return {
    sites: () => sites.all().map((s) => cardFor(s, live.get(s.id))).sort((a, b) => a.name.localeCompare(b.name, 'en-AU', { numeric: true })),

    addSite: ({ body, user }) => {
      const { starter, ...about } = body;
      const at = iso();
      const site: Site = { ...starterSite(starter, about), id: freshSiteId(), version: 1, createdAt: at, updatedAt: at, photos: [] };
      return sites.add(site, user.name, 'Started this site');
    },

    importSite: async ({ body, user }) => {
      // Each file can be 200 MB, so one at a time.
      if (importing) throw new Refusal(409, 'busy', 'Another site is being brought in right now. Wait a minute, then try again.');
      importing = true;
      try {
        return await readSiteFile(body as SiteFile, { sites, photos, who: user.name, at: iso() });
      } finally {
        importing = false;
      }
    },

    site: ({ params, req }) => ({ site: sites.get(params.id), live: live.get(params.id), share: shares.get(params.id, req) }),

    removeSite: async ({ params }) => {
      sites.remove(params.id);
      live.forget(params.id);
      await scans.stop(params.id, 'removed');
      await photos.remove(params.id);
      return { ok: true };
    },

    changeSite: ({ params, body, user }) => ({ version: sites.change(params.id, body.ops, user.name, body.from).version }),
    activity: ({ params, query }) => sites.activity(params.id, query.before),

    search: ({ query }) => searchSites(sites.all().map((site) => ({ site, live: live.get(site.id) })), query.q, MOST_HITS),
  };
}

const cards = new WeakMap<Site, { live: SiteLive; card: SiteCard }>();

/** The numbers on a site's card. Remembered until the site or its network changes, because comparing the two takes real work. */
function cardFor(site: Site, live: SiteLive): SiteCard {
  const had = cards.get(site);
  if (had?.live === live) return had.card;
  const card: SiteCard = {
    id: site.id, name: site.name, code: site.code, address: site.address, updatedAt: site.updatedAt,
    racks: site.racks.length, devices: site.devices.length, cables: site.cables.length,
    toCheck: suggestions(site, live).filter((s) => s.kind !== 'quiet').length,
    quiet: site.devices.filter((d) => d.watch && deviceLive(site, live, d.id).state === 'quiet').length,
    lastScanAt: live.lastScan?.finishedAt ?? null,
  };
  cards.set(site, { live, card });
  return card;
}

/** Takes one photo and its details, whichever order they arrive in, and puts it on the site. */
export async function addPhoto({ sites, photos, now }: Tools, req: FastifyRequest): Promise<Photo> {
  const { id: siteId } = checkParams(req.params);
  sites.get(siteId);
  if (!req.isMultipart()) throw badRequest('Choose a photo to add.');
  let file: Buffer | null = null;
  let meta: unknown;
  for await (const part of req.parts({ limits: { fileSize: MOST_PHOTO, files: 1, fields: 4, parts: 5, fieldSize: 20_000 } })) {
    if (part.type === 'file' && part.fieldname === 'photo') file = await part.toBuffer();
    else if (part.type === 'file') part.file.resume();
    else if (part.fieldname === 'meta') meta = part.value;
  }
  if (!file?.length) throw badRequest('Choose a photo to add.');
  const details = check(PhotoUpload, readJson(meta));
  const picture = cleanPicture(file);
  const at = new Date(now()).toISOString();
  // Measured here rather than believed, so the page always leaves the right amount of room.
  const photo = makePhoto({ on: details.on, caption: details.caption, width: picture.width, height: picture.height, takenAt: at, by: req.caller.user?.name ?? '' });
  const row = await photos.write(siteId, photo.id, picture);
  try {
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

/** Sends the whole site as a file to keep. */
export function exportSite({ sites, photos, now }: Tools, req: FastifyRequest, reply: FastifyReply): FastifyReply {
  const site = sites.get(checkParams(req.params).id);
  const rows = photos.rows(site.id);
  checkFits(site, rows);
  return reply.type('application/json; charset=utf-8').header('content-disposition', `attachment; filename="${fileName(site)}"`)
    .send(Readable.from(writeSiteFile(site, rows, photos, new Date(now()).toISOString()), { objectMode: false }));
}
