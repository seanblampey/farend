// Puts Farend together. main.ts starts the real one; tests make their own, with a pretend scanner and clock.
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { listNetworks, runScan, testCredential } from '../discovery/index.ts';
import { placeNow } from '../discovery/place.ts';
import pkg from '../package.json' with { type: 'json' };
import { special } from '../shared/routes.ts';
import { linkBase, listAddresses, ourAdapters, type Adapters } from './addresses.ts';
import type { Config } from './config.ts';
import { createCopies } from './copies.ts';
import { createCredentials } from './credentials.ts';
import { openDb, type Db } from './db.ts';
import { createEvents } from './events.ts';
import { MOST_PHOTO } from './files.ts';
import { Answer, addDoor, addRoutes, atMost, checkParams, inTurn, limitArrivals, onlyThroughDoors, shapeProblems } from './http.ts';
import { createJot } from './jot.ts';
import { createLive } from './live.ts';
import { networkHandlers } from './network-routes.ts';
import { createPasswords, type Cost } from './passwords.ts';
import { isAtThisComputer, makeSetupCode, peopleHandlers } from './people.ts';
import { createPhotos } from './photos.ts';
import { probeHandlers } from './probes.ts';
import { asRefusal, badRequest, toProblem } from './problems.ts';
import { createSafe } from './safe.ts';
import { createScans, type Scanner } from './scans.ts';
import { addSecurity, safeHeaders } from './security.ts';
import { createSessions } from './sessions.ts';
import { readSettings, settingsHandlers } from './settings.ts';
import { createShares, shareHandlers } from './shares.ts';
import { addPhoto, exportSite, siteHandlers } from './site-routes.ts';
import { createSites } from './sites.ts';
import { createStopping } from './stopping.ts';
import { createWatch } from './watch.ts';
import { addWebsite, scriptsIn } from './web.ts';

export type AppOptions = Partial<Config> & {
  dataDir: string;
  scanner?: Scanner;
  /** The built website, and the built on-site helper. */
  webRoot?: string;
  probeFile?: string;
  log?: (line: string) => void;
  now?: () => number;
  adapters?: Adapters;
  passwordCost?: Cost;
  /** How often open pages are sent a sign of life, and how often the watch looks for something to do. */
  beatMs?: number;
  watchMs?: number;
  /** How often Farend looks whether today's copy of the database has been made. */
  copyMs?: number;
  /** The longest any scan may take. Without it, that goes by how much there is to look at. */
  scanLimitMs?: number;
  /** How long whoever is still being answered gets once Farend has nothing else to stop. main.ts gives the whole thing 8 seconds. */
  graceMs?: number;
};

declare module 'fastify' {
  interface FastifyInstance {
    farend: {
      version: string;
      /** Needed to set Farend up from another device. Null once it has been set up. */
      setupCode: () => string | null;
      /** Where Farend can be opened, best address first. */
      addresses: () => string[];
    };
  }
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Built files sit beside the finished server, or in 'dist' when running straight from the source. */
const built = (name: string): string => [join(import.meta.dirname, name), join(import.meta.dirname, '../dist', name)].find(existsSync) ?? join(import.meta.dirname, name);

export async function createApp(options: AppOptions): Promise<FastifyInstance> {
  const o = {
    host: '127.0.0.1', port: 4870, allowPublic: false, trustProxy: false as const, scanner: { runScan, listNetworks, testCredential, placeNow },
    webRoot: built('web'), probeFile: built('probe.mjs'), log: (line: string) => console.error(line), now: Date.now, adapters: ourAdapters,
    passwordCost: undefined, beatMs: 20_000, watchMs: 15_000, copyMs: MINUTE, scanLimitMs: undefined, graceMs: 2000, ...options,
  };
  const headers = safeHeaders(scriptsIn(o.webRoot));
  const app: FastifyInstance = Fastify({
    http: { ServerResponse: Answer },
    trustProxy: o.trustProxy,
    requestTimeout: 10 * MINUTE, // long enough to send a big site over slow Wi-Fi, short enough that nobody can hang on for ever
    connectionTimeout: 2 * MINUTE, // without a word from somebody who was sending something: see Answer
    bodyLimit: 4096, // for addresses that don't exist, which anyone can send things to. The real ones each have their own: see addDoor()
    routerOptions: { maxParamLength: 200 },
    return503OnClosing: false, // stopping.ts says it in words meant for people
    // An address so mangled it never reaches a route.
    frameworkErrors: (_error, _req, reply) => {
      void (reply as FastifyReply).code(400).headers(headers).type('application/json; charset=utf-8').send(toProblem(badRequest('That address isn’t written the right way.')));
    },
  });
  const db = openDb(o.dataDir);
  try {
    await assemble(app, db, headers, o);
    await app.ready();
    return app;
  } catch (e) {
    await app.close();
    db.close();
    throw e;
  }
}

type Settled = Required<Omit<AppOptions, 'passwordCost' | 'scanLimitMs'>> & { passwordCost: Cost | undefined; scanLimitMs: number | undefined };

async function assemble(app: FastifyInstance, db: Db, headers: Record<string, string>, o: Settled): Promise<void> {
  const { now, log, scanner, allowPublic, dataDir } = o;
  const setupCode = makeSetupCode();
  const port = (): number => (app.server.address() as AddressInfo | null)?.port ?? o.port;
  const addresses = (): string[] => listAddresses({ host: o.host, port: port(), adapters: o.adapters });

  const jot = createJot(db, log);
  const sessions = createSessions({ db, jot, now, onEnd: (hashes) => events.cutSessions(hashes) });
  const events = createEvents({ isAlive: sessions.isAlive, now, beatMs: o.beatMs });
  const photos = createPhotos({ db, dataDir, now, log });
  const live = createLive({ db, events, now });
  const sites = createSites({ db, events, photos, now });
  const credentials = createCredentials({ db, jot, safe: createSafe(dataDir), now });
  const scans = createScans({ scanner, live, events, credentials, allowPublic, limitMs: o.scanLimitMs, log });
  const shares = createShares({ db, jot, base: (req) => linkBase(req, readSettings(db).publicUrl, addresses()), now });
  const watch = createWatch({ live, scans, log, everyMs: o.watchMs });
  const copies = createCopies({ db, dataDir, now, log, everyMs: o.copyMs });

  const tidy = (): void => {
    try { sessions.tidy(); } catch (e) { log(`Sign-ins that had run out could not be cleared away: ${asRefusal(e)?.message ?? String(e)}`); }
    try { photos.sweep(); } catch (e) { log(`Old photos could not be cleared away: ${asRefusal(e)?.message ?? String(e)}`); }
  };
  tidy();
  const daily = setInterval(tidy, DAY).unref();

  app.decorate('farend', { version: pkg.version, addresses, setupCode: () => (db.get('SELECT 1 FROM users LIMIT 1') ? null : setupCode) });
  app.decorateRequest('caller');
  app.decorateRequest('checkAgain');
  inTurn(app);
  limitArrivals(app);
  shapeProblems(app, log);
  onlyThroughDoors(app);
  addSecurity(app, headers);
  const stopping = createStopping(app, o.graceMs);
  app.addHook('preClose', async () => {
    stopping.begin();
    clearInterval(daily);
    watch.stop();
    events.close();
    await copies.stop();
    await scans.stopAll();
    stopping.hangUp();
  });
  app.addHook('onClose', async () => db.close());
  readJsonOnly(app);
  await app.register(cookie);
  await app.register(multipart);

  // With a proxy in front, visitors from anywhere can look like someone at this computer, so then nobody is taken for one.
  const isHere = (req: FastifyRequest): boolean => !o.trustProxy && isAtThisComputer(req);
  const siteTools = { sites, live, photos, scans, shares, now };
  const { checkToken, ...probes } = probeHandlers({ db, sites, scans, now });
  const { photo: sharedPhoto, ...sharing } = shareHandlers(siteTools);
  // Both take a lot of room: a file with a site in it can be 200 MB, and one being made holds a whole photo until that has been sent.
  // The second kind is counted for each person, so nobody's slow download keeps somebody else waiting.
  const bringing = atMost(1, 'Another site is being brought in right now. Wait a minute, then try again.');
  const saving = atMost(2, 'Farend is saving two files for you already. Wait until one of them is done, then try again.');
  addRoutes(app, sessions, {
    ...peopleHandlers({
      db, passwords: createPasswords(o.passwordCost), sessions, now, setupCode, isHere,
      // Strangers don't need to know our other addresses, but whoever is setting Farend up on this computer does.
      about: (req, user) => ({ version: pkg.version, ...(user || isHere(req) ? { addresses: addresses(), settings: readSettings(db) } : { addresses: [], settings: { publicUrl: '' } }) }),
    }),
    ...settingsHandlers({ db }), ...siteHandlers(siteTools), ...networkHandlers({ sites, live, scans, credentials, scanner, allowPublic, log }), ...probes, ...sharing,
  }, { probeReport: checkToken, importSite: (_req, reply) => bringing('', reply) });

  addDoor(app, sessions, {
    method: 'GET', path: special.events(':id'), access: 'viewer',
    handler: (req, reply) => {
      const { id } = checkParams(req.params);
      sites.get(id);
      events.open(reply, { siteId: id, userId: req.caller.user?.id ?? '', session: req.caller.session }, scans.progress(id));
    },
  });
  addDoor(app, sessions, {
    method: 'GET', path: special.exportSite(':id'), access: 'viewer', first: (req, reply) => saving(req.caller.user?.id ?? '', reply),
    handler: (req, reply) => exportSite(siteTools, req, reply),
  });
  addDoor(app, sessions, { method: 'POST', path: special.addPhoto(':id'), access: 'editor', limit: MOST_PHOTO, handler: (req) => addPhoto(siteTools, req) });
  addDoor(app, sessions, {
    method: 'GET', path: special.photo(':id', ':photoId'), access: 'viewer',
    handler: (req, reply) => { const { id, photoId } = checkParams(req.params); return photos.send(req, reply, id, photoId); },
  });
  addDoor(app, sessions, { method: 'GET', path: special.sharedPhoto(':token', ':photoId'), access: 'anyone', handler: sharedPhoto });

  await addWebsite(app, o);
}

/** Plain text is what a form on another website can send, so only JSON is read. A request with nothing in it is fine too. */
function readJsonOnly(app: FastifyInstance): void {
  app.removeAllContentTypeParsers();
  const read = app.getDefaultJsonParser('error', 'error');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => { if (body === '') done(null, undefined); else read(req, body as string, done); });
}
