// Photos live as files beside the database: data/photos/<site>/<photo>.<jpg, png or webp>.
// A file is always finished before the database mentions it, so stopping at any moment leaves at worst a spare file to sweep up.
import { constants, createReadStream, existsSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { mkdir, open, readFile, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { newId } from '../shared/make.ts';
import type { Site } from '../shared/schema.ts';
import { count } from '../shared/words.ts';
import { PHOTOS_LOOKED_AT, photosInCopies } from './copies.ts';
import type { Db } from './db.ts';
import { MIME, type Ext, type Picture } from './images.ts';
import { Refusal, notFound } from './problems.ts';
import { sha256 } from './sessions.ts';

export type PhotoRow = { id: string; ext: Ext; bytes: number; hash: string };
const DAY = 24 * 60 * 60_000;
/** Someone may undo removing a photo, or put back an older copy of the database, so files nobody needs stay for a week. */
const KEEP = 7 * DAY;
/** Names we give files. A network drive may add things of its own to our folders, and those are none of our business. */
const OURS = /^[\w-]+\.(jpg|png|webp)(\.part)?$/;
/** Files no site needed when we last looked, and since when, as '<site>/<file>'. Kept beside the photos, in unneeded.json. */
type Unneeded = { lookedAt: number; since: Record<string, number> };

export type Photos = ReturnType<typeof createPhotos>;

export function createPhotos({ db, dataDir, now, log }: { db: Db; dataDir: string; now: () => number; log: (line: string) => void }) {
  const root = join(dataDir, 'photos');
  const notes = join(root, 'unneeded.json');
  const readNotes = (): Unneeded => { try { return JSON.parse(readFileSync(notes, 'utf8')) as Unneeded; } catch { return { lookedAt: 0, since: {} }; } };
  const fileOf = (folder: string, p: { id: string; ext: Ext }): string => join(root, folder, `${p.id}.${p.ext}`);

  return {
    /** Writes a picture into a folder under data/photos. It is there in full or not at all. */
    async write(folder: string, id: string, picture: Picture): Promise<PhotoRow> {
      const row: PhotoRow = { id, ext: picture.ext, bytes: picture.bytes.length, hash: sha256(picture.bytes) };
      await mkdir(join(root, folder), { recursive: true, mode: 0o700 });
      const file = fileOf(folder, row);
      const part = await open(`${file}.part`, 'wx', 0o600);
      try {
        try { await part.writeFile(picture.bytes); await part.sync(); } finally { await part.close(); }
        await rename(`${file}.part`, file);
      } catch (e) {
        await rm(`${file}.part`, { force: true }); // half a photo helps nobody, and may hold the last room on the disk
        throw e;
      }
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
    /** Whether its picture is still here, though it may have been taken off the site. */
    has: (siteId: string, photoId: string): boolean => db.get('SELECT 1 FROM photos WHERE site_id = ? AND id = ?', siteId, photoId) !== undefined,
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

    /** Puts a folder of finished photos in place for a new site, beside anything an old one with the same id left behind. */
    adopt: async (folder: string, siteId: string): Promise<void> => {
      const to = join(root, siteId);
      await mkdir(to, { recursive: true, mode: 0o700 });
      for (const name of await readdir(join(root, folder))) await rename(join(root, folder, name), join(to, name));
      await syncFolder(to);
    },
    /**
     * Takes a folder away. If a copy of the database needs something in it, or that can't be found out, it is left for sweep().
     * The name is free from the moment this is called, in case the same site is brought straight back.
     */
    remove: async (folder: string): Promise<void> => {
      const away = join(root, newId('removed'));
      try {
        if ([...photosInCopies(dataDir)].some((path) => path.startsWith(`${folder}/`))) return;
        renameSync(join(root, folder), away);
      } catch { return; }
      await rm(away, { recursive: true, force: true });
    },
    removeOne: (folder: string, p: PhotoRow): Promise<void> => rm(fileOf(folder, p), { force: true }),

    /** Clears away photos and spare files that nobody has needed for a week. */
    sweep(): void {
      // Until somebody has an account, this may be an empty database standing in for one that got lost.
      if (!existsSync(root) || !db.get('SELECT 1 FROM users LIMIT 1')) return;
      const at = now();
      const last = readNotes();
      // The database notes the time as well. When the two differ, somebody has put in another one, and what an older one calls
      // removed may have been put back since. So for everything it doesn't need, the week starts now.
      if (last.lookedAt !== Number(db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', PHOTOS_LOOKED_AT)?.value)) {
        last.since = {};
        db.run('UPDATE photos SET dropped_at = ? WHERE dropped_at IS NOT NULL', at);
      }
      // However long ago we last looked, it counts as a day at most. A small computer's clock may be months behind until it is set.
      const skipped = Math.max(0, at - last.lookedAt - DAY);
      const since: Unneeded['since'] = {};
      let inCopies: Set<string> | undefined;
      let gone = 0;
      const clear = (path: string): boolean => {
        inCopies ??= photosInCopies(dataDir);
        if (inCopies.has(path)) return false;
        rmSync(join(root, path), { force: true });
        gone += 1;
        return true;
      };

      for (const p of db.all<PhotoRow & { site_id: string }>('SELECT site_id, id, ext, bytes, hash FROM photos WHERE dropped_at < ?', at - KEEP)) {
        if (clear(`${p.site_id}/${p.id}.${p.ext}`)) db.run('DELETE FROM photos WHERE site_id = ? AND id = ?', p.site_id, p.id);
      }
      for (const { name: folder } of readdirSync(root, { withFileTypes: true }).filter((x) => x.isDirectory())) {
        const known = new Set(db.all<PhotoRow>('SELECT id, ext, bytes, hash FROM photos WHERE site_id = ?', folder).map((p) => `${p.id}.${p.ext}`));
        for (const name of readdirSync(join(root, folder))) {
          if (!OURS.test(name) || known.has(name)) continue;
          const path = `${folder}/${name}`;
          const from = Math.min((last.since[path] ?? at) + skipped, at);
          if (at - from <= KEEP || !clear(path)) since[path] = from;
        }
        const path = join(root, folder);
        if (!readdirSync(path).length && statSync(path).mtimeMs < at - KEEP && !db.get('SELECT 1 FROM sites WHERE id = ?', folder)) rmdirSync(path);
      }
      writeFileSync(notes, JSON.stringify({ lookedAt: at, since } satisfies Unneeded), { mode: 0o600 });
      db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', PHOTOS_LOOKED_AT, String(at));
      if (gone) log(`Cleared away ${count(gone, 'photo')} nobody had needed for a week.`);
    },
  };
}

/** Makes sure a new file's name survives a power cut, not just its contents. Windows does this by itself and won't open a folder. */
async function syncFolder(path: string): Promise<void> {
  if (process.platform === 'win32') return;
  const folder = await open(path, constants.O_RDONLY);
  try { await folder.sync(); } catch { /* some network drives can't */ } finally { await folder.close(); }
}
