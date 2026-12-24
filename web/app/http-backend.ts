// Talks to a Farend server through the list in shared/routes.ts, so the two always agree on what is sent and what comes back.
import type { z } from 'zod';
import { newId } from '../../shared/make.ts';
import { Problem, SiteFile, pathTo, routes, special, type BodyOf, type QueryOf, type ReplyOf, type RouteName } from '../../shared/routes.ts';
import { Photo, SiteEvent, type AppState } from '../../shared/schema.ts';
import { BackendError, type Backend } from './backend.ts';

type Routes = typeof routes;
type Asking<N extends RouteName> = { params?: Record<string, string>; body?: BodyOf<Routes[N]>; query?: QueryOf<Routes[N]> };

/** Longer than the server ever takes to try a login on a switch, which is half a minute. */
const PATIENCE = 60_000;
/** Whole sites and photos can be big, and the Wi-Fi beside a rack can be slow. */
const PATIENCE_FOR_FILES = 15 * 60_000;
/** A change that gets no answer is sent again, so the first wait can be short. A big one gets the time that 5 KB a second needs. */
const patienceForChange = (size: number): number => 20_000 + Math.round(size / 5);
const FIRST_WAIT = 500;
const LONGEST_WAIT = 30_000;
/** How long a page nobody can see keeps its connection. A browser allows only six to one server, and every tab shares them. */
const KEEPS_FOR = 5000;

const offline = (): BackendError => new BackendError('offline', 'Farend isn’t answering. Check that it is still running.');
const notFarend = (kind: string): BackendError => new BackendError(kind, 'Something other than Farend answered. Check the address in your browser, and that you are on the right network.');

/** Sends one request and hands back the reply once it fits `shape`. Anything else becomes a BackendError with words for people. */
async function send<T>(url: string, shape: z.ZodType<T>, init: RequestInit, patience = PATIENCE): Promise<T> {
  let reply: Response;
  let text: string;
  try {
    reply = await fetch(url, { ...init, headers: { ...init.headers, 'x-farend': '1' }, credentials: 'same-origin', signal: AbortSignal.timeout(patience) });
    text = await reply.text();
  } catch {
    throw offline(); // never reached, cut off halfway, or too slow
  }
  const said = parse(text);
  if (!reply.ok) {
    const problem = Problem.safeParse(said);
    if (problem.success) throw BackendError.from(problem.data);
    throw reply.status >= 500 ? offline() : notFarend('unexpected'); // a proxy answers with 502 or so when Farend is down
  }
  if (said === undefined) throw notFarend('not-farend'); // such as the sign-in page of a guest Wi-Fi
  const read = shape.safeParse(said);
  if (read.success) return read.data;
  throw new BackendError('unexpected', `Farend sent something this page doesn’t understand (${read.error.issues[0].path.join('.') || 'the whole reply'}). It may have been updated since you opened this page, so reload the page and try again.`);
}

function parse(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}

const asker = (base: string) => <N extends RouteName>(name: N, { params, body, query }: Asking<N> = {}, patience?: number): Promise<ReplyOf<Routes[N]>> => {
  const { method, path, reply } = routes[name];
  const given = Object.entries(query ?? {}).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]);
  const search = given.length ? `?${new URLSearchParams(given)}` : '';
  return send(`${base}${pathTo({ path }, params)}${search}`, reply as z.ZodType<ReplyOf<Routes[N]>>, {
    method, ...(body == null ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
  }, patience);
};

/**
 * Listens for live updates until the returned function is called. A dropped connection is tried again, soon at first and then
 * less and less often, and at once when the computer wakes up or gets its network back. A page out of sight lets go of its
 * connection, and picks it up again when someone looks at it.
 */
function listenTo(url: string, onEvent: (e: SiteEvent) => void, onLink?: (up: boolean) => void): () => void {
  let source: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let leaving: ReturnType<typeof setTimeout> | undefined;
  let wait = FIRST_WAIT;
  let isUp: boolean | null = null;
  const link = (up: boolean): void => { if (up !== isUp) { isUp = up; onLink?.(up); } };
  const connect = (): void => {
    clearTimeout(timer);
    timer = undefined;
    const mine = new EventSource(url);
    source = mine;
    mine.onopen = () => { wait = FIRST_WAIT; link(true); };
    mine.onmessage = ({ data }) => {
      const event = SiteEvent.safeParse(parse(String(data)));
      if (event.success) onEvent(event.data); // one we can't read leaves a gap in the versions, which the page notices
    };
    mine.onerror = () => {
      mine.close(); // left alone, it would retry at its own pace, or never after a refusal
      if (source !== mine) return;
      timer = setTimeout(connect, wait * (0.85 + Math.random() * 0.3)); // so that every open page doesn't come back in the same instant
      wait = Math.min(wait * 2, LONGEST_WAIT);
      link(false);
    };
  };
  const letGo = (): void => {
    clearTimeout(timer);
    timer = undefined;
    source?.close();
    source = null;
  };
  const isSeen = (): boolean => document.visibilityState === 'visible';
  const hurry = (): void => { if (isSeen() && (timer || !source)) connect(); };
  const onSight = (): void => {
    clearTimeout(leaving);
    if (isSeen()) hurry();
    else leaving = setTimeout(() => { letGo(); link(false); }, KEEPS_FOR);
  };
  const inBrowser = typeof document !== 'undefined';
  if (inBrowser) { addEventListener('online', hurry); document.addEventListener('visibilitychange', onSight); }
  connect();
  return () => {
    clearTimeout(leaving);
    letGo();
    if (inBrowser) { removeEventListener('online', hurry); document.removeEventListener('visibilitychange', onSight); }
  };
}

/** `base` is only needed when the page didn't come from the server it talks to, such as in a test. */
export function createHttpBackend(base = ''): Backend {
  const ask = asker(base);
  const done = async (work: Promise<unknown>): Promise<void> => { await work; };
  return {
    mode: 'server',

    state: () => ask('state'),
    setup: (body) => ask('setup', { body }),
    signIn: (email, password) => ask('signIn', { body: { email, password } }),
    signOut: () => done(ask('signOut')),
    changePassword: (current, next) => done(ask('changePassword', { body: { current, next } })),
    saveSettings: (body) => ask('saveSettings', { body }),

    people: () => ask('people'),
    addPerson: (body) => ask('addPerson', { body }),
    updatePerson: (id, body) => ask('updatePerson', { params: { id }, body }),
    removePerson: (id) => done(ask('removePerson', { params: { id } })),

    sites: () => ask('sites'),
    addSite: (body) => ask('addSite', { body }),
    importSite: (body) => ask('importSite', { body }, PATIENCE_FOR_FILES),
    exportSite: (id) => send(base + special.exportSite(id), SiteFile, {}, PATIENCE_FOR_FILES),
    removeSite: (id) => done(ask('removeSite', { params: { id } })),
    site: (id) => ask('site', { params: { id } }),
    change: (id, ops, name = newId('c')) => {
      const { method, reply } = routes.changeSite;
      const body = JSON.stringify({ ops, from: name });
      // A small one still gets there when the page is closed. Browsers don't promise that for more than 64 KB.
      return send(base + pathTo(routes.changeSite, { id }), reply, { method, body, headers: { 'content-type': 'application/json' }, keepalive: body.length < 20_000 }, patienceForChange(body.length));
    },
    activity: (id, before) => ask('activity', { params: { id }, query: { before } }),
    pastChange: (id, entry) => ask('pastChange', { params: { id, entry: String(entry) } }),
    listen: (id, onEvent, onLink) => listenTo(base + special.events(id), onEvent, onLink),

    networks: () => ask('networks'),
    startScan: (id, body) => ask('startScan', { params: { id }, body }),
    stopScan: (id) => done(ask('stopScan', { params: { id } })),
    hideHost: (id, key, hidden) => done(ask('hideHost', { params: { id, key }, body: { hidden } })),
    forgetHost: (id, key) => done(ask('forgetHost', { params: { id, key } })),
    dismiss: (id, suggestionId, dismissed) => done(ask('dismiss', { params: { id }, body: { id: suggestionId, dismissed } })),
    setWatch: (id, body) => done(ask('setWatch', { params: { id }, body })),

    addPhoto: (id, { file, ...about }) => {
      const body = new FormData();
      body.append('meta', JSON.stringify(about)); // first, so the server knows what the picture is before it arrives
      body.append('photo', file, 'photo');
      return send(base + special.addPhoto(id), Photo, { method: 'POST', body }, PATIENCE_FOR_FILES);
    },
    photoUrl: (id, photoId) => base + special.photo(id, photoId),
    setShare: (id, body) => ask('setShare', { params: { id }, body }),

    credentials: () => ask('credentials'),
    addCredential: (body) => ask('addCredential', { body }),
    removeCredential: (id) => done(ask('removeCredential', { params: { id } })),
    testCredential: (id, address, afresh = false) => ask('testCredential', { params: { id }, body: { address, afresh } }),

    probes: (id) => ask('probes', { params: { id } }),
    addProbe: (id, name) => ask('addProbe', { params: { id }, body: { name } }),
    removeProbe: (id, probeId) => done(ask('removeProbe', { params: { id, probeId } })),

    equipment: () => ask('equipment'),
    saveEquipment: (body) => ask('saveEquipment', { params: { id: body.id }, body }),
    removeEquipment: (id) => done(ask('removeEquipment', { params: { id } })),

    search: (q) => ask('search', { query: { q: q.slice(0, 200) } }), // the server takes no more than that
  };
}

const NOBODY: AppState = { setupNeeded: false, setupCodeNeeded: false, user: null, version: '', addresses: [], settings: { publicUrl: '' } };

/** The view-only page behind a QR code. `token` is the last part of its address. */
export function createSharedBackend(token: string, base = ''): Backend {
  const ask = asker(base);
  const no = (): Promise<never> => Promise.reject(new BackendError('not-allowed', 'This page is for looking only.'));
  return {
    mode: 'shared',
    state: async () => structuredClone(NOBODY),
    site: async () => ({ ...await ask('shared', { params: { token } }), share: { on: true, made: true, url: '', details: false, views: 0 } }),
    photoUrl: (_id, photoId) => base + special.sharedPhoto(token, photoId),
    listen: () => () => {},

    setup: no, signIn: no, signOut: no, changePassword: no, saveSettings: no,
    people: no, addPerson: no, updatePerson: no, removePerson: no,
    sites: no, addSite: no, importSite: no, exportSite: no, removeSite: no, change: no, activity: no, pastChange: no,
    networks: no, startScan: no, stopScan: no, hideHost: no, forgetHost: no, dismiss: no, setWatch: no,
    addPhoto: no, setShare: no, credentials: no, addCredential: no, removeCredential: no, testCredential: no,
    probes: no, addProbe: no, removeProbe: no, equipment: no, saveEquipment: no, removeEquipment: no, search: no,
  };
}
