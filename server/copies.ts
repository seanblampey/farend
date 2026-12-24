// Copies of the database to go back to: one a day in data/copies, and whatever restore.ts has taken out of the way.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { dayOf } from '../shared/make.ts';
import { inWords, isDamage, makePrivate, openFile, peek, type Db } from './db.ts';

const HOUR = 60 * 60_000;
/** How many days to go back. */
const KEEP = 7;
/** Files beside a database, named after it, that may hold changes it hasn't got yet. Then everything that may stand there. */
export const CHANGES = ['-wal', '-journal'];
export const COMPANIONS = [...CHANGES, '-shm'];
/** In the settings table: when the photos were last compared with this database. See sweep() in photos.ts. */
export const PHOTOS_LOOKED_AT = 'photosLookedAt';

/** `name` is what to type after --restore: '2026-12-20', or '2026-12-20-replaced' for what was there before an earlier one. */
export type Copy = { name: string; file: string };
const NAME = /^farend-(\d{4}-\d\d-\d\d(?:-replaced(?:-\d+)?)?)\.db$/;
const NIGHTLY = /^farend-\d{4}-\d\d-\d\d\.db$/;

const folderIn = (dataDir: string): string => join(dataDir, 'copies');
const namesIn = (folder: string): string[] => (existsSync(folder) ? readdirSync(folder) : []);

const WEEKDAY = new Intl.DateTimeFormat('en-AU', { weekday: 'long' });
const DATE = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
/** The day in a copy's name, in words: 'Sunday 20 December 2026'. */
export function dateOf(name: string): string {
  const noon = Date.parse(`${name.slice(0, 10)}T12:00`);
  return `${WEEKDAY.format(noon)} ${DATE.format(noon)}`;
}

/** Newest first. */
export function listCopies(dataDir: string): Copy[] {
  const all = [dataDir, folderIn(dataDir)].flatMap((folder) => namesIn(folder).map((file) => ({ name: NAME.exec(file)?.[1] ?? '', file: join(folder, file) })));
  return all.filter((c) => c.name).sort((a, b) => (a.name < b.name ? 1 : -1));
}

/** Every photo that is on a site in one of the copies, as '<site>/<file>'. */
export function photosInCopies(dataDir: string): Set<string> {
  const found = new Set<string>();
  for (const { file } of listCopies(dataDir)) {
    try {
      // One that was taken out after a crash may still have its latest changes in a second file.
      const isFinished = !existsSync(`${file}-wal`);
      for (const { path } of peek<{ path: string }>(file, "SELECT site_id || '/' || id || '.' || ext AS path FROM photos WHERE dropped_at IS NULL", isFinished)) found.add(path);
    } catch (e) {
      if (!isDamage(e)) throw e; // a damaged one can't be put back, so it needs nothing
    }
  }
  return found;
}

/** Looks every so often whether today's copy has been made, and makes it if not. */
export function createCopies({ db, dataDir, now, log, everyMs }: { db: Db; dataDir: string; now: () => number; log: (line: string) => void; everyMs: number }) {
  const folder = folderIn(dataDir);
  const unfinished = join(folder, 'unfinished.db');
  const stopping = new AbortController();
  let looking: Promise<void> | null = null;
  let failedAt = 0;
  let toldOn = '';

  const clearUnfinished = (): void => { for (const end of ['', ...COMPANIONS]) rmSync(unfinished + end, { force: true }); };

  async function make(day: string): Promise<void> {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    clearUnfinished(); // there may be one from before a power cut
    // Nobody can save anything on a full disk, so a copy takes a quarter of what is left at most. Some network drives don't say how much that is.
    const { bavail, bsize, blocks } = statfsSync(folder);
    if (blocks && bavail * bsize < 4 * statSync(join(dataDir, 'farend.db')).size) throw new Error('There is too little room left on the disk. Make some room on it.');
    try {
      makePrivate(unfinished);
      await db.copyTo(unfinished, stopping.signal);
      const copy = openFile(unfinished); // only opens when it is sound
      copy.run('DELETE FROM settings WHERE key = ?', PHOTOS_LOOKED_AT); // once it is put back, it isn't the one they were compared with
      copy.close();
      renameSync(unfinished, join(folder, `farend-${day}.db`));
    } finally { clearUnfinished(); }
    // One with a date still to come is from when the clock was wrong, so those count as the oldest.
    const all = namesIn(folder).filter((name) => NIGHTLY.test(name)).sort().reverse();
    const isToCome = (name: string): boolean => name > `farend-${day}.db`;
    for (const name of [...all.filter((n) => !isToCome(n)), ...all.filter(isToCome)].slice(KEEP)) rmSync(join(folder, name), { force: true });
  }

  async function look(): Promise<void> {
    const at = now();
    const day = dayOf(at);
    if (Math.abs(at - failedAt) < HOUR || existsSync(join(folder, `farend-${day}.db`))) return;
    try {
      // Until somebody has an account there is nothing to copy, and this may be standing in for a database that got lost.
      if (db.get('SELECT 1 FROM users LIMIT 1')) await make(day);
    } catch (e) {
      if (stopping.signal.aborted) return;
      failedAt = at;
      if (toldOn !== day) log(`Today’s copy of the database could not be made. ${(inWords(e, dataDir) as Error).message}`);
      toldOn = day;
    }
  }

  const timer = setInterval(() => { looking ??= look().finally(() => { looking = null; }); }, everyMs).unref();
  return {
    /** Gives up on a copy that isn't finished, and waits until the database can be closed. */
    async stop(): Promise<void> {
      clearInterval(timer);
      stopping.abort();
      await looking;
    },
  };
}
