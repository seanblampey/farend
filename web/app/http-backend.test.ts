import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Worker } from 'node:worker_threads';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_SITE_ID, demoSite } from '../../shared/demo/site.ts';
import { emptyLive, newId } from '../../shared/make.ts';
import { PhotoUpload, routes, special, type BodyOf, type QueryOf, type Route, type RouteName } from '../../shared/routes.ts';
import { AppState, type NewCredential, type Op, type SiteEvent } from '../../shared/schema.ts';
import { BackendError, type Backend } from './backend.ts';
import { createDemoBackend } from './demo-backend.ts';
import { createHttpBackend, createSharedBackend } from './http-backend.ts';

const id = DEMO_SITE_ID;
const closing: (() => void)[] = [];
afterEach(() => { vi.restoreAllMocks(); for (const close of closing.splice(0)) close(); });
const refused = async (work: Promise<unknown>): Promise<BackendError> => { try { await work; } catch (e) { expect(e).toBeInstanceOf(BackendError); return e as BackendError; } throw new Error('That should have been refused'); };

type Seen = { method: string; path: string; headers: IncomingHttpHeaders; body: Buffer };
/** A real web server on this computer, for as long as one test lasts. */
async function serve(handle: (seen: Seen, res: ServerResponse, req: IncomingMessage) => void) {
  const seen: Seen[] = [];
  const server = createServer(async (req, res) => {
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part as Buffer);
    const one = { method: req.method ?? '', path: req.url ?? '', headers: req.headers, body: Buffer.concat(parts) };
    seen.push(one);
    handle(one, res, req);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const close = (): void => { server.closeAllConnections(); server.close(); };
  closing.push(close);
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, close };
}
const json = (res: ServerResponse, status: number, body: unknown): void => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };

type Routes = typeof routes;
type Doors = { [K in RouteName]?: (a: { p: Record<string, string>; b: BodyOf<Routes[K]>; q: QueryOf<Routes[K]> }) => unknown };
/** Answers through the sample site, checking everything on the way in and out against the list both sides share. */
async function serveSample() {
  const demo = createDemoBackend({ reducedMotion: true });
  const used = new Set<RouteName>();
  const ok = async (work: Promise<unknown>) => { await work; return { ok: true }; };
  const doors: Doors = {
    state: () => demo.state(), setup: ({ b }) => demo.setup(b), signIn: ({ b }) => demo.signIn(b.email, b.password), signOut: () => ok(demo.signOut()),
    changePassword: ({ b }) => ok(demo.changePassword(b.current, b.next)), saveSettings: ({ b }) => demo.saveSettings(b),
    people: () => demo.people(), addPerson: ({ b }) => demo.addPerson(b), updatePerson: ({ p, b }) => demo.updatePerson(p.id, b), removePerson: ({ p }) => ok(demo.removePerson(p.id)),
    sites: () => demo.sites(), addSite: ({ b }) => demo.addSite(b), importSite: ({ b }) => demo.importSite(b), site: ({ p }) => demo.site(p.id), removeSite: ({ p }) => ok(demo.removeSite(p.id)),
    changeSite: ({ p, b }) => demo.change(p.id, b.ops, b.from), activity: ({ p, q }) => demo.activity(p.id, q.before), pastChange: ({ p }) => demo.pastChange(p.id, Number(p.entry)),
    networks: () => demo.networks(), startScan: ({ p, b }) => demo.startScan(p.id, b), stopScan: ({ p }) => ok(demo.stopScan(p.id)),
    hideHost: ({ p, b }) => ok(demo.hideHost(p.id, p.key, b.hidden)), forgetHost: ({ p }) => ok(demo.forgetHost(p.id, p.key)), dismiss: ({ p, b }) => ok(demo.dismiss(p.id, b.id, b.dismissed)), setWatch: ({ p, b }) => ok(demo.setWatch(p.id, b)),
    setShare: ({ p, b }) => demo.setShare(p.id, b), shared: async ({ p }) => { const { site, live } = await demo.site(p.token); return { site, live }; },
    credentials: () => demo.credentials(), addCredential: ({ b }) => demo.addCredential(b), removeCredential: ({ p }) => ok(demo.removeCredential(p.id)), testCredential: ({ p, b }) => demo.testCredential(p.id, b.address),
    probes: ({ p }) => demo.probes(p.id), addProbe: ({ p, b }) => demo.addProbe(p.id, b.name), removeProbe: ({ p }) => ok(demo.removeProbe(p.id, p.probeId)),
    equipment: () => demo.equipment(), saveEquipment: ({ b }) => demo.saveEquipment(b), removeEquipment: ({ p }) => ok(demo.removeEquipment(p.id)), search: ({ q }) => demo.search(q.q),
  };
  const answer = async ({ method, path, headers, body }: Seen): Promise<unknown> => {
    const url = new URL(path, 'http://127.0.0.1');
    if (method === 'GET' && url.pathname === special.exportSite(id)) return demo.exportSite(id);
    if (method === 'POST' && url.pathname === special.addPhoto(id)) {
      const form = await new Response(new Uint8Array(body), { headers: { 'content-type': headers['content-type'] ?? '' } }).formData();
      expect([...form.keys()]).toEqual(['meta', 'photo']);
      return demo.addPhoto(id, { ...PhotoUpload.parse(JSON.parse(String(form.get('meta')))), file: form.get('photo') as File });
    }
    for (const [name, r] of Object.entries(routes) as [RouteName, Route<unknown, unknown, unknown>][]) {
      const hit = r.method === method && new RegExp(`^${r.path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`).exec(url.pathname);
      if (!hit) continue;
      used.add(name);
      if (r.body) expect(headers['content-type'], name).toBe('application/json');
      else expect([headers['content-type'], body.length], name).toEqual([undefined, 0]); // a server may refuse an empty body that claims to be JSON
      const p = Object.fromEntries(Object.entries(hit.groups ?? {}).map(([k, v]) => [k, decodeURIComponent(v)]));
      const reply = await (doors[name] as (a: unknown) => unknown)({ p, b: r.body?.parse(JSON.parse(body.toString())), q: r.query?.parse(Object.fromEntries(url.searchParams)) });
      return r.reply.parse(reply);
    }
    throw new Error(`Nothing answers ${method} ${path}`);
  };
  const server = await serve((seen, res) => {
    answer(seen).then((reply) => json(res, 200, reply), (e: unknown) => (e instanceof BackendError
      ? json(res, 409, { error: e.kind, message: e.message, ...(e.index < 0 ? {} : { index: e.index }) })
      : json(res, 400, { error: 'test-fault', message: e instanceof Error ? e.message : String(e) })));
  });
  return { demo, used, ...server, http: createHttpBackend(server.base) };
}

const rename = (name: string): Op[] => [{ op: 'device.update', id: 'till-1', patch: { name } }];

describe('talking to a Farend server', () => {
  it('reaches everything the website needs, and gets back what the server said', async () => {
    const { demo, used, seen, http } = await serveSample();
    expect(http.mode).toBe('server');
    expect(await http.state()).toEqual(await demo.state());
    expect(await http.signIn('a@example.com', 'x')).toEqual((await demo.state()).user);
    expect(await http.signOut()).toBeUndefined();
    expect(await refused(http.setup({ name: 'A', email: 'a@example.com', password: 'long enough', code: 'ABCD' }))).toMatchObject({ kind: 'already-set-up' });
    expect(await refused(http.changePassword('old', 'long enough'))).toMatchObject({ kind: 'not-allowed' });
    expect(await http.saveSettings({ publicUrl: 'https://farend.example' })).toEqual({ publicUrl: 'https://farend.example' });

    const robin = await http.addPerson({ name: 'Robin', email: 'robin@example.com', password: 'long enough', role: 'viewer' });
    expect(await http.updatePerson(robin.id, { role: 'editor' })).toEqual({ ...robin, role: 'editor' });
    expect(await http.people()).toEqual(await demo.people());
    expect(await http.removePerson(robin.id)).toBeUndefined();

    const shop = await http.addSite({ name: 'Shop', code: 'SH', address: '', starter: 'home' });
    expect(await http.site(shop.id)).toEqual(await demo.site(shop.id));
    expect(await http.sites()).toEqual(await demo.sites());
    expect(await http.removeSite(shop.id)).toBeUndefined();
    const before = (await demo.site(id)).site.version;
    expect(await http.change(id, rename('Till one'))).toEqual({ version: before + 1 });
    const history = await http.activity(id);
    expect(history).toEqual(await demo.activity(id));
    expect(await http.activity(id, history[0].id)).toEqual(history.slice(1));
    expect(await http.pastChange(id, history[0].id)).toEqual(await demo.pastChange(id, history[0].id));

    expect(await http.networks()).toEqual(await demo.networks());
    const request = { targets: ['10.20.0.0/24'], speed: 'normal' as const, services: true, credentialIds: [] };
    expect((await http.startScan(id, request)).scanId).toMatch(/^scan_/);
    expect(await http.stopScan(id)).toBeUndefined();
    expect(await http.setWatch(id, { on: false, every: 30, request })).toBeUndefined();
    expect(await http.dismiss(id, 'quiet/till 1', true)).toBeUndefined();
    expect((await demo.site(id)).live).toMatchObject({ watch: { every: 30, request }, dismissed: expect.arrayContaining(['quiet/till 1']) });
    const { key } = (await demo.site(id)).live.hosts[0];
    expect(await http.hideHost(id, key, true)).toBeUndefined();
    expect((await demo.site(id)).live.hidden).toContain(key);
    expect(await http.forgetHost(id, key)).toBeUndefined();
    expect((await demo.site(id)).live.hosts.some((h) => h.key === key)).toBe(false);
    expect(await http.setShare(id, { on: true, details: false, fresh: false })).toEqual((await demo.site(id)).share);

    const login: NewCredential = { type: 'snmp-community', name: 'Switches', community: 'example' };
    const saved = await http.addCredential(login);
    expect(await http.credentials()).toEqual([saved]);
    expect(await http.testCredential(saved.id, '10.20.0.2')).toEqual(await demo.testCredential(saved.id, '10.20.0.2'));
    expect(await http.removeCredential(saved.id)).toBeUndefined();
    const { probe, token } = await http.addProbe(id, 'Shed');
    expect(token).toBeTruthy();
    expect(await http.probes(id)).toEqual([probe]);
    expect(await http.removeProbe(id, probe.id)).toBeUndefined();
    const till = { ...demoSite().templates['gen-till'], id: 'my-till' };
    expect(await http.saveEquipment(till)).toEqual({ ...till, custom: true });
    expect(await http.equipment()).toEqual([{ ...till, custom: true }]);
    expect(await http.removeEquipment('my-till')).toBeUndefined();
    expect(await http.search('till & co, 10.20.0.131?')).toEqual(await demo.search('till & co, 10.20.0.131?'));

    const file = await http.exportSite(id);
    expect({ ...file, exportedAt: '' }).toEqual({ ...(await demo.exportSite(id)), exportedAt: '' });
    expect((await http.importSite(file)).name).toBe('Saltbush Brewing');

    // Nothing on the shared list was left out, apart from the two that are not for signed-in pages.
    expect((Object.keys(routes) as RouteName[]).filter((r) => !used.has(r))).toEqual(['shared', 'probeReport']);
    expect(seen.filter((s) => s.headers['x-farend'] !== '1')).toEqual([]);
  });
  it('sends each change under a name of its own, and cookies only to its own server', async () => {
    const fetching = vi.spyOn(globalThis, 'fetch');
    const { seen, http } = await serveSample();
    await http.change(id, rename('One'));
    await http.change(id, rename('Two'), 'c_again');
    await http.change(id, rename('Three'));
    const from = seen.map((s) => (JSON.parse(s.body.toString()) as { from: string }).from);
    expect(from[0]).toMatch(/^.{8,40}$/);
    expect(from[1]).toBe('c_again');
    expect(from[2]).not.toBe(from[0]);
    expect(fetching.mock.calls.map(([, init]) => init?.credentials)).toEqual(['same-origin', 'same-origin', 'same-origin']);
  });
  it('lets a small change finish when the page closes, and gives a big one longer to get there', async () => {
    const fetching = vi.spyOn(globalThis, 'fetch');
    const patience = vi.spyOn(AbortSignal, 'timeout');
    const { http } = await serveSample();
    await http.change(id, rename('One'));
    await http.change(id, Array.from({ length: 2000 }, (_, i) => rename(`Till ${i}`)[0]));
    expect(fetching.mock.calls.map(([, init]) => init?.keepalive)).toEqual([true, false]); // browsers turn down more than 64 KB of these
    const [small, big] = patience.mock.calls.map(([ms]) => ms / 1000);
    expect(small).toBeCloseTo(20, 0);
    expect(big).toBeGreaterThan(40);
  });
  it('still finds something when a whole paragraph is pasted into the search box', async () => {
    const { demo, http } = await serveSample();
    const pasted = `Taproom access point ${'and then some more words '.repeat(20)}`;
    expect((await demo.search(pasted)).length).toBeGreaterThan(0);
    expect(await http.search(pasted)).toEqual(await demo.search(pasted));
  });
  it('sends a photo with its details, and knows where to find it afterwards', async () => {
    const { base, seen, demo, http } = await serveSample();
    const file = new Blob([new Uint8Array([9, 8, 7, 255, 0])], { type: 'image/png' });
    const photo = await http.addPhoto(id, { on: { type: 'port', deviceId: 'core', portId: 'lan-1' }, caption: 'Behind “the” rack', width: 640, height: 480, file });
    expect((await demo.site(id)).site.photos).toEqual([photo]);
    expect(photo).toMatchObject({ caption: 'Behind “the” rack', width: 640, height: 480 });
    expect((await demo.exportSite(id)).photos[photo.id]).toBe('data:image/png;base64,CQgH/wA=');
    expect(seen.at(-1)?.headers['x-farend']).toBe('1');
    expect(http.photoUrl(id, photo.id)).toBe(`${base}/api/sites/${id}/photos/${photo.id}`);
    expect(createHttpBackend().photoUrl('s', 'p')).toBe('/api/sites/s/photos/p'); // the same server the page came from
  });
});

describe('when something goes wrong', () => {
  it('passes on what the server says, word for word', async () => {
    const { http } = await serveSample();
    const busy: Op[] = [...rename('Fine'), { op: 'device.remove', id: 'nobody' }];
    expect(await refused(http.change(id, busy))).toMatchObject({ kind: 'missing', index: 1, message: 'That device is no longer there. Someone may have removed it.' });
    expect(await refused(http.site('elsewhere'))).toMatchObject({ kind: 'not-found', index: -1, message: 'That site isn’t here. It may have been removed.' });
  });
  it('says so when Farend isn’t answering', async () => {
    const words = { kind: 'offline', message: 'Farend isn’t answering. Check that it is still running.' };
    const { base, close } = await serve((_, res) => res.end());
    close();
    expect(await refused(createHttpBackend(base).sites())).toMatchObject(words);
    // Something in between answers for it, or it stops halfway through.
    const proxy = await serve((_, res) => { res.writeHead(502, { 'content-type': 'text/html' }); res.end('<h1>Bad gateway</h1>'); });
    expect(await refused(createHttpBackend(proxy.base).sites())).toMatchObject(words);
    const cut = await serve((_, res) => { res.writeHead(200, { 'content-type': 'application/json', 'content-length': 100 }); res.write('[{'); setTimeout(() => res.destroy(), 20); });
    expect(await refused(createHttpBackend(cut.base).sites())).toMatchObject(words);
  });
  it('gives up on a server that never replies', async () => {
    const wait = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => { const c = new AbortController(); setTimeout(() => c.abort(new DOMException('Too slow', 'TimeoutError')), 60); return c.signal; });
    const { base } = await serve(() => {});
    expect(await refused(createHttpBackend(base).sites())).toMatchObject({ kind: 'offline' });
    expect(wait.mock.calls[0][0]).toBeGreaterThanOrEqual(35_000); // trying a login on a switch can take the server 30 seconds
  });
  it('explains a reply it can’t use instead of breaking later', async () => {
    const reply = async (type: string, body: string, status = 200) => createHttpBackend((await serve((_, res) => { res.writeHead(status, { 'content-type': type }); res.end(body); })).base);
    const [person] = [{ id: 'u1', name: 'Robin', email: 'r@example.com', role: 'owner', createdAt: '2026-12-01T00:00:00.000Z', lastSeenAt: null }];
    const odd = await refused((await reply('application/json', JSON.stringify([person]))).people());
    expect(odd).toMatchObject({ kind: 'unexpected', message: 'Farend sent something this page doesn’t understand (0.role). It may have been updated since you opened this page, so reload the page and try again.' });
    const message = 'Something other than Farend answered. Check the address in your browser, and that you are on the right network.';
    expect(await refused((await reply('text/html', '<h1>Welcome to the guest Wi-Fi</h1>')).people())).toMatchObject({ kind: 'not-farend', message });
    expect(await refused((await reply('text/html', 'Forbidden', 403)).people())).toMatchObject({ kind: 'unexpected', message });
  });
});

describe('live updates', () => {
  /** Listens from another thread, where Node's own EventSource can be switched on, and passes on what it hears. */
  function listenFrom(base: string) {
    const heard: { event?: SiteEvent; up?: boolean; at: number }[] = [];
    const worker = new Worker(`
      const { parentPort, workerData } = require('node:worker_threads');
      import(workerData.code).then(({ createHttpBackend }) => {
        const stop = createHttpBackend(workerData.base).listen(workerData.id, (event) => parentPort.postMessage({ event }), (up) => parentPort.postMessage({ up }));
        parentPort.on('message', () => { stop(); stop(); parentPort.postMessage({ stopped: true }); });
      });
    `, { eval: true, execArgv: ['--experimental-eventsource', '--no-warnings'], workerData: { base, id, code: new URL('./http-backend.ts', import.meta.url).href } });
    closing.push(() => { void worker.terminate(); });
    let stopped = false;
    worker.on('message', (m: { event?: SiteEvent; up?: boolean; stopped?: boolean }) => { if (m.stopped) stopped = true; else heard.push({ ...m, at: performance.now() }); });
    const until = (check: () => boolean, timeout = 10_000) => vi.waitFor(() => { if (!check()) throw new Error(`Heard only ${JSON.stringify(heard)}`); }, { timeout, interval: 20 });
    return { heard, links: () => heard.flatMap((h) => (h.up === undefined ? [] : [h.up])), events: () => heard.flatMap((h) => h.event ?? []), until, stop: async () => { worker.postMessage('stop'); await until(() => stopped); } };
  }
  const news = (text: string): string => `data: ${text}\n\n`;
  const live: SiteEvent = { type: 'live', live: emptyLive(id) };
  const ops: SiteEvent = { type: 'ops', ops: rename('Till one'), version: 2, who: 'Robin', from: newId('tab') };

  it('hears each update, and skips anything it can’t read', async () => {
    const pages: ServerResponse[] = [];
    const { base, seen } = await serve((_, res) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('retry: 3000\n\n: still here\n\n'); pages.push(res); });
    const page = listenFrom(base);
    await page.until(() => page.links().length === 1);
    expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual([`GET /api/sites/${id}/events`]);
    pages[0].write(news(JSON.stringify(ops)) + news('not json') + news('{"type":"weather"}') + news(JSON.stringify(live)));
    await page.until(() => page.events().length === 2);
    expect(page.events()).toEqual([ops, live]);
    expect(page.links()).toEqual([true]);
  });
  it('comes back by itself after the connection drops, waiting longer each time', async () => {
    let page: ServerResponse | null = null;
    let refusals = 0;
    const tries: number[] = [];
    const { base } = await serve((_, res) => {
      tries.push(performance.now());
      if (refusals > 0) { refusals--; res.writeHead(503).end(); return; }
      res.writeHead(200, { 'content-type': 'text/event-stream' }).write('retry: 10\n\n');
      page = res;
    });
    const listener = listenFrom(base);
    await listener.until(() => listener.links().length === 1);
    refusals = 2;
    const dropped = performance.now();
    (page as ServerResponse | null)?.destroy();
    await listener.until(() => listener.links().length === 3, 15_000);
    expect(listener.links()).toEqual([true, false, true]); // told once that it dropped, however many tries it took
    const waits = [tries[1] - dropped, tries[2] - tries[1], tries[3] - tries[2]];
    expect(waits[0]).toBeGreaterThan(300);
    expect(waits[1]).toBeGreaterThan(waits[0] * 1.1);
    expect(waits[2]).toBeGreaterThan(waits[1] * 1.1);
    (page as ServerResponse | null)?.write(news(JSON.stringify(live)));
    await listener.until(() => listener.events().length === 1);

    // After stopping, the connection closes and nothing tries again.
    const closed = once(page as unknown as ServerResponse, 'close');
    await listener.stop();
    await closed;
    const before = tries.length;
    await new Promise((r) => { setTimeout(r, 1200); });
    expect(tries.length).toBe(before);
    expect(listener.links()).toEqual([true, false, true]);
  });
});

describe('a page nobody is looking at', () => {
  type Pretend = { url: string; isOpen: boolean; onopen?: () => void; onerror?: () => void; onmessage?: (m: { data: string }) => void; close: () => void };
  /** A browser tab that can be put behind another one. */
  function tab() {
    const opened: Pretend[] = [];
    const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const desk = new EventTarget();
    vi.useFakeTimers();
    vi.stubGlobal('document', page);
    vi.stubGlobal('addEventListener', desk.addEventListener.bind(desk));
    vi.stubGlobal('removeEventListener', desk.removeEventListener.bind(desk));
    vi.stubGlobal('EventSource', class { isOpen = true; url: string; constructor(url: string) { this.url = url; opened.push(this as Pretend); } close() { this.isOpen = false; } });
    closing.push(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
    const links: boolean[] = [];
    const stop = createHttpBackend('http://farend').listen(id, () => {}, (up) => links.push(up));
    opened[0].onopen?.();
    const look = (at: 'visible' | 'hidden') => { page.visibilityState = at; page.dispatchEvent(new Event('visibilitychange')); };
    return { opened, links, stop, look, online: () => desk.dispatchEvent(new Event('online')) };
  }

  it('lets go of its connection, and picks it up as soon as someone comes back', () => {
    const { opened, links, look } = tab();
    look('hidden');
    vi.advanceTimersByTime(4000);
    expect(opened[0].isOpen).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(opened.map((o) => o.isOpen)).toEqual([false]);
    vi.advanceTimersByTime(3_600_000);
    expect(opened).toHaveLength(1); // no trying again while nobody is there
    look('visible');
    expect(opened.map((o) => o.isOpen)).toEqual([false, true]);
    opened[1].onopen?.();
    expect(links).toEqual([true, false, true]); // so the page knows to catch up
  });
  it('keeps it when they were only gone for a moment', () => {
    const { opened, links, look } = tab();
    look('hidden');
    vi.advanceTimersByTime(3000);
    look('visible');
    vi.advanceTimersByTime(60_000);
    expect(opened.map((o) => o.isOpen)).toEqual([true]);
    expect(links).toEqual([true]);
  });
  it('waits for someone to look before trying again, even when the network comes back', () => {
    const { opened, look, online } = tab();
    look('hidden');
    opened[0].onerror?.();
    vi.advanceTimersByTime(60_000);
    const tries = opened.length;
    online();
    expect(opened).toHaveLength(tries);
    look('visible');
    expect(opened).toHaveLength(tries + 1);
  });
  it('stays quiet once the page has moved on', () => {
    const { opened, stop, look, online } = tab();
    look('hidden');
    stop();
    vi.advanceTimersByTime(60_000);
    look('visible');
    online();
    expect(opened.map((o) => o.isOpen)).toEqual([false]);
  });
});

describe('the page behind a QR code', () => {
  it('shows the site and its photos without signing in', async () => {
    const { base, seen, demo } = await serveSample();
    const shared = createSharedBackend(id, base); // the sample server takes the site's id as its code
    expect(shared.mode).toBe('shared');
    expect(AppState.parse(await shared.state())).toMatchObject({ setupNeeded: false, user: null });
    expect(seen).toEqual([]); // nothing to ask: nobody is signed in here
    const { site, live } = await demo.site(id);
    expect(await shared.site('any')).toEqual({ site, live, share: { on: true, made: true, url: '', details: false, views: 0 } });
    expect(seen.map((s) => s.path)).toEqual([`/api/shared/${id}`]);
    expect(shared.photoUrl('any', 'p1')).toBe(`${base}/api/shared/${id}/photos/p1`);
    expect(await refused(createSharedBackend('old-code', base).site('any'))).toMatchObject({ kind: 'not-found' });
  });
  it('refuses everything else without asking the server', async () => {
    const { base, seen, demo } = await serveSample();
    const shared = createSharedBackend(id, base);
    const rest = (Object.keys(demo) as (keyof Backend)[]).filter((k) => !['mode', 'state', 'site', 'photoUrl', 'listen'].includes(k));
    expect(rest.length).toBeGreaterThan(30);
    for (const name of rest) expect(await refused((shared[name] as () => Promise<unknown>)()), name).toMatchObject({ kind: 'not-allowed', message: 'This page is for looking only.' });
    shared.listen(id, () => { throw new Error('There is nothing to hear'); })();
    expect(seen).toEqual([]);
  });
});
