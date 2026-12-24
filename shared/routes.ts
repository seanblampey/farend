// Every address the website can call on the server: what it takes, what it gives back and who may use it.
// The server registers handlers from this list and the website calls through it, so the two can't drift apart.
import { z } from 'zod';
import { PastChange } from './past-change.ts';
import {
  Activity, AppState, Credential, Email, Id, MOST_IN_SITE, NetworkChoice, NewCredential, NewUser, Ops, Password, Photo, Probe, Role, ScanReport, ScanRequest,
  SearchHit, Settings, Share, Site, SiteCard, SiteLive, Template, User, Watch, byId,
} from './schema.ts';

/** 'anyone' needs no sign-in. Each later level includes the ones before it. */
export type Access = 'anyone' | 'viewer' | 'editor' | 'admin';

export type Route<B, Q, R> = {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** ':name' marks a part filled in by the caller. */
  path: string;
  access: Access;
  body: z.ZodType<B> | null;
  query: z.ZodType<Q> | null;
  reply: z.ZodType<R>;
  /** Largest body accepted, in bytes. Default 1 MB. */
  limit?: number;
};

const route = <B = null, Q = null, R = unknown>(
  method: Route<B, Q, R>['method'], path: string, access: Access,
  x: { body?: z.ZodType<B>; query?: z.ZodType<Q>; reply: z.ZodType<R>; limit?: number },
): Route<B, Q, R> => ({ method, path, access, body: x.body ?? null, query: x.query ?? null, reply: x.reply, limit: x.limit });

export const Ok = z.object({ ok: z.literal(true) });
/** What every refused request sends back. `message` is safe to show to people as it is. */
export const Problem = z.object({ error: z.string(), message: z.string(), index: z.int().optional() });
export type Problem = z.infer<typeof Problem>;

export const Starter = z.enum(['blank', 'home', 'office', 'sample']);
export type Starter = z.infer<typeof Starter>;

/** A site saved to a file, with its photos inside it as data URLs keyed by photo id. */
export const SiteFile = z.object({
  farend: z.literal(1),
  exportedAt: z.iso.datetime(),
  site: Site,
  photos: byId(z.string().startsWith('data:image/'), MOST_IN_SITE.photos, 'A site can hold 5,000 photos at most'),
});
export type SiteFile = z.infer<typeof SiteFile>;

export const SiteBundle = z.object({ site: Site, live: SiteLive, share: Share });
export type SiteBundle = z.infer<typeof SiteBundle>;

/** Room for the longest name, email address and password there can be, and little more: most of these can be sent by anyone at all. */
const FORM = 4096;

export const routes = {
  state: route('GET', '/api/state', 'anyone', { reply: AppState }),
  setup: route('POST', '/api/setup', 'anyone', { body: z.object({ name: User.shape.name, email: Email, password: Password, code: z.string().max(40) }), reply: User, limit: FORM }),
  signIn: route('POST', '/api/sign-in', 'anyone', { body: z.object({ email: z.string().max(200), password: z.string().max(200) }), reply: User, limit: FORM }),
  signOut: route('POST', '/api/sign-out', 'anyone', { reply: Ok, limit: FORM }),
  changePassword: route('POST', '/api/me/password', 'viewer', { body: z.object({ current: z.string().max(200), next: Password }), reply: Ok, limit: FORM }),

  people: route('GET', '/api/people', 'admin', { reply: z.array(User) }),
  addPerson: route('POST', '/api/people', 'admin', { body: NewUser, reply: User }),
  updatePerson: route('PATCH', '/api/people/:id', 'admin', { body: z.object({ name: User.shape.name, role: Role, password: Password }).partial().strict(), reply: User }),
  removePerson: route('DELETE', '/api/people/:id', 'admin', { reply: Ok }),

  sites: route('GET', '/api/sites', 'viewer', { reply: z.array(SiteCard) }),
  addSite: route('POST', '/api/sites', 'editor', { body: z.object({ name: Site.shape.name, code: Site.shape.code, address: Site.shape.address, starter: Starter }), reply: Site }),
  importSite: route('POST', '/api/sites/import', 'editor', { body: SiteFile, reply: Site, limit: 200 * 1024 * 1024 }),
  site: route('GET', '/api/sites/:id', 'viewer', { reply: SiteBundle }),
  removeSite: route('DELETE', '/api/sites/:id', 'admin', { reply: Ok }),
  /** `from` is a random id for the browser tab, so it can ignore its own echo. */
  changeSite: route('POST', '/api/sites/:id/changes', 'editor', { body: z.object({ ops: Ops, from: z.string().max(40) }), reply: z.object({ version: z.int() }), limit: 20 * 1024 * 1024 }),
  activity: route('GET', '/api/sites/:id/activity', 'viewer', { query: z.object({ before: z.coerce.number().int().optional() }), reply: z.array(Activity) }),

  /** What it takes to go back on one of them. */
  pastChange: route('GET', '/api/sites/:id/activity/:entry', 'editor', { reply: PastChange }),

  networks: route('GET', '/api/networks', 'editor', { reply: z.array(NetworkChoice) }),
  startScan: route('POST', '/api/sites/:id/scan', 'editor', { body: ScanRequest, reply: z.object({ scanId: Id }) }),
  stopScan: route('DELETE', '/api/sites/:id/scan', 'editor', { reply: Ok }),
  hideHost: route('PUT', '/api/sites/:id/hosts/:key', 'editor', { body: z.object({ hidden: z.boolean() }), reply: Ok }),
  forgetHost: route('DELETE', '/api/sites/:id/hosts/:key', 'editor', { reply: Ok }),
  dismiss: route('PUT', '/api/sites/:id/dismissed', 'editor', { body: z.object({ id: z.string().max(200), dismissed: z.boolean() }), reply: Ok }),
  setWatch: route('PUT', '/api/sites/:id/watch', 'editor', { body: Watch, reply: Ok }),

  setShare: route('PUT', '/api/sites/:id/share', 'editor', { body: z.object({ on: z.boolean(), details: z.boolean(), /** Make a new code, so old printed ones stop working. */ fresh: z.boolean() }), reply: Share }),
  shared: route('GET', '/api/shared/:token', 'anyone', { reply: z.object({ site: Site, live: SiteLive }) }),

  credentials: route('GET', '/api/credentials', 'editor', { reply: z.array(Credential) }),
  addCredential: route('POST', '/api/credentials', 'admin', { body: NewCredential, reply: Credential }),
  removeCredential: route('DELETE', '/api/credentials/:id', 'admin', { reply: Ok }),
  /** Tries a saved login. SNMP logins need an address to try it on. `changed` when a console has another certificate than before, and `afresh` to accept the one it has now. */
  testCredential: route('POST', '/api/credentials/:id/test', 'admin', { body: z.object({ address: z.string().max(200), afresh: z.boolean().optional() }), reply: z.object({ ok: z.boolean(), message: z.string(), changed: z.boolean().optional() }) }),

  probes: route('GET', '/api/sites/:id/probes', 'editor', { reply: z.array(Probe) }),
  /** The token is shown once and never again. */
  addProbe: route('POST', '/api/sites/:id/probes', 'admin', { body: z.object({ name: Probe.shape.name }), reply: z.object({ probe: Probe, token: z.string() }) }),
  removeProbe: route('DELETE', '/api/sites/:id/probes/:probeId', 'admin', { reply: Ok }),
  /** Used by the on-site helper, which sends its token as 'Authorization: Bearer …' instead of signing in. */
  probeReport: route('POST', '/api/probe/report', 'anyone', { body: ScanReport, reply: Ok, limit: 50 * 1024 * 1024 }),

  equipment: route('GET', '/api/equipment', 'viewer', { reply: z.array(Template) }),
  saveEquipment: route('PUT', '/api/equipment/:id', 'editor', { body: Template, reply: Template }),
  removeEquipment: route('DELETE', '/api/equipment/:id', 'editor', { reply: Ok }),

  search: route('GET', '/api/search', 'viewer', { query: z.object({ q: z.string().max(200) }), reply: z.array(SearchHit) }),
  saveSettings: route('PUT', '/api/settings', 'admin', { body: Settings, reply: Settings }),
} as const;
export type RouteName = keyof typeof routes;

/** Addresses that don't speak plain JSON both ways. */
export const special = {
  /** Server-sent events: each message's data is a SiteEvent. Viewer. */
  events: (siteId: string) => `/api/sites/${siteId}/events`,
  /** Downloads a SiteFile. Viewer. */
  exportSite: (siteId: string) => `/api/sites/${siteId}/export`,
  /**
   * POST multipart: a 'photo' file (jpeg, png or webp, up to 15 MB) and a 'meta' field holding PhotoUpload as JSON.
   * Replies with the Photo and records it on the site. Editor.
   */
  addPhoto: (siteId: string) => `/api/sites/${siteId}/photos`,
  photo: (siteId: string, photoId: string) => `/api/sites/${siteId}/photos/${photoId}`,
  sharedPhoto: (token: string, photoId: string) => `/api/shared/${token}/photos/${photoId}`,
  /** The on-site helper as one file: `curl <address>/probe.mjs -o farend-probe.mjs`. Anyone. */
  probeScript: '/probe.mjs',
};
export const PhotoUpload = Photo.pick({ on: true, caption: true, width: true, height: true });
export type PhotoUpload = z.infer<typeof PhotoUpload>;

export type BodyOf<R> = R extends Route<infer B, infer _Q, infer _R> ? B : never;
export type QueryOf<R> = R extends Route<infer _B, infer Q, infer _R> ? Q : never;
export type ReplyOf<R> = R extends Route<infer _B, infer _Q, infer T> ? T : never;

/** Fills in ':name' parts. */
export function pathTo(r: { path: string }, params: Record<string, string> = {}): string {
  return r.path.replace(/:([A-Za-z]+)/g, (_, k: string) => encodeURIComponent(params[k] ?? ''));
}
