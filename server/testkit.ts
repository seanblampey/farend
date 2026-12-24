// For tests only: a whole Farend on a folder of its own, with a pretend scanner, a clock the test can move, and people to act as.
// Nothing here touches a network. Requests are handed straight to the server unless a test asks for a real 127.0.0.1 address.
import type { FastifyInstance } from 'fastify';
import { mkdtempSync, rmSync } from 'node:fs';
import { get, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ScanOptions } from '../discovery/index.ts';
import type { Look, Place } from '../discovery/place.ts';
import { nowIso } from '../shared/make.ts';
import { pathTo, routes, special, type RouteName } from '../shared/routes.ts';
import { STAGES, type Host, type NetworkChoice, type Op, type Role, type ScanReport, type Site, type SiteEvent, type Stage, type User } from '../shared/schema.ts';
import { createApp, type AppOptions } from './app.ts';

export type Answer = { status: number; body: any; headers: Record<string, string | string[] | undefined>; text: string };
type Extra = { body?: unknown; query?: Record<string, string>; headers?: Record<string, string | undefined>; from?: string };

export const PASSWORD = 'correct horse battery';
export const HERE = 'localhost:4870';

/** Someone using Farend from one browser, or nobody in particular until they sign in. */
export type Client = {
  cookie: string;
  user: User | null;
  /** Calls an address from shared/routes.ts by name. */
  call: (name: RouteName, params?: Record<string, string>, extra?: Extra) => Promise<Answer>;
  /** Calls any address. */
  send: (method: string, url: string, extra?: Extra) => Promise<Answer>;
};

/** The pretend scanner. Each scan waits until the test finishes it, unless `answer` is set. */
export type FakeScanner = {
  runs: { options: ScanOptions; finish: (r?: Partial<ScanReport>) => void; fail: (e: unknown) => void }[];
  /** What every scan comes back with straight away. */
  answer: ((o: ScanOptions) => ScanReport | Promise<ScanReport>) | null;
  /** Ignores being told to stop. */
  deaf: boolean;
  networks: NetworkChoice[];
  /** What a glance round says about where this computer is, when there is something to go by. */
  place: (last: Look) => Place;
  /** What there was to go by, each time. */
  glances: Look[];
  tried: { credential: unknown; address: string; signal: AbortSignal | undefined }[];
  test: (credential: unknown, address: string) => Promise<{ ok: boolean; message: string }>;
};

export type Kit = {
  app: FastifyInstance;
  dir: string;
  clock: { now: number; pass: (ms: number) => void };
  scanner: FakeScanner;
  /** Everything Farend logged. */
  logs: string[];
  /** Every reply sent so far, as text, for checking that nothing private slipped out. */
  said: string[];
  /** A browser nobody has signed in with. */
  stranger: () => Client;
  /** Signs in on a new browser. */
  signIn: (email: string, password?: string) => Promise<Client>;
  admin: Client;
  editor: Client;
  viewer: Client;
  /** Stops Farend and starts it again on the same folder. People stay signed in. */
  restart: () => Promise<void>;
  close: () => Promise<void>;
};

export const HOUR = 60 * 60_000;
export const DAY = 24 * HOUR;

export async function startKit(options: Partial<AppOptions> & { people?: boolean } = {}): Promise<Kit> {
  const { people = true, ...rest } = options;
  const dir = rest.dataDir ?? mkdtempSync(join(tmpdir(), 'farend-'));
  const clock = { now: Date.now(), pass: (ms: number) => { clock.now += ms; } };
  const logs: string[] = [];
  const said: string[] = [];
  const scanner = fakeScanner();
  const open = (): Promise<FastifyInstance> => createApp({
    passwordCost: { N: 2, r: 1, p: 1 }, adapters: () => ({}), webRoot: join(dir, 'no-website'), probeFile: join(dir, 'no-helper.mjs'),
    now: () => clock.now, log: (line) => logs.push(line),
    scanner: { runScan: scanner.runScan, listNetworks: async () => scanner.networks, placeNow: async (last) => { if (!last) return 'unsure'; scanner.glances.push(last); return scanner.place(last); }, testCredential: async (credential, address, signal) => { scanner.tried.push({ credential, address, signal }); return scanner.test(credential, address); } },
    ...rest, dataDir: dir,
  });

  const kit = {
    dir, clock, logs, said, scanner, app: await open(),
    stranger: () => client(kit, ''),
    signIn: async (email: string, password = PASSWORD) => {
      const c = client(kit, '');
      const r = await c.call('signIn', {}, { body: { email, password } });
      if (r.status !== 200) throw new Error(`${email} could not sign in: ${r.text}`);
      return c;
    },
    restart: async () => { await kit.app.close(); kit.app = await open(); },
    close: async () => { await kit.app.close(); rmSync(dir, { recursive: true, force: true }); },
  } as unknown as Kit;
  if (!people) return kit;

  const first = kit.stranger();
  const made = await first.call('setup', {}, { body: { name: 'Ada Admin', email: 'ada@example.com', password: PASSWORD, code: kit.app.farend.setupCode() } });
  if (made.status !== 200) throw new Error(`Setting up failed: ${made.text} ${logs.join('\n')}`);
  kit.admin = first;
  for (const [name, role] of [['Eddie Editor', 'editor'], ['Vera Viewer', 'viewer']] as [string, Role][]) {
    const email = `${name.split(' ')[0].toLowerCase()}@example.com`;
    await first.call('addPerson', {}, { body: { name, email, password: PASSWORD, role } });
    kit[role] = await kit.signIn(email);
  }
  return kit;
}

function client(kit: Kit, cookie: string): Client {
  const c: Client = {
    cookie, user: null,
    call: (name, params = {}, extra = {}) => c.send(routes[name].method, pathTo(routes[name], params), extra),
    send: async (method, url, { body, query, headers = {}, from = '127.0.0.1' } = {}) => {
      const all = Object.fromEntries(Object.entries({ host: HERE, 'x-farend': '1', cookie: c.cookie || undefined, ...headers }).filter(([, v]) => v !== undefined));
      const r = await kit.app.inject({ method: method as 'GET', url, query, headers: all, remoteAddress: from, ...(body === undefined ? {} : { payload: body as object }) });
      const set = [r.headers['set-cookie'] ?? []].flat()[0];
      if (set) c.cookie = set.split(';')[0].replace(/=$/, '') === 'farend_session' ? '' : set.split(';')[0];
      kit.said.push(`${JSON.stringify(r.headers)}\n${r.body}`);
      const isJson = String(r.headers['content-type']).startsWith('application/json');
      const answer = { status: r.statusCode, body: isJson && r.body ? JSON.parse(r.body) : null, headers: r.headers as Answer['headers'], text: r.body };
      if (r.statusCode === 200 && (url === routes.signIn.path || url === routes.setup.path)) c.user = answer.body;
      return answer;
    },
  };
  return c;
}

/** One browser, for a Farend that runs as a program of its own. */
export function browser() {
  let cookie = '';
  const ask = async (url: string, method = 'GET', body?: object): Promise<any> => {
    const isForm = body instanceof FormData;
    const type: Record<string, string> = body && !isForm ? { 'content-type': 'application/json' } : {};
    const r = await fetch(url, { method, headers: { 'x-farend': '1', cookie, ...type }, body: isForm ? body : body && JSON.stringify(body) });
    cookie = r.headers.getSetCookie()[0]?.split(';')[0] ?? cookie;
    const answer = r.headers.get('content-type')?.startsWith('application/json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(answer)}`);
    return answer;
  };
  return ask;
}

export const stages = (state: Stage['state'] = 'done'): Stage[] => STAGES.map((id) => ({ id, state, progress: state === 'done' ? 1 : 0, note: '' }));

export function report(p: Partial<ScanReport> = {}): ScanReport {
  return { id: 'scan_x', startedAt: new Date(Date.now() - 1000).toISOString(), finishedAt: nowIso(), vantage: { machine: 'office-pc', networks: [], targets: ['10.20.0.0/24'] }, stages: stages(), hosts: [], switches: [], links: [], advice: [], ...p };
}

export function host(n: number, p: Partial<Host> = {}): Host {
  const hex = n.toString(16).padStart(2, '0');
  const at = nowIso();
  return {
    key: `00005e0053${hex}`, mac: `00:00:5e:00:53:${hex}`, ips: [`10.20.0.${n}`], name: `thing-${n}`, names: [], maker: '', model: '', system: '', kind: 'other', confidence: 0.5,
    because: [], services: [], link: '', online: true, rtt: 1, privateMac: false, wifiVia: '', firstSeen: at, lastSeen: at, ...p,
  };
}

export const ASK = { targets: ['10.20.0.0/24'], speed: 'normal', services: true, credentialIds: [] as string[] };

function fakeScanner(): FakeScanner & { runScan: (o: ScanOptions) => Promise<ScanReport> } {
  const s: FakeScanner & { runScan: (o: ScanOptions) => Promise<ScanReport> } = {
    runs: [], answer: null, deaf: false, networks: [], place: () => 'unsure', glances: [], tried: [], test: async () => ({ ok: true, message: 'It answered.' }),
    runScan: (o) => {
      const { promise, resolve, reject } = Promise.withResolvers<ScanReport>();
      s.runs.push({ options: o, finish: (r) => resolve(report(r)), fail: reject });
      o.signal?.addEventListener('abort', () => { if (!s.deaf) reject(new DOMException('Stopped', 'AbortError')); });
      if (s.answer) Promise.resolve(s.answer(o)).then(resolve, reject);
      return promise;
    },
  };
  return s;
}

/** Adds a site and returns it. */
export async function addSite(kit: Kit, name = 'Saltbush Brewing', starter = 'blank'): Promise<Site> {
  const r = await kit.editor.call('addSite', {}, { body: { name, code: 'SBC', address: '1 Example Street', starter } });
  if (r.status !== 200) throw new Error(r.text);
  return r.body;
}

export const change = (who: Client, siteId: string, ops: Op[], from = 'tab-1'): Promise<Answer> => who.call('changeSite', { id: siteId }, { body: { ops, from } });
export const read = async (who: Client, siteId: string): Promise<Answer['body']> => (await who.call('site', { id: siteId })).body;

/** `body` is only the start of what arrived, which is all of it for a refusal. */
export type Listener = { status: number; headers: IncomingHttpHeaders; body: () => string; events: SiteEvent[]; isOpen: () => boolean; close: () => void; pause: () => void; resume: () => void };

/** Opens a site's live updates over a real connection on 127.0.0.1, as a page would. */
export async function listen(kit: Kit, who: Client, siteId: string, headers: Record<string, string> = {}): Promise<Listener> {
  if (!kit.app.server.listening) await kit.app.listen({ host: '127.0.0.1', port: 0 });
  const { port } = kit.app.server.address() as AddressInfo;
  const { promise, resolve, reject } = Promise.withResolvers<Listener>();
  const asked = get({ host: '127.0.0.1', port, path: special.events(siteId), headers: { cookie: who.cookie, ...headers }, agent: false }, (res) => {
    let start = '';
    let open = true;
    const events: SiteEvent[] = [];
    let waiting: string[] = [];
    res.setEncoding('utf8').on('data', (more: string) => {
      if (start.length < 5000) start += more;
      waiting.push(more);
      if (!more.includes('\n\n') && !more.startsWith('\n')) return; // still in the middle of a long message
      const messages = waiting.join('').split('\n\n');
      waiting = [messages.pop() ?? ''];
      for (const m of messages) if (m.startsWith('data: ')) events.push(JSON.parse(m.slice(6)));
    });
    for (const over of ['close', 'error']) res.on(over, () => { open = false; });
    resolve({ status: res.statusCode ?? 0, headers: res.headers, body: () => start, events, isOpen: () => open, close: () => asked.destroy(), pause: () => res.pause(), resume: () => res.resume() });
  });
  asked.on('error', reject);
  return promise;
}

/** Waits for something to become true, checking often. */
export async function until(what: () => unknown, ms = 3000): Promise<void> {
  const stop = Date.now() + ms;
  while (!await what()) {
    if (Date.now() > stop) throw new Error('Waited too long');
    await new Promise((r) => setTimeout(r, 5));
  }
}
