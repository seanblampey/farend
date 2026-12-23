// The one door every request comes through. Who may call, what they may send and how big it may be are all enforced here,
// from the list in shared/routes.ts, so no handler has to remember to do it.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { Id, type Role, type User } from '../shared/schema.ts';
import { routes, type Access, type BodyOf, type QueryOf, type ReplyOf, type Route, type RouteName } from '../shared/routes.ts';
import { Refusal, asRefusal, check, notFound, ourFault, signedOut, toProblem } from './problems.ts';
import type { Caller, Sessions } from './sessions.ts';

declare module 'fastify' {
  interface FastifyRequest {
    caller: Caller;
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

/** Why someone may not go further, or null when they may. */
export function whyNotAllowed(access: Access, user: User | null): Refusal | null {
  if (access === 'anyone') return null;
  if (!user) return signedOut();
  if (RANK[user.role] >= RANK[access]) return null;
  return new Refusal(403, 'not-allowed', access === 'admin' ? 'Only an admin can do that.' : 'Your account can look but not change things. An admin can make you an editor.');
}

type Door = {
  method: Route<unknown, unknown, unknown>['method'];
  path: string;
  access: Access;
  limit?: number;
  /** Runs before the body is read, for callers who prove themselves some other way. */
  first?: (req: FastifyRequest) => void;
  handler: (req: FastifyRequest, reply: FastifyReply) => unknown;
};

export function addDoor(app: FastifyInstance, sessions: Sessions, door: Door): void {
  app.route({
    method: door.method,
    url: door.path,
    bodyLimit: door.limit ?? MB,
    exposeHeadRoute: false,
    config: { access: door.access },
    // Before the body, so strangers can't make us swallow a 200 MB file only to be told no.
    onRequest: async (req, reply) => {
      req.caller = sessions.who(req, reply);
      const problem = whyNotAllowed(door.access, req.caller.user);
      if (problem) throw problem;
      door.first?.(req);
    },
    handler: async (req, reply) => {
      reply.header('cache-control', 'no-store');
      return door.handler(req, reply);
    },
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

export function addRoutes(app: FastifyInstance, sessions: Sessions, handlers: Handlers, first: Partial<Record<RouteName, (req: FastifyRequest) => void>>): void {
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
        return sendJson(req, reply, route.reply.parse(answer));
      },
    });
  }
}

const squash = promisify(gzip);

/** A site says the same few words over and over, so it shrinks to a tenth. That shows on the weak Wi-Fi beside a rack. */
async function sendJson(req: FastifyRequest, reply: FastifyReply, answer: unknown): Promise<string | Buffer> {
  const text = JSON.stringify(answer);
  reply.type('application/json; charset=utf-8');
  if (text.length < WORTH_SQUASHING || !String(req.headers['accept-encoding']).includes('gzip')) return text;
  reply.header('content-encoding', 'gzip');
  return squash(text, { level: 5 });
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
