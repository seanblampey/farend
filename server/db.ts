// The one place that talks to the database file.
import { chmodSync, closeSync, mkdirSync, openSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync, SQLInputValue, StatementSync } from 'node:sqlite';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { StartProblem } from './config.ts';

export type Db = {
  /** Changes something and says how many rows it touched. */
  run: (sql: string, ...values: SQLInputValue[]) => number;
  get: <T>(sql: string, ...values: SQLInputValue[]) => T | undefined;
  all: <T>(sql: string, ...values: SQLInputValue[]) => T[];
  /** All or nothing. The work can't wait for anything, so nobody else's change can slip into the middle of it. */
  tx: <T>(work: () => T) => T;
  /** Puts a copy of everything in another file, a little at a time, so nobody has to wait for it. */
  copyTo: (file: string, signal: AbortSignal) => Promise<void>;
  close: () => void;
};

/** Each entry takes the database from one version to the next. Never edit one that has been released: add another. */
export const STEPS: string[] = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, role TEXT NOT NULL, password TEXT NOT NULL,
    created_at TEXT NOT NULL, last_seen_at TEXT
  ) STRICT;
  CREATE TABLE sessions (
    hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX sessions_by_user ON sessions(user_id);
  CREATE TABLE sites (id TEXT PRIMARY KEY, version INTEGER NOT NULL, doc TEXT NOT NULL) STRICT;
  CREATE TABLE live (
    site_id TEXT PRIMARY KEY REFERENCES sites(id) ON DELETE CASCADE, doc TEXT NOT NULL,
    watch_every INTEGER NOT NULL DEFAULT 0, looked_at INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE TABLE activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT, site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    at TEXT NOT NULL, who TEXT NOT NULL, text TEXT NOT NULL, version INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX activity_by_site ON activity(site_id, id);
  CREATE TABLE photos (
    site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE, id TEXT NOT NULL, ext TEXT NOT NULL,
    bytes INTEGER NOT NULL, hash TEXT NOT NULL, dropped_at INTEGER, PRIMARY KEY (site_id, id)
  ) STRICT;
  CREATE TABLE shares (
    site_id TEXT PRIMARY KEY REFERENCES sites(id) ON DELETE CASCADE, token TEXT NOT NULL UNIQUE,
    is_on INTEGER NOT NULL, details INTEGER NOT NULL, views INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE credentials (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, hint TEXT NOT NULL, secret BLOB NOT NULL,
    created_at TEXT NOT NULL, last_used_at TEXT
  ) STRICT;
  CREATE TABLE probes (
    id TEXT PRIMARY KEY, site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE, name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, last_report_at TEXT, machine TEXT NOT NULL
  ) STRICT;
  CREATE INDEX probes_by_site ON probes(site_id);
  CREATE TABLE equipment (id TEXT PRIMARY KEY, doc TEXT NOT NULL) STRICT;
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  `,
  // A login without a site is for every site.
  'ALTER TABLE credentials ADD COLUMN site_id TEXT REFERENCES sites(id) ON DELETE CASCADE',
  // Where a UniFi console was when its login first worked, and what its certificate showed. '' while it hasn't yet.
  "ALTER TABLE credentials ADD COLUMN certificate TEXT NOT NULL DEFAULT ''",
  // What it takes to go back on a change, for as long as there is room for it. `size` is in letters.
  `
  CREATE TABLE past_changes (
    activity_id INTEGER PRIMARY KEY REFERENCES activity(id) ON DELETE CASCADE,
    site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE, size INTEGER NOT NULL, doc TEXT NOT NULL
  ) STRICT;
  CREATE INDEX past_changes_by_site ON past_changes(site_id, activity_id);
  `,
];

/** SQLite's own numbers for what went wrong. */
const SQLITE = { busy: 5, readOnly: 8, diskError: 10, damaged: 11, full: 13, cantOpen: 14, notADatabase: 26 };
/** The number on an error may say more in its higher bits. */
const kindOf = (e: unknown): number => ((e as { errcode?: number }).errcode ?? 0) & 0xff;
export const isDamage = (e: unknown): boolean => [SQLITE.damaged, SQLITE.notADatabase].includes(kindOf(e));
export const isInUse = (e: unknown): boolean => kindOf(e) === SQLITE.busy;

/** Says what is wrong with the data folder in words that lead to a fix, and never to losing anything. An error we have no words for stays as it is. */
export function inWords(e: unknown, dataDir: string): unknown {
  const kind = kindOf(e);
  const { code = '', message } = e as NodeJS.ErrnoException;
  if (isInUse(e)) return new StartProblem(`Another Farend is already using ${dataDir}. Stop that one first, or choose another folder with FAREND_DATA.`);
  if (code === 'EBUSY') return new StartProblem(`Another program is using a file in ${dataDir}. Close it, then try again.`);
  if (isDamage(e)) return new StartProblem(`${join(dataDir, 'farend.db')} is damaged. Don’t delete it. Farend makes a copy every day: start it once with --restore to see them and to put one back. If there is none, rename ${dataDir}, then put your last backup of that folder in its place.`);
  if (kind === SQLITE.full || code === 'ENOSPC') return new StartProblem(`The disk that ${dataDir} is on is full. Make some room on it, then try again.`);
  if (kind === SQLITE.diskError || code === 'EIO') return new StartProblem(`The disk that ${dataDir} is on may be failing (${message}). Copy the whole folder to another disk before you do anything else.`);
  if (kind === SQLITE.readOnly || kind === SQLITE.cantOpen || ['EACCES', 'EPERM', 'EROFS'].includes(code)) {
    return new StartProblem(`Farend isn’t allowed to read and write in ${dataDir}. Give the account it runs as the right to do that, for the folder and every file in it, or choose another folder with FAREND_DATA.`);
  }
  return e;
}

/** Makes sure the data folder is there and that only the person running Farend can look inside it. */
function makeDataFolder(dataDir: string): void {
  try {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    makePrivate(join(dataDir, 'farend.db'));
  } catch (e) {
    const known = inWords(e, dataDir);
    throw known === e ? new StartProblem(`Farend can’t keep its data in ${dataDir}: ${(e as Error).message}. Choose another folder with FAREND_DATA.`) : known;
  }
}

/** Creates a file if needed, readable by its owner only. The database's companion files copy these permissions. */
export function makePrivate(file: string): void {
  closeSync(openSync(file, 'a', 0o600));
  try { chmodSync(file, 0o600); } catch { /* some network drives have no permissions to set */ }
}

/** After a crash the latest changes are in a second file. Without the first to go with it, SQLite would start afresh and throw them away. */
function checkForChanges(dataDir: string): void {
  const size = (name: string): number => statSync(join(dataDir, name), { throwIfNoEntry: false })?.size ?? 0;
  if (size('farend.db') || !size('farend.db-wal')) return;
  throw new StartProblem(`farend.db in ${dataDir} is missing or empty, but farend.db-wal is still there, and it holds the latest changes. Put farend.db back beside it, then try again. If you moved farend.db away on purpose, move farend.db-wal to the same place.`);
}

export function openDb(dataDir: string, steps: string[] = STEPS): Db {
  try {
    checkForChanges(dataDir);
    makeDataFolder(dataDir);
    return openFile(join(dataDir, 'farend.db'), steps);
  } catch (e) { throw inWords(e, dataDir); }
}

/** Opens a database, makes sure it is sound, and brings it up to this version. */
export function openFile(file: string, steps: string[] = STEPS): Db {
  // Loaded here rather than imported, so main.ts can first quieten Node's 'experimental' notice.
  const sqlite = process.getBuiltinModule('node:sqlite');
  const db = new sqlite.DatabaseSync(file, { timeout: 2000 });
  try {
    // Keeping the file to ourselves means two copies of Farend can never write over each other.
    db.exec('PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;');
    db.exec('BEGIN EXCLUSIVE; COMMIT');
    // A damaged one can seem fine until somebody asks for the wrong part of it, and every change could make it worse.
    const { integrity_check: found } = db.prepare('PRAGMA integrity_check(1)').get() as { integrity_check: string };
    if (found !== 'ok') throw Object.assign(new Error(found), { errcode: SQLITE.damaged });
    migrate(db, steps);
  } catch (e) {
    db.close();
    throw e;
  }
  return wrap(db);
}

/**
 * Reads from a database and leaves it exactly as it is, sound or not. Complains when a Farend is using it.
 * With `isFinished`, for one nobody writes to any more, no files are left beside it either.
 */
export function peek<T>(file: string, sql: string, isFinished = false): T[] {
  const sqlite = process.getBuiltinModule('node:sqlite');
  const db = new sqlite.DatabaseSync(new URL(isFinished ? '?immutable=1' : '', pathToFileURL(file)), { readOnly: true, timeout: 2000 });
  try { return db.prepare(sql).all() as T[]; } finally { db.close(); }
}

function migrate(db: DatabaseSync, steps: string[]): void {
  const { user_version: from } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (from > steps.length) throw new StartProblem('This data was saved by a newer version of Farend. Update Farend, then start it again.');
  for (let v = from; v < steps.length; v++) db.exec(`BEGIN IMMEDIATE; ${steps[v]}; PRAGMA user_version = ${v + 1}; COMMIT;`);
}

function wrap(db: DatabaseSync): Db {
  const ready = new Map<string, StatementSync>();
  const prepare = (sql: string): StatementSync => {
    const s = ready.get(sql) ?? db.prepare(sql);
    ready.set(sql, s);
    return s;
  };
  return {
    run: (sql, ...values) => Number(prepare(sql).run(...values).changes),
    get: <T>(sql: string, ...values: SQLInputValue[]) => prepare(sql).get(...values) as T | undefined,
    all: <T>(sql: string, ...values: SQLInputValue[]) => prepare(sql).all(...values) as T[],
    tx: (work) => {
      if (db.isTransaction) return work(); // already inside one: it succeeds or fails as a whole
      db.exec('BEGIN IMMEDIATE');
      try {
        const out = work();
        if (out instanceof Promise) throw new Error('Work inside a transaction can’t wait for anything');
        db.exec('COMMIT');
        return out;
      } catch (e) {
        if (db.isTransaction) db.exec('ROLLBACK');
        throw e;
      }
    },
    copyTo: async (file, signal) => {
      const { backup } = process.getBuiltinModule('node:sqlite');
      for (let tries = 0; tries < 100; tries++) {
        try {
          await backup(db, file, { progress: () => signal.throwIfAborted() });
          return;
        } catch (e) {
          // It can't begin while something is being saved. SQLite's number for that has gone by the time Node asks for it, so it is 0.
          if ((e as { errcode?: number }).errcode !== 0) throw e;
          await pause(20, undefined, { signal });
        }
      }
      throw new Error('Farend was too busy saving things.');
    },
    close: () => { if (db.isOpen) db.close(); },
  };
}
