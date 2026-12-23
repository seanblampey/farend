// Photos live as files beside the database: data/photos/<site>/<photo>.<jpg, png or webp>.
// A file is always finished before the database mentions it, so stopping at any moment leaves at worst a spare file to sweep up.
import { constants, createReadStream, existsSync, readdirSync, rmSync, rmdirSync, statSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Site } from '../shared/schema.ts';
import type { Db } from './db.ts';
import { MIME, type Ext, type Picture } from './images.ts';
import { Refusal, notFound } from './problems.ts';
import { sha256 } from './sessions.ts';

export type PhotoRow = { id: string; ext: Ext; bytes: number; hash: string };
/** Someone may undo removing a photo, or put back an older copy of the database, so files nobody needs stay for a week. */
const KEEP = 7 * 24 * 60 * 60_000;
/** Names we give files. A network drive may add things of its own to our folders, and those are none of our business. */
const OURS = /^[\w-]+\.(jpg|png|webp)(\.part)?$/;

export type Photos = ReturnType<typeof createPhotos>;

export function createPhotos({ db, dataDir, now }: { db: Db; dataDir: string; now: () => number }) {
  const root = join(dataDir, 'photos');
  const fileOf = (folder: string, p: { id: string; ext: Ext }): string => join(root, folder, `${p.id}.${p.ext}`);

  return {
    /** Writes a picture into a folder under data/photos. It is there in full or not at all. */
    async write(folder: string, id: string, picture: Picture): Promise<PhotoRow> {
      const row: PhotoRow = { id, ext: picture.ext, bytes: picture.bytes.length, hash: sha256(picture.bytes) };
      await mkdir(join(root, folder), { recursive: true, mode: 0o700 });
      const file = fileOf(folder, row);
      const part = await open(`${file}.part`, 'wx', 0o600);
      try {
        await part.writeFile(picture.bytes);
        await part.sync();
      } finally {
        await part.close();
      }
      await rename(`${file}.part`, file);
      await syncFolder(join(root, folder));
      return row;
    },
    /** Notes a written photo in the database. Part of the same step that puts it on the site. */
    record(siteId: string, p: PhotoRow): void {
      db.run('INSERT INTO photos (site_id, id, ext, bytes, hash) VALUES (?, ?, ?, ?, ?)', siteId, p.id, p.ext, p.bytes, p.hash);
    },
    /** Keeps the files in step with a change to the record: undo can bring a removed photo back, but only if we still have it. */
    follow(siteId: string, before: Site, after: Site): void {
      const left = new Set(before.photos.map((p) => p.id));
      for (const { id } of after.photos) {
        if (left.delete(id) || db.run('UPDATE photos SET dropped_at = NULL WHERE site_id = ? AND id = ?', siteId, id)) continue;
        throw new Refusal(409, 'missing', 'Farend no longer has the picture for that photo, so it can’t be put back.');
      }
      for (const id of left) db.run('UPDATE photos SET dropped_at = ? WHERE site_id = ? AND id = ?', now(), siteId, id);
    },
    rows: (siteId: string): PhotoRow[] => db.all('SELECT id, ext, bytes, hash FROM photos WHERE site_id = ? AND dropped_at IS NULL', siteId),
    read: (siteId: string, p: PhotoRow): Promise<Buffer> => readFile(fileOf(siteId, p)),
    isTaken: (id: string): boolean => db.get('SELECT 1 FROM photos WHERE id = ? COLLATE NOCASE', id) !== undefined,

    /** Sends one photo. The browser may keep it, but has to ask each time, so it stops showing once someone is signed out. */
    send(req: FastifyRequest, reply: FastifyReply, siteId: string, photoId: string): FastifyReply {
      const p = db.get<PhotoRow>('SELECT id, ext, bytes, hash FROM photos WHERE site_id = ? AND id = ? AND dropped_at IS NULL', siteId, photoId);
      if (!p || !existsSync(fileOf(siteId, p))) throw notFound('That photo isn’t here. It may have been removed.');
      const tag = `"${p.hash.slice(0, 32)}"`;
      reply.header('cache-control', 'private, no-cache').header('etag', tag);
      if (req.headers['if-none-match']?.split(',').some((x) => x.trim().replace(/^W\//, '') === tag)) return reply.code(304).send();
      return reply.type(MIME[p.ext]).header('content-length', p.bytes).header('content-disposition', 'inline').send(createReadStream(fileOf(siteId, p)));
    },

    /** Puts a folder of finished photos in place for a new site, over anything left behind by an old one with the same id. */
    adopt: async (folder: string, siteId: string): Promise<void> => {
      await rm(join(root, siteId), { recursive: true, force: true });
      await rename(join(root, folder), join(root, siteId));
    },
    remove: (folder: string): Promise<void> => rm(join(root, folder), { recursive: true, force: true }),
    removeOne: (folder: string, p: PhotoRow): Promise<void> => rm(fileOf(folder, p), { force: true }),

    /** Clears away photos removed over a week ago, and old files the database doesn't know about. */
    sweep(): void {
      const old = now() - KEEP;
      const isOld = (path: string): boolean => statSync(path).mtimeMs < old;
      for (const p of db.all<PhotoRow & { site_id: string }>('SELECT site_id, id, ext, bytes, hash FROM photos WHERE dropped_at < ?', old)) rmSync(fileOf(p.site_id, p), { force: true });
      db.run('DELETE FROM photos WHERE dropped_at < ?', old);
      if (!existsSync(root)) return;
      for (const { name: folder } of readdirSync(root, { withFileTypes: true }).filter((x) => x.isDirectory())) {
        const path = join(root, folder);
        const known = new Set(db.all<PhotoRow>('SELECT id, ext, bytes, hash FROM photos WHERE site_id = ?', folder).map((p) => `${p.id}.${p.ext}`));
        for (const name of readdirSync(path)) if (OURS.test(name) && !known.has(name) && isOld(join(path, name))) rmSync(join(path, name), { force: true });
        if (!readdirSync(path).length && isOld(path) && !db.get('SELECT 1 FROM sites WHERE id = ?', folder)) rmdirSync(path);
      }
    },
  };
}

/** Makes sure a new file's name survives a power cut, not just its contents. Windows does this by itself and won't open a folder. */
async function syncFolder(path: string): Promise<void> {
  if (process.platform === 'win32') return;
  const folder = await open(path, constants.O_RDONLY);
  try { await folder.sync(); } catch { /* some network drives can't */ } finally { await folder.close(); }
}
