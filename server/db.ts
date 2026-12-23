// The one place that talks to the database file.
import { chmodSync, closeSync, mkdirSync, openSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync, SQLInputValue, StatementSync } from 'node:sqlite';
import { StartProblem } from './config.ts';

export type Db = {
  /** Changes something and says how many rows it touched. */
  run: (sql: string, ...values: SQLInputValue[]) => number;
  get: <T>(sql: string, ...values: SQLInputValue[]) => T | undefined;
  all: <T>(sql: string, ...values: SQLInputValue[]) => T[];
  /** All or nothing. The work can't wait for anything, so nobody else's change can slip into the middle of it. */
  tx: <T>(work: () => T) => T;
  close: () => void;
};

/** Each entry takes the database from one version to the next. Never edit one that has been released: add another. */
const STEPS: string[] = [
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
];

const BUSY = 5;

/** Makes sure the data folder is there and that only the person running Farend can look inside it. */
export function makeDataFolder(dataDir: string): void {
  try {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    makePrivate(join(dataDir, 'farend.db'));
  } catch (e) {
    const { code } = e as NodeJS.ErrnoException;
    const why = code === 'EACCES' || code === 'EPERM' || code === 'EROFS' ? 'Farend isn’t allowed to write there' : code === 'ENOSPC' ? 'the disk is full' : (e as Error).message;
    throw new StartProblem(`Farend can’t keep its data in ${dataDir}: ${why}. Choose another folder with FAREND_DATA.`);
  }
}

/** Creates a file if needed, readable by its owner only. The database's companion files copy these permissions. */
function makePrivate(file: string): void {
  closeSync(openSync(file, 'a', 0o600));
  try { chmodSync(file, 0o600); } catch { /* some network drives have no permissions to set */ }
}

export function openDb(dataDir: string, steps: string[] = STEPS): Db {
  makeDataFolder(dataDir);
  // Loaded here rather than imported, so main.ts can first quieten Node's 'experimental' notice.
  const sqlite = process.getBuiltinModule('node:sqlite');
  const db = new sqlite.DatabaseSync(join(dataDir, 'farend.db'), { timeout: 2000 });
  try {
    // Keeping the file to ourselves means two copies of Farend can never write over each other.
    db.exec('PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;');
    db.exec('BEGIN EXCLUSIVE; COMMIT');
    migrate(db, steps);
  } catch (e) {
    db.close();
    if ((e as { errcode?: number }).errcode === BUSY) throw new StartProblem(`Another Farend is already using ${dataDir}. Stop that one first, or choose another folder with FAREND_DATA.`);
    throw e;
  }
  return wrap(db);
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
    close: () => { if (db.isOpen) db.close(); },
  };
}
