// Remembers who is signed in. The browser holds a random id; we only keep a hash of it, so a stolen database can't sign anyone in.
import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Role, User } from '../shared/schema.ts';
import type { Db } from './db.ts';
import type { Jot } from './jot.ts';

export const COOKIE = 'farend_session';
const DAY = 24 * 60 * 60_000;
const LASTS = 30 * DAY;

export type Caller = {
  /** Who is signed in, or null. */
  user: User | null;
  /** Hash of the session they came with, or ''. */
  session: string;
};

export type UserRow = { id: string; name: string; email: string; role: Role; password: string; created_at: string; last_seen_at: string | null };
export const toUser = (r: UserRow): User => ({ id: r.id, name: r.name, email: r.email, role: r.role, createdAt: r.created_at, lastSeenAt: r.last_seen_at });

export const sha256 = (text: string | Uint8Array): string => createHash('sha256').update(text).digest('hex');
const NOBODY: Caller = { user: null, session: '' };

export type Sessions = ReturnType<typeof createSessions>;

export function createSessions({ db, jot, now, onEnd }: {
  db: Db;
  jot: Jot;
  now: () => number;
  /** Told about sessions that are ending, so their live updates can be cut off at once. */
  onEnd: (hashes: string[]) => void;
}) {
  const sendCookie = (req: FastifyRequest, reply: FastifyReply, id: string): void => {
    reply.setCookie(COOKIE, id, { path: '/', httpOnly: true, sameSite: 'strict', secure: req.protocol === 'https', maxAge: LASTS / 1000 });
  };
  const drop = (rows: { hash: string }[]): void => {
    if (rows.length) onEnd(rows.map((r) => r.hash));
    for (const r of rows) db.run('DELETE FROM sessions WHERE hash = ?', r.hash);
  };
  const end = (hash: string): void => drop(db.all<{ hash: string }>('SELECT hash FROM sessions WHERE hash = ?', hash));

  return {
    /** Signs someone in on this browser, always with a new id. */
    start(userId: string, req: FastifyRequest, reply: FastifyReply): void {
      const id = randomBytes(32).toString('base64url');
      if (req.cookies[COOKIE]) end(sha256(req.cookies[COOKIE]));
      db.run('INSERT INTO sessions (hash, user_id, expires_at) VALUES (?, ?, ?)', sha256(id), userId, now() + LASTS);
      sendCookie(req, reply, id);
    },

    /** Works out who is asking. Given the reply as well, it also keeps their session fresh while they are using Farend. */
    who(req: FastifyRequest, reply?: FastifyReply): Caller {
      const id = req.cookies[COOKIE];
      if (!id) return NOBODY;
      const hash = sha256(id);
      const at = now();
      const row = db.get<UserRow & { expires_at: number }>('SELECT users.*, expires_at FROM sessions JOIN users ON users.id = user_id WHERE hash = ? AND expires_at > ?', hash, at);
      if (!row) return NOBODY;
      if (reply) {
        if (row.expires_at < at + LASTS - DAY && jot('UPDATE sessions SET expires_at = ? WHERE hash = ?', at + LASTS, hash)) sendCookie(req, reply, id);
        if (!row.last_seen_at || Date.parse(row.last_seen_at) < at - 5 * 60_000) {
          row.last_seen_at = new Date(at).toISOString();
          jot('UPDATE users SET last_seen_at = ? WHERE id = ?', row.last_seen_at, row.id);
        }
      }
      return { user: toUser(row), session: hash };
    },

    isAlive: (hash: string): boolean => db.get('SELECT 1 FROM sessions WHERE hash = ? AND expires_at > ?', hash, now()) !== undefined,

    /** Signs this browser out. The cookie goes first, because on a full disk that is all that can be done. */
    end(req: FastifyRequest, reply: FastifyReply): void {
      reply.clearCookie(COOKIE, { path: '/', httpOnly: true, sameSite: 'strict', secure: req.protocol === 'https' });
      if (req.caller.session) end(req.caller.session);
    },

    /** Signs someone out everywhere. */
    endAll: (userId: string): void => drop(db.all<{ hash: string }>('SELECT hash FROM sessions WHERE user_id = ?', userId)),

    /** Forgets sessions nobody has used for a month. */
    tidy: (): void => drop(db.all<{ hash: string }>('SELECT hash FROM sessions WHERE expires_at <= ?', now())),
  };
}
