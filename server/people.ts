// Setting Farend up the first time, signing in, and who may do what.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { newId } from '../shared/make.ts';
import { routes } from '../shared/routes.ts';
import type { AppState, Role, User } from '../shared/schema.ts';
import type { Db } from './db.ts';
import type { Handlers } from './http.ts';
import { countAs, isLocalName, isThisComputer } from './ip.ts';
import { createLimit, takeAll } from './limits.ts';
import type { Passwords } from './passwords.ts';
import { Refusal, notFound } from './problems.ts';
import { sha256, toUser, type Sessions, type UserRow } from './sessions.ts';

const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // no 0/O, 1/I/L or U/V mix-ups when reading it off another screen
/** 12 letters from 30 is far more than anyone can guess, and short enough to type. */
export function makeSetupCode(): string {
  const picked = [...randomBytes(64)].filter((b) => b < 240).slice(0, 12).map((b) => LETTERS[b % 30]).join('');
  return picked.length === 12 ? (picked.match(/.{4}/g) as string[]).join('-') : makeSetupCode();
}
const same = (a: string, b: string): boolean => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
const sameCode = (a: string, b: string): boolean => {
  const tidy = (x: string): string => x.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return same(tidy(a), tidy(b));
};

/**
 * Signing in leaves a mark in the browser, so that strangers guessing at someone's password can't shut that person out.
 * It is made from the stored password, so nobody can make one up, a new password ends it, and there is nothing to keep here.
 */
const makeMark = (row: UserRow, salt = randomBytes(16).toString('base64url')): string => [row.id, salt, sha256(`${salt} ${row.password}`)].join('.');
const markName = (email: string): string => `farend_known_${sha256(email).slice(0, 16)}`;
const YEAR = 365 * 24 * 60 * 60; // cookies count in seconds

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
  /** Told whose name or role is a different one now, so that their open pages can hear about it. */
  onChange: (userId: string) => void;
}): Pick<Handlers, Names> {
  const { db, passwords, sessions, now } = o;
  const byPlace = createLimit({ most: 30, minutes: 15, now });
  const byPlaceAndAccount = createLimit({ most: 10, minutes: 15, now });
  /** From everywhere together, so that a guesser with a thousand addresses gets hardly further than one with five. */
  const byAccount = createLimit({ most: 50, minutes: 15, now, words: 'Too many wrong passwords for that account, from several places. A browser that has used the right one before can still get in.' });
  /** For a browser that has signed in, now or before. Those have tries of their own, which no stranger can use up. */
  const byBrowser = createLimit({ most: 10, minutes: 15, now });
  const byCode = createLimit({ most: 10, minutes: 15, now });
  /** One customer of an internet provider can have a whole /48, which is 65,536 networks. */
  const placeOf = (req: FastifyRequest): string => countAs(req.ip, 48);
  const iso = (): string => new Date(now()).toISOString();

  const isEmpty = (): boolean => db.get('SELECT 1 FROM users LIMIT 1') === undefined;
  const find = (id: string): UserRow => {
    const row = db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
    if (!row) throw notFound('That person isn’t here any more.');
    return row;
  };
  const insert = (p: { name: string; email: string; role: Role }, password: string): UserRow => {
    const row: UserRow = { id: newId('u'), name: p.name, email: p.email, role: p.role, password, created_at: iso(), last_seen_at: null };
    db.run('INSERT INTO users (id, name, email, role, password, created_at) VALUES (?, ?, ?, ?, ?, ?)', row.id, row.name, row.email, row.role, row.password, row.created_at);
    return row;
  };
  /** Saves a password, unless it was changed or its owner removed since we looked. */
  const replace = (row: UserRow, password: string): boolean => db.run('UPDATE users SET password = ? WHERE id = ? AND password = ?', password, row.id, row.password) === 1;
  const keepAnAdmin = (leaving: UserRow): void => {
    if (leaving.role !== 'admin' || db.get("SELECT 1 FROM users WHERE role = 'admin' AND id <> ?", leaving.id)) return;
    throw new Refusal(409, 'last-admin', 'Farend needs at least one admin. Make someone else an admin first.');
  };

  /** The mark this person has left in this browser, or ''. Never looks for the email address, because how long that takes would tell a stranger who has an account. */
  const markIn = (req: FastifyRequest, email: string): string => {
    const mark = req.cookies[markName(email)] ?? '';
    const [id, salt] = mark.split('.');
    const row = db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
    return row?.email === email && same(mark, makeMark(row, salt)) ? mark : '';
  };
  /** Signs someone in on this browser, and leaves their mark. */
  const welcome = (row: UserRow, req: FastifyRequest, reply: FastifyReply): User => {
    sessions.start(row.id, req, reply);
    reply.setCookie(markName(row.email), makeMark(row), { path: routes.signIn.path, httpOnly: true, sameSite: 'strict', secure: req.protocol === 'https', maxAge: YEAR });
    return toUser(row);
  };
  /** Hands a try back when it was right, or when there was no time to look at it. */
  const settle = async (handBack: () => void, looking: Promise<boolean>): Promise<boolean> => {
    const right = await looking.catch((e: unknown) => { handBack(); throw e; });
    if (right) handBack();
    return right;
  };

  const alreadySetUp = (): Refusal => new Refusal(409, 'already-set-up', 'Farend has already been set up. Sign in instead.');
  const noMatch = (): Refusal => new Refusal(401, 'wrong-password', 'That email address and password don’t match. Check both, then try again.');

  return {
    state: ({ req }) => ({
      setupNeeded: isEmpty(), setupCodeNeeded: isEmpty() && !o.isHere(req),
      user: req.caller.user, ...o.about(req, req.caller.user),
    }),

    setup: async ({ body, req, reply }) => {
      if (!isEmpty()) throw alreadySetUp();
      if (!o.isHere(req) && !sameCode(body.code, o.setupCode)) {
        byCode.take(placeOf(req)); // only the wrong ones, so that nobody can keep the owner from using the right one
        throw new Refusal(403, 'setup-code', 'That code isn’t right. It is shown where Farend was started, and changes each time it starts.');
      }
      const password = await passwords.hash(body.password);
      // Someone else may have got here first while the password was being worked on, so look again.
      return db.tx(() => { if (!isEmpty()) throw alreadySetUp(); return welcome(insert({ ...body, role: 'admin' }, password), req, reply); });
    },

    signIn: async ({ body, req, reply }) => {
      const email = body.email.trim().toLowerCase();
      const mark = markIn(req, email);
      const from = placeOf(req);
      const handBack = takeAll(mark ? [[byBrowser, mark]] : [[byPlace, from], [byPlaceAndAccount, `${from} ${email}`], [byAccount, email]]);
      const row = db.get<UserRow>('SELECT * FROM users WHERE email = ?', email);
      const right = await settle(handBack, passwords.matches(body.password, row?.password ?? null, !!mark));
      if (!row || !right) throw noMatch();
      const password = passwords.isDated(row.password) ? await passwords.hash(body.password) : row.password;
      return db.tx(() => {
        // They may have been removed, or given a new password, while this one was being worked on.
        if (!replace(row, password)) throw noMatch();
        return welcome(find(row.id), req, reply);
      });
    },

    signOut: ({ req, reply }) => {
      sessions.end(req, reply);
      return { ok: true };
    },

    changePassword: async ({ body, user, req, reply }) => {
      const handBack = takeAll([[byBrowser, req.caller.session]]);
      const row = find(user.id);
      const right = await settle(handBack, passwords.matches(body.current, row.password, true));
      if (!right) throw new Refusal(403, 'wrong-password', 'That isn’t your current password.');
      const password = await passwords.hash(body.next);
      return db.tx(() => {
        if (!replace(row, password)) throw new Refusal(409, 'changed', 'Your account was changed somewhere else a moment ago, so your new password wasn’t saved. Sign in again.');
        sessions.endAll(user.id);
        welcome(find(user.id), req, reply); // everywhere is signed out except the page they are looking at
        return { ok: true };
      });
    },

    people: () => db.all<UserRow>('SELECT * FROM users ORDER BY name COLLATE NOCASE').map(toUser),

    addPerson: async ({ body, req }) => {
      const password = await passwords.hash(body.password);
      return db.tx(() => {
        req.checkAgain();
        if (db.get('SELECT 1 FROM users WHERE email = ?', body.email)) throw new Refusal(409, 'exists', 'Someone already signs in with that email address.');
        return toUser(insert(body, password));
      });
    },

    updatePerson: async ({ params, body, user, req, reply }) => {
      find(params.id);
      const password = body.password === undefined ? null : await passwords.hash(body.password);
      const { row, next } = db.tx(() => {
        req.checkAgain();
        const row = find(params.id);
        if (body.role && body.role !== 'admin') keepAnAdmin(row);
        const next = { ...row, name: body.name ?? row.name, role: body.role ?? row.role, password: password ?? row.password };
        db.run('UPDATE users SET name = ?, role = ?, password = ? WHERE id = ?', next.name, next.role, next.password, next.id);
        if (password) {
          sessions.endAll(next.id);
          if (next.id === user.id) welcome(next, req, reply);
        }
        return { row, next };
      });
      if (next.name !== row.name || next.role !== row.role) o.onChange(next.id);
      return toUser(next);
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
