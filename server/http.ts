// The one door every request comes through. Who may call, what they may send and how big it may be are all enforced here,
// from the list in shared/routes.ts, so no handler has to remember to do it.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ServerResponse, type IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { Id, type Role, type User } from '../shared/schema.ts';
import { routes, type Access, type BodyOf, type QueryOf, type ReplyOf, type Route, type RouteName } from '../shared/routes.ts';
import { Refusal, asRefusal, check, notFound, ourFault, signedOut, toProblem } from './problems.ts';
import type { Caller, Sessions } from './sessions.ts';

declare module 'fastify' {
  interface FastifyRequest {
    caller: Caller;
    /** Refuses if whoever asked may not do this any more. For the last moment before something is done that took a while to get to. */
    checkAgain: () => void;
  }
  interface FastifyContextConfig {
    access?: Access;
  }
}

export type Ask<R> = {
  /** The ':name' parts of the address, already checked. */
  params: Record<string, string>;
  body: BodyOf<R>;
  query: QueryOf<R>;
  /** Whoever is signed in. Refuses by itself if a handler for signed-out people touches it. */
  readonly user: User;
  req: FastifyRequest;
  reply: FastifyReply;
};
export type Handlers = { [K in RouteName]: (ask: Ask<(typeof routes)[K]>) => ReplyOf<(typeof routes)[K]> | Promise<ReplyOf<(typeof routes)[K]>> };

const MB = 1024 * 1024;
const WORTH_SQUASHING = 10_000;
const RANK: Record<Role, number> = { viewer: 1, editor: 2, admin: 3 };

/** Browsers wait for each answer before they ask for the next thing on the same connection. A few programs don't, but none needs this many. */
const MOST_WAITING = 16;
const waiting = new WeakMap<Socket, number>();
/** What somebody sends is held in memory until the last of it has arrived, so nobody may have more than this on its way here at once. */
const MOST_ARRIVING = 60 * MB;

/**
 * Hangs up on anyone who keeps asking without reading, because each answer takes up room here until they do, and on anyone who goes
 * quiet halfway through sending something. Every request is given one of these, even one too odd to reach a route.
 */
export class Answer<R extends IncomingMessage = IncomingMessage> extends ServerResponse<R> {
  constructor(...from: [req: R]) { // and some options that Node's types leave out
    super(...from);
    const [req] = from;
    const { socket } = req;
    const count = (more: number): number => { const n = (waiting.get(socket) ?? 0) + more; waiting.set(socket, n); return n; };
    this.once('finish', () => count(-1));
    if (count(1) > MOST_WAITING) socket.destroy();
    // A connection that drops out says nothing about it. Once all of a request is here, though, it is for them to wait for us.
    this.on('timeout', () => { if (!req.complete) socket.destroy(); });
  }
}

/**
 * Starts on a request only when it is its turn to be answered. Left to itself, Node starts on everything a connection has asked for,
 * and an answer that is still waiting is never told that the connection has gone, so whatever it had open would stay open.
 */
export function inTurn(app: FastifyInstance): void {
  app.addHook('onRequest', (_req, reply, next) => { if (reply.raw.socket) next(); else reply.raw.once('socket', () => next()); });
}

/** Why someone may not go further, or null when they may. */
function whyNotAllowed(access: Access, user: User | null): Refusal | null {
  if (access === 'anyone') return null;
  if (!user) return signedOut();
  if (RANK[user.role] >= RANK[access]) return null;
  return new Refusal(403, 'not-allowed', access === 'admin' ? 'Only an admin can do that.' : 'Your account can look but not change things. An admin can make you an editor.');
}

type First = (req: FastifyRequest, reply: FastifyReply) => void;
type Door = {
  method: Route<unknown, unknown, unknown>['method'];
  path: string;
  access: Access;
  limit?: number;
  /** Runs before the body is read, for whatever else could turn somebody away. */
  first?: First;
  handler: (req: FastifyRequest, reply: FastifyReply) => unknown;
};

export function addDoor(app: FastifyInstance, sessions: Sessions, door: Door): void {
  const letIn = (req: FastifyRequest, caller: Caller): void => {
    req.caller = caller;
    const problem = whyNotAllowed(door.access, caller.user);
    if (problem) throw problem;
  };
  app.route({
    method: door.method,
    url: door.path,
    bodyLimit: door.limit ?? MB,
    exposeHeadRoute: false,
    config: { access: door.access },
    // Before the body, so strangers can't make us swallow a 200 MB file only to be told no.
    onRequest: async (req, reply) => {
      req.checkAgain = () => letIn(req, sessions.who(req));
      letIn(req, sessions.who(req, reply));
      door.first?.(req, reply);
    },
    // And after it, because a body can take ten minutes to arrive, and somebody may have been removed by then.
    handler: async (req, reply) => {
      req.checkAgain();
      reply.header('cache-control', 'no-store');
      return door.handler(req, reply);
    },
  });
}

/** For whatever takes a lot of room: only so much with the same key at once. The room is free again as soon as the answer, or whoever asked, has gone. */
export function atMost(most: number, words: string): (key: string, reply: FastifyReply, size?: number) => void {
  const taken = new Map<string, number>();
  const add = (key: string, size: number): void => {
    const now = (taken.get(key) ?? 0) + size;
    if (now) taken.set(key, now); else taken.delete(key);
  };
  return (key, reply, size = 1) => {
    if ((taken.get(key) ?? 0) + size > most) throw new Refusal(409, 'busy', words);
    add(key, size);
    reply.raw.once('close', () => add(key, -size));
  };
}

/** Holds each person, and each helper, to what may be on its way at once. This too comes before the body is read. */
export function limitArrivals(app: FastifyInstance): void {
  const arriving = atMost(MOST_ARRIVING, 'You are sending Farend too much at once. Wait until some of it has arrived, then try again.');
  app.addHook('preParsing', async (req, reply) => {
    const { 'content-length': length = 0, 'transfer-encoding': inPieces, authorization } = req.headers;
    const most = req.routeOptions.bodyLimit ?? 0;
    const size = inPieces ? most : Math.min(Number(length), most);
    const who = req.caller?.user?.id ?? authorization?.split(/\s+/).pop(); // a helper is known by its token
    // A file with a site in it may be bigger than that by itself. Only one of those comes in at a time: see app.ts.
    if (who && size && most <= MOST_ARRIVING) arriving(who, reply, size);
  });
}

/** Stops Farend from starting if someone adds an address under /api in any other way, because nothing would be checking who may use it. */
export function onlyThroughDoors(app: FastifyInstance): void {
  app.addHook('onRoute', ({ url, config }) => { if (url.startsWith('/api') && !config?.access) throw new Error(`${url} has to be added with addDoor()`); });
}

/** Ids can only be letters, numbers, '-' and '_', so none of them can point outside a folder. Share codes explain themselves. */
export function checkParams(raw: unknown): Record<string, string> {
  const params = raw as Record<string, string>;
  for (const [key, value] of Object.entries(params)) if (key !== 'token' && !Id.safeParse(value).success) throw notFound();
  return params;
}

export function addRoutes(app: FastifyInstance, sessions: Sessions, handlers: Handlers, first: Partial<Record<RouteName, First>>): void {
  for (const name of Object.keys(routes) as RouteName[]) {
    const route = routes[name] as Route<unknown, unknown, unknown>;
    const handle = handlers[name] as (ask: Ask<unknown>) => unknown;
    addDoor(app, sessions, {
      ...route, first: first[name],
      handler: async (req, reply) => {
        const answer = await handle({
          params: checkParams(req.params),
          body: (route.body ? check(route.body, req.body) : null) as never,
          query: (route.query ? check(route.query, req.query) : null) as never,
          get user() { if (!req.caller.user) throw signedOut(); return req.caller.user; },
          req, reply,
        });
        // A second safety net: anything the contract doesn't mention, such as a password hash, is dropped here.
        return sendJson(req, reply, () => JSON.stringify(route.reply.parse(answer)), kept.get(answer as object));
      },
    });
  }
}

const squash = promisify(gzip);
/** An answer as it is sent, in each of the ways somebody has asked for it so far. */
type Written = { plain?: Buffer; squashed?: Promise<Buffer> };
const kept = new WeakMap<object, Written>();

/** For an answer that goes to anyone who asks. It is checked and written out once, and everybody is sent that, so nothing in it may change any more. */
export function forEveryone<T extends object>(answer: T): T {
  kept.set(answer, {});
  return answer;
}

/** A site says the same few words over and over, so it shrinks to a tenth. That shows on the weak Wi-Fi beside a rack. */
async function sendJson(req: FastifyRequest, reply: FastifyReply, write: () => string, had: Written = {}): Promise<Buffer> {
  reply.type('application/json; charset=utf-8');
  const canUnpack = String(req.headers['accept-encoding']).includes('gzip');
  if (!canUnpack || !had.squashed) {
    const plain = had.plain ?? Buffer.from(write());
    if (!canUnpack || plain.length < WORTH_SQUASHING) {
      had.plain = plain;
      return plain;
    }
    had.squashed = squash(plain, { level: 5 });
    had.squashed.catch(() => { had.squashed = undefined; }); // the next one to ask gets another try
  }
  const squashed = await had.squashed;
  reply.header('content-encoding', 'gzip');
  return squashed;
}

/** Shapes every failure the same way, whichever part of Farend or the web framework it came from. */
export function shapeProblems(app: FastifyInstance, log: (line: string) => void): void {
  app.setErrorHandler((error, req, reply) => {
    const refusal = asRefusal(error, req.routeOptions.bodyLimit);
    // The route's pattern is logged rather than the address, because addresses can hold share codes.
    if (!refusal) log(`${req.method} ${req.routeOptions.url ?? 'unknown address'} failed: ${error instanceof Error ? error.stack : String(error)}`);
    const said = refusal ?? ourFault();
    if (said.wait) reply.header('retry-after', said.wait);
    return reply.code(said.status).header('cache-control', 'no-store').type('application/json; charset=utf-8').send(toProblem(said));
  });
}
