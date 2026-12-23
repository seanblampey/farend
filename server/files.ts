// A whole site in one file, photos and all: saved from one Farend and opened in another.
import { OpError, applyOps } from '../shared/ops.ts';
import type { SiteFile } from '../shared/routes.ts';
import { newId } from '../shared/make.ts';
import type { Op, Photo, Site } from '../shared/schema.ts';
import { MIME, cleanPicture } from './images.ts';
import type { PhotoRow, Photos } from './photos.ts';
import { Refusal, badRequest } from './problems.ts';
import { freshSiteId, type SiteStore } from './sites.ts';

/** Matches the most an import accepts in shared/routes.ts, so a file we make can always be opened again. */
export const MOST_FILE = 200 * 1024 * 1024;
export const MOST_PHOTO = 15 * 1024 * 1024;

/** 'Saltbush Brewing' becomes 'saltbush-brewing.farend.json'. Plain letters only, so every computer can save it. */
export function fileName(site: Site): string {
  const plain = site.name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${plain || 'site'}.farend.json`;
}

/** Refuses straight away when the file would be too big to open again. */
export function checkFits(site: Site, rows: PhotoRow[]): void {
  const size = Buffer.byteLength(JSON.stringify(site)) + rows.reduce((sum, p) => sum + Math.ceil(p.bytes / 3) * 4 + 150, 200);
  if (size > MOST_FILE) throw new Refusal(409, 'too-big', 'This site’s photos are too big to fit in one file. To move or keep all of it, copy Farend’s whole data folder instead.');
}

/** Writes the file a photo at a time, so a big site doesn't have to fit in memory. The site goes last, listing only photos that made it in. */
export async function* writeSiteFile(site: Site, rows: PhotoRow[], photos: Photos, at: string): AsyncGenerator<string> {
  yield `{"farend":1,"exportedAt":${JSON.stringify(at)},"photos":{`;
  const inside = new Set<string>();
  for (const p of rows) {
    if (!site.photos.some((x) => x.id === p.id)) continue;
    const bytes = await photos.read(site.id, p).catch(() => null);
    if (!bytes) continue;
    yield `${inside.size ? ',' : ''}${JSON.stringify(p.id)}:"data:${MIME[p.ext]};base64,${bytes.toString('base64')}"`;
    inside.add(p.id);
  }
  yield `},"site":${JSON.stringify({ ...site, photos: site.photos.filter((p) => inside.has(p.id)) })}}`;
}

/** Ids become file names, and Windows can't tell 'A' from 'a' or make a folder called 'con'. Anything unusual gets a new id. */
const isTame = (id: string): boolean => /^(?!(?:con|prn|aux|nul|com\d|lpt\d)$)[a-z0-9_-]+$/.test(id);

/**
 * Rebuilds a site from a file through the same checks as any other change, so nothing impossible can come in this way.
 * All or nothing: photos wait in a folder of their own until the site is saved.
 */
export async function readSiteFile(file: SiteFile, o: { sites: SiteStore; photos: Photos; who: string; at: string }): Promise<Site> {
  const { sites, photos } = o;
  const waiting = `import-${newId('w')}`;
  try {
    const rows: PhotoRow[] = [];
    const list: Photo[] = [];
    for (const photo of file.site.photos) {
      const picture = cleanPicture(fromDataUrl(file.photos[photo.id]));
      const id = isTame(photo.id) && !photos.isTaken(photo.id) && !list.some((p) => p.id === photo.id) ? photo.id : newId('p');
      rows.push(await photos.write(waiting, id, picture));
      list.push({ ...photo, id, width: picture.width, height: picture.height });
    }
    const id = isTame(file.site.id) && !sites.has(file.site.id) ? file.site.id : freshSiteId();
    const site: Site = { ...rebuild(file.site, list, o.at), id };
    if (rows.length) await photos.adopt(waiting, id);
    try {
      return sites.add(site, o.who, `Brought in from a file saved on ${file.exportedAt.slice(0, 10)}`, () => { for (const p of rows) photos.record(id, p); });
    } catch (e) {
      if (rows.length && !sites.has(id)) await photos.remove(id);
      throw e;
    }
  } finally {
    await photos.remove(waiting);
  }
}

function fromDataUrl(url: string | undefined): Buffer {
  if (!url) throw badRequest('This file lists a photo that isn’t inside it, so it may be damaged. Try another copy of the file.');
  const at = url.indexOf(';base64,');
  if (at < 0) throw badRequest('One of the photos in this file is damaged. Try another copy of the file.');
  const bytes = Buffer.from(url.slice(at + 8), 'base64');
  if (bytes.length > MOST_PHOTO) throw new Refusal(413, 'too-big', 'One of the photos in this file is bigger than 15 MB. Make it smaller, then save the file again.');
  return bytes;
}

function rebuild(from: Site, photos: Photo[], at: string): Site {
  const empty: Site = { ...from, rooms: [], racks: [], templates: {}, devices: [], cables: [], photos: [] };
  const ops: Op[] = [
    ...Object.values(from.templates).map((template) => ({ op: 'template.put' as const, template })),
    ...from.rooms.map((room) => ({ op: 'room.add' as const, room })),
    ...from.racks.map((rack) => ({ op: 'rack.add' as const, rack })),
    ...from.devices.map((device) => ({ op: 'device.add' as const, device })),
    ...from.cables.map((cable) => ({ op: 'cable.add' as const, cable })),
    ...photos.map((photo) => ({ op: 'photo.add' as const, photo })),
  ];
  try {
    return { ...applyOps(empty, ops, at).site, version: 1 };
  } catch (e) {
    if (e instanceof OpError) throw badRequest(`This file doesn’t add up, so it wasn’t used. ${e.message}`);
    throw e;
  }
}
