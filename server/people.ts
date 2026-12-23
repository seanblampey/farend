// Setting Farend up the first time, signing in, and who may do what.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { newId } from '../shared/make.ts';
import type { AppState, Role, User } from '../shared/schema.ts';
import type { Db } from './db.ts';
import type { Handlers } from './http.ts';
import { countAs, isLocalName, isThisComputer } from './ip.ts';
import { createLimit } from './limits.ts';
import type { Passwords } from './passwords.ts';
import { Refusal, notFound } from './problems.ts';
import { sha256, toUser, type Sessions, type UserRow } from './sessions.ts';

const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // no 0/O, 1/I/L or U/V mix-ups when reading it off another screen
/** 12 letters from 30 is far more than anyone can guess, and short enough to type. */
export function makeSetupCode(): string {
  const picked = [...randomBytes(64)].filter((b) => b < 240).slice(0, 12).map((b) => LETTERS[b % 30]).join('');
  return picked.length === 12 ? (picked.match(/.{4}/g) as string[]).join('-') : makeSetupCode();
}
const sameCode = (a: string, b: string): boolean => {
  const tidy = (x: string): Buffer => Buffer.from(sha256(x.toUpperCase().replace(/[^A-Z0-9]/g, '')));
  return timingSafeEqual(tidy(a), tidy(b));
};

/** Is this someone at the computer Farend runs on? A request passed along by a proxy never counts, wherever the proxy is. */
export function isAtThisComputer(req: FastifyRequest): boolean {
  const passedOn = ['forwarded', 'via', 'x-real-ip', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto'].some((h) => req.headers[h] !== undefined);
  return !passedOn && isThisComputer(req.raw.socket.remoteAddress) && isLocalName(req.headers.host ?? '');
}

type Names = 'state' | 'setup' | 'signIn' | 'signOut' | 'changePassword' | 'people' | 'addPerson' | 'updatePerson' | 'removePerson';

export function peopleHandlers(o: {
  db: Db; passwords: Passwords; sessions: Sessions; now: () => number; setupCode: string;
  /** May this person set Farend up without the code? */
  isHere: (req: FastifyRequest) => boolean;
  about: (req: FastifyRequest, user: User | null) => Pick<AppState, 'version' | 'addresses' | 'settings'>;
}): Pick<Handlers, Names> {
  const { db, passwords, sessions, now } = o;
  const byAddress = createLimit({ most: 30, minutes: 15, now });
  const byAccount = createLimit({ most: 10, minutes: 15, now });
  const byCode = createLimit({ most: 10, minutes: 15, now });
  const iso = (): string => new Date(now()).toISOString();

  const isEmpty = (): boolean => db.get('SELECT 1 FROM users LIMIT 1') === undefined;
  const find = (id: string): UserRow => {
    const row = db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
    if (!row) throw notFound('That person isn’t here any more.');
    return row;
  };
  const insert = (p: { name: string; email: string; role: Role }, password: string): User => {
    const row: UserRow = { id: newId('u'), name: p.name, email: p.email, role: p.role, password, created_at: iso(), last_seen_at: null };
    db.run('INSERT INTO users (id, name, email, role, password, created_at) VALUES (?, ?, ?, ?, ?, ?)', row.id, row.name, row.email, row.role, row.password, row.created_at);
    return toUser(row);
  };
  const keepAnAdmin = (leaving: UserRow): void => {
    if (leaving.role !== 'admin' || db.get("SELECT 1 FROM users WHERE role = 'admin' AND id <> ?", leaving.id)) return;
    throw new Refusal(409, 'last-admin', 'Farend needs at least one admin. Make someone else an admin first.');
  };
  const alreadySetUp = (): Refusal => new Refusal(409, 'already-set-up', 'Farend has already been set up. Sign in instead.');

  return {
    state: ({ req }) => ({
      setupNeeded: isEmpty(), setupCodeNeeded: isEmpty() && !o.isHere(req),
      user: req.caller.user, ...o.about(req, req.caller.user),
    }),

    setup: async ({ body, req, reply }) => {
      if (!isEmpty()) throw alreadySetUp();
      if (!o.isHere(req)) {
        byCode.take(countAs(req.ip));
        if (!sameCode(body.code, o.setupCode)) throw new Refusal(403, 'setup-code', 'That code isn’t right. It is shown where Farend was started, and changes each time it starts.');
      }
      const password = await passwords.hash(body.password);
      // Someone else may have got here first while the password was being worked on, so look again.
      const user = db.tx(() => { if (!isEmpty()) throw alreadySetUp(); return insert({ ...body, role: 'admin' }, password); });
      sessions.start(user.id, req, reply);
      return user;
    },

    signIn: async ({ body, req, reply }) => {
      const email = body.email.trim().toLowerCase();
      const from = countAs(req.ip);
      byAddress.take(from);
      byAccount.take(email);
      const row = db.get<UserRow>('SELECT * FROM users WHERE email = ?', email);
      const right = await passwords.matches(body.password, row?.password ?? null);
      // They may have been removed, or given a new password, while this was being checked.
      const isStill = row && db.get('SELECT 1 FROM users WHERE id = ? AND password = ?', row.id, row.password);
      if (!row || !right || !isStill) throw new Refusal(401, 'wrong-password', 'That email address and password don’t match. Check both, then try again.');
      byAddress.giveBack(from);
      byAccount.giveBack(email);
      sessions.start(row.id, req, reply);
      if (passwords.isDated(row.password)) db.run('UPDATE users SET password = ? WHERE id = ? AND password = ?', await passwords.hash(body.password), row.id, row.password);
      return toUser(row);
    },

    signOut: ({ req, reply }) => {
      sessions.end(req, reply);
      return { ok: true };
    },

    changePassword: async ({ body, user, req, reply }) => {
      byAccount.take(user.email);
      const row = find(user.id);
      if (!await passwords.matches(body.current, row.password)) throw new Refusal(403, 'wrong-password', 'That isn’t your current password.');
      byAccount.giveBack(user.email);
      const password = await passwords.hash(body.next);
      db.run('UPDATE users SET password = ? WHERE id = ?', password, find(user.id).id);
      sessions.endAll(user.id);
      sessions.start(user.id, req, reply); // everywhere is signed out except the page they are looking at
      return { ok: true };
    },

    people: () => db.all<UserRow>('SELECT * FROM users ORDER BY name COLLATE NOCASE').map(toUser),

    addPerson: async ({ body }) => {
      const password = await passwords.hash(body.password);
      return db.tx(() => {
        if (db.get('SELECT 1 FROM users WHERE email = ?', body.email)) throw new Refusal(409, 'exists', 'Someone already signs in with that email address.');
        return insert(body, password);
      });
    },

    updatePerson: async ({ params, body, user, req, reply }) => {
      find(params.id);
      const password = body.password === undefined ? null : await passwords.hash(body.password);
      const after = db.tx(() => {
        const row = find(params.id);
        if (body.role && body.role !== 'admin') keepAnAdmin(row);
        const next = { ...row, name: body.name ?? row.name, role: body.role ?? row.role, password: password ?? row.password };
        db.run('UPDATE users SET name = ?, role = ?, password = ? WHERE id = ?', next.name, next.role, next.password, next.id);
        return next;
      });
      if (password) {
        sessions.endAll(after.id);
        if (after.id === user.id) sessions.start(user.id, req, reply);
      }
      return toUser(after);
    },

    removePerson: ({ params }) => {
      db.tx(() => {
        const row = find(params.id);
        keepAnAdmin(row);
        sessions.endAll(row.id);
        db.run('DELETE FROM users WHERE id = ?', row.id);
      });
      return { ok: true };
    },
  };
}
