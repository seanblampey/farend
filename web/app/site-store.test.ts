import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { emptyLive } from '../../shared/make.ts';
import { applyOps } from '../../shared/ops.ts';
import type { Op, Share, Site, SiteEvent } from '../../shared/schema.ts';
import { BackendError, type Backend } from './backend.ts';
import { createSiteStore, type SiteStore } from './site-store.ts';

type Said = { text: string; tone?: string; about?: string; action?: { label: string; run: () => void } };
const heard = vi.hoisted(() => ({ now: [] as Said[] }));
vi.mock('../ui/Toast.tsx', () => ({
  say: (text: string, o: Omit<Said, 'text'> = {}) => { heard.now = [...heard.now.filter((m) => !o.about || m.about !== o.about), { text, ...o }]; },
  unsay: (about: string) => { heard.now = heard.now.filter((m) => m.about !== about); },
}));

const share: Share = { on: false, url: '', details: false, views: 0 };
const live = emptyLive(demoSite().id);
const rename = (site: Site, name: string): Op[] => [{ op: 'device.update', id: site.devices[0].id, patch: { name } }];

/** A server that answers only when it is told to. */
function pretendServer(first: Site) {
  let site = first;
  let hear: (e: SiteEvent) => void = () => {};
  let link: (up: boolean) => void = () => {};
  const waiting: { answer: () => void; refuse: (message: string) => void }[] = [];
  let slow = false;
  let reloads = 0;
  let trouble: BackendError | null = null;
  let listening = false;
  const backend = {
    mode: 'server',
    site: async () => { reloads++; if (trouble) throw trouble; return { site, live, share }; },
    change: (_: string, ops: Op[]) => new Promise<{ version: number }>((yes, no) => {
      const answer = (): void => { site = applyOps(site, ops).site; yes({ version: site.version }); };
      if (slow) waiting.push({ answer, refuse: (message) => no(new BackendError('refused', message)) }); else answer();
    }),
    listen: (_: string, onEvent: (e: SiteEvent) => void, onLink?: (up: boolean) => void) => { hear = onEvent; link = onLink ?? link; listening = true; return () => { listening = false; }; },
  } as unknown as Backend;
  return {
    backend,
    record: () => site,
    reloads: () => reloads,
    /** From now on asking for the site fails like this. null makes it work again. */
    failWith: (kind: string | null) => { trouble = kind ? new BackendError(kind, 'No.') : null; },
    slowDown: () => { slow = true; },
    /** The next request to answer or refuse, once it has arrived. */
    next: async () => { await settle(); return waiting.shift()!; },
    /** Somebody else changes the record. */
    someoneElse: (ops: Op[], tell = true) => { site = applyOps(site, ops).site; if (tell) hear({ type: 'ops', version: site.version, ops, who: 'Jo', from: 'somewhere-else' }); },
    link: (up: boolean) => link(up),
    listening: () => listening,
    scanning: () => hear({ type: 'scan', scanId: 'scan_1', targets: ['10.20.0.0/24'], stages: [], found: 3, recent: [] }),
  };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

let server: ReturnType<typeof pretendServer>;
let store: SiteStore;
const now = () => store.getState();
const firstName = () => now().site.devices[0].name;
let original = '';
const gone = vi.fn();

beforeEach(() => {
  heard.now = [];
  const site = demoSite();
  original = site.devices[0].name;
  server = pretendServer(site);
  gone.mockClear();
  store = createSiteStore(server.backend, { site, live, share }, gone);
});

describe('making a change', () => {
  it('shows it at once and saves it in the background', async () => {
    server.slowDown();
    const done = now().change(rename(now().site, 'One'), 'Renamed');
    expect(firstName()).toBe('One');
    expect(now().saving).toBe(1);
    expect(heard.now).toEqual([]);
    (await server.next()).answer();
    expect(await done).toBe(true);
    expect(now().saving).toBe(0);
    expect(server.record().devices[0].name).toBe('One');
    expect(heard.now.map((m) => m.text)).toEqual(['Renamed']);
  });
  it('puts the record back and says why when the server refuses', async () => {
    server.slowDown();
    const done = now().change(rename(now().site, 'One'), 'Renamed');
    (await server.next()).refuse('Somebody removed it');
    expect(await done).toBe(false);
    expect(firstName()).toBe(original);
    expect(heard.now.map((m) => [m.text, m.tone])).toEqual([['Somebody removed it', 'bad']]);
    expect(now().undos).toEqual([]);
  });
});

describe('undo', () => {
  it('takes back the newest change, and can do it again', async () => {
    await now().change(rename(now().site, 'One'), 'Renamed');
    await now().undo();
    expect(firstName()).toBe(original);
    expect(server.record().devices[0].name).toBe(original);
    await now().redo();
    expect(firstName()).toBe('One');
    await now().undo();
    expect(firstName()).toBe(original);
  });
  it('from a message only ever undoes the change it is about', async () => {
    await now().change(rename(now().site, 'One'), 'First');
    const first = heard.now[0];
    await now().change(rename(now().site, 'Two'), 'Second');
    expect(heard.now.map((m) => m.text)).toEqual(['Second']); // the first can't be undone any more, so its message is gone
    first.action!.run();
    await settle();
    expect(firstName()).toBe('Two');
    heard.now[0].action!.run();
    await settle();
    expect(firstName()).toBe('One');
    expect(heard.now.map((m) => [m.text.startsWith('Undone'), m.action])).toEqual([[true, undefined]]);
  });
  it('is not offered for an older change after a quiet one', async () => {
    await now().change(rename(now().site, 'One'), 'First');
    await now().change(rename(now().site, 'Two'));
    expect(heard.now).toEqual([]);
  });
  it('waits for a change that is still being saved, instead of undoing the one before it', async () => {
    await now().change(rename(now().site, 'One'), 'First');
    server.slowDown();
    void now().change(rename(now().site, 'Two'), 'Second');
    const undone = now().undo();
    expect(firstName()).toBe('Two');
    (await server.next()).answer();
    (await server.next()).answer();
    await undone;
    expect(firstName()).toBe('One');
    expect(server.record().devices[0].name).toBe('One');
  });
  it('pressed twice quickly takes back two changes', async () => {
    await now().change(rename(now().site, 'One'));
    await now().change(rename(now().site, 'Two'));
    await Promise.all([now().undo(), now().undo()]);
    expect(firstName()).toBe(original);
    expect(now().undos).toHaveLength(0);
    expect(now().redos).toHaveLength(2);
  });
});

describe('changes by somebody else', () => {
  it('arrive without fetching everything again', () => {
    server.someoneElse(rename(now().site, 'Theirs'));
    expect(firstName()).toBe('Theirs');
    expect(server.reloads()).toBe(0);
  });
  it('are caught up with when one was missed', async () => {
    server.someoneElse(rename(now().site, 'Missed'), false);
    server.someoneElse(rename(now().site, 'Theirs'));
    await settle();
    expect(firstName()).toBe('Theirs');
    expect(server.reloads()).toBe(1);
    expect(now().site.version).toBe(server.record().version);
  });
  it('are fetched after the connection comes back', async () => {
    server.link(false);
    expect(now().linked).toBe(false);
    server.someoneElse(rename(now().site, 'While away'), false);
    server.link(true);
    await settle();
    expect(now().linked).toBe(true);
    expect(firstName()).toBe('While away');
  });
  it('let go of something selected that they removed', () => {
    const cable = now().site.cables[0];
    now().select({ type: 'cable', id: cable.id });
    server.someoneElse([{ op: 'cable.remove', id: cable.id }]);
    expect(now().selected).toBeNull();
  });
});

describe('losing the connection', () => {
  it('catches up on everything once it is back', async () => {
    server.link(false);
    expect(now().linked).toBe(false);
    server.someoneElse(rename(server.record(), 'Changed while away'), false);
    server.link(true);
    await settle();
    expect(now().linked).toBe(true);
    expect(firstName()).toBe('Changed while away');
  });
  describe('for a while', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('asks in the ordinary way now and then, less and less often', async () => {
      server.failWith('offline');
      server.link(false);
      expect(server.reloads()).toBe(0);
      await vi.advanceTimersByTimeAsync(4000);
      const early = server.reloads();
      expect(early).toBeGreaterThanOrEqual(2);
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      const middle = server.reloads();
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(server.reloads() - middle).toBeLessThanOrEqual(11); // once a minute at most
      expect(server.reloads()).toBeGreaterThan(middle);
    });
    it('keeps up with the record even if live updates never get through', async () => {
      server.link(false);
      server.someoneElse(rename(server.record(), 'Behind a fussy proxy'), false);
      await vi.advanceTimersByTimeAsync(3000);
      expect(now().linked).toBe(false);
      expect(firstName()).toBe('Behind a fussy proxy');
    });
    it('stops asking once the connection is back, or the page has closed', async () => {
      server.link(false);
      await vi.advanceTimersByTimeAsync(2000);
      server.link(true);
      await vi.advanceTimersByTimeAsync(0);
      const back = server.reloads();
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(server.reloads()).toBe(back);
      server.link(false);
      store.close();
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(server.reloads()).toBe(back);
    });
    it('finds out that the site was removed, says so once, and gives up', async () => {
      server.failWith('not-found');
      server.link(false);
      await vi.advanceTimersByTimeAsync(2000);
      expect(gone).toHaveBeenCalledTimes(1);
      const asked = server.reloads();
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(server.reloads()).toBe(asked);
      expect(gone).toHaveBeenCalledTimes(1);
      expect(server.listening()).toBe(false);
    });
  });
  it('finds out that the site was removed from a change that is refused', async () => {
    server.slowDown();
    const done = now().change(rename(now().site, 'Too late'));
    server.failWith('not-found');
    (await server.next()).refuse('That site isn’t here. It may have been removed.');
    expect(await done).toBe(false);
    expect(gone).toHaveBeenCalledTimes(1);
  });
  it('doesn’t go on showing a scan that ended in the meantime', () => {
    server.scanning();
    server.link(false);
    expect(now().scan?.found).toBe(3); // it may well still be going
    server.link(true);
    expect(now().scan).toBeNull();
    server.scanning(); // what the server says first when one is
    expect(now().scan?.found).toBe(3);
  });
});
