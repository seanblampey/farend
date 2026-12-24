import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkShape } from '../../shared/checking.ts';
import { demoLive } from '../../shared/demo/live.ts';
import { demoSite } from '../../shared/demo/site.ts';
import { emptyLive } from '../../shared/make.ts';
import { applyOps } from '../../shared/ops.ts';
import { describeOps } from '../../shared/ops.words.ts';
import { pastOf, type PastChange } from '../../shared/past-change.ts';
import { Ops, type Activity, type Op, type ScanRequest, type Share, type Site, type SiteEvent, type SiteLive } from '../../shared/schema.ts';
import { BackendError, type Backend } from './backend.ts';
import { createSiteStore, stillThere, type SiteStore } from './site-store.ts';

type Said = { text: string; tone?: string; about?: string; action?: { label: string; run: () => void } };
const heard = vi.hoisted(() => ({ now: [] as Said[] }));
vi.mock('../ui/Toast.tsx', () => ({
  say: (text: string, o: Omit<Said, 'text'> = {}) => { heard.now = [...heard.now.filter((m) => !o.about || m.about !== o.about), { text, ...o }]; },
  unsay: (about: string) => { heard.now = heard.now.filter((m) => m.about !== about); },
}));

const share: Share = { on: false, made: false, url: '', details: false, views: 0 };
const live = emptyLive(demoSite().id);
const LAST = demoLive('2026-03-02T01:00:00.000Z').lastScan!;
const look: ScanRequest = { targets: ['10.20.0.0/24'], speed: 'normal', services: true, credentialIds: [] };
const rename = (site: Site, name: string): Op[] => [{ op: 'device.update', id: site.devices[0].id, patch: { name } }];

type Request = {
  ops: Op[];
  answer: () => void;
  refuse: (message: string, kind?: string) => void;
  /** It was done, and everybody is told, but the answer never gets here. */
  loseAnswer: () => void;
};

/** A server that answers only when it is told to. */
function pretendServer(first: Site) {
  let site = first;
  let hear: (e: SiteEvent) => void = () => {};
  let link: (up: boolean) => void = () => {};
  const waiting: Request[] = [];
  let slow = false;
  let reloads = 0;
  let trouble: BackendError | null = null;
  let listening = false;
  let known: SiteLive = live;
  const backend = {
    mode: 'server',
    site: async () => { reloads++; if (trouble) throw trouble; return { site, live: known, share }; },
    startScan: async () => { if (trouble) throw trouble; return { scanId: 'scan_1' }; },
    change: (_: string, ops: Op[], id = '') => new Promise<{ version: number }>((yes, no) => {
      const answer = (): void => { site = applyOps(site, ops).site; yes({ version: site.version }); };
      const loseAnswer = (): void => { answer(); hear({ type: 'ops', version: site.version, ops, who: 'Me', from: id }); };
      const refuse = (message: string, kind = 'refused'): void => no(new BackendError(kind, message));
      if (slow) waiting.push({ ops, answer, refuse, loseAnswer: () => { refuse('No.', 'offline'); loseAnswer(); } }); else answer();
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
    speedUp: () => { slow = false; },
    waiting: () => waiting.length,
    /** The next request to answer or refuse, once it has arrived. */
    next: async () => { await settle(); return waiting.shift()!; },
    take: () => waiting.shift(),
    /** Somebody else changes the record. */
    someoneElse: (ops: Op[], tell = true) => { site = applyOps(site, ops).site; if (tell) hear({ type: 'ops', version: site.version, ops, who: 'Jo', from: 'somewhere-else' }); },
    link: (up: boolean) => link(up),
    listening: () => listening,
    scanning: () => hear({ type: 'scan', scanId: 'scan_1', targets: ['10.20.0.0/24'], stages: [], found: 3, recent: [] }),
    /** The scan has finished, but word of it doesn't get here. */
    scanned: () => { known = { ...live, lastScan: { ...LAST, id: 'scan_1' } }; },
    ended: () => hear({ type: 'scan-ended', scanId: 'scan_1', ok: true, message: 'Found 3 devices.' }),
  };
}
const settle = () => new Promise((r) => setTimeout(r, 5));
/** The page and the server each note the time by their own clock. */
const record = ({ updatedAt: _, ...rest }: Site) => rest;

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
  it('takes a refused one off the page at once, and keeps the others', async () => {
    server.slowDown();
    const [first, second] = now().site.devices;
    const one = now().change([{ op: 'device.update', id: first.id, patch: { name: 'One' } }]);
    const two = now().change([{ op: 'device.update', id: second.id, patch: { name: 'Two' } }]);
    (await server.next()).refuse('No.');
    expect(await one).toBe(false);
    expect(now().site.devices.slice(0, 2).map((d) => d.name)).toEqual([original, 'Two']);
    (await server.next()).answer();
    expect(await two).toBe(true);
    expect(now().site.devices.slice(0, 2).map((d) => d.name)).toEqual([original, 'Two']);
    expect(now().undos).toHaveLength(1);
  });
  it('keeps changes while Farend can’t be reached, and saves them in order once it can', async () => {
    vi.useFakeTimers();
    try {
      server.slowDown();
      const [first, second] = now().site.devices;
      const one = now().change([{ op: 'device.update', id: first.id, patch: { name: 'One' } }], 'Renamed');
      const two = now().change([{ op: 'device.update', id: second.id, patch: { name: 'Two' } }]);
      const refuse = async () => { await vi.advanceTimersByTimeAsync(0); server.take()!.refuse('Farend isn’t answering.', 'offline'); await vi.advanceTimersByTimeAsync(0); };
      await refuse();
      expect(await Promise.all([one, two])).toEqual([true, true]); // so a window that waits for them can close
      expect(now()).toMatchObject({ saving: 2, stuck: true });
      expect(heard.now).toEqual([{ text: 'Farend isn’t answering. Your changes are kept on this page and saved as soon as they can be, so leave it open.', tone: 'bad', about: 'stuck' }]);
      expect(now().site.devices.slice(0, 2).map((d) => d.name)).toEqual(['One', 'Two']);
      server.speedUp();
      await vi.advanceTimersByTimeAsync(1000);
      expect(server.record().devices.slice(0, 2).map((d) => d.name)).toEqual(['One', 'Two']);
      expect(now()).toMatchObject({ saving: 0, stuck: false });
      expect(record(now().site)).toEqual(record(server.record()));
      expect(heard.now).toEqual([{ text: 'Everything is saved now.', about: 'stuck' }]);
    } finally { vi.useRealTimers(); }
  });
  it('doesn’t say that everything is saved when something was refused after the wait', async () => {
    vi.useFakeTimers();
    try {
      server.slowDown();
      void now().change(rename(now().site, 'One'));
      await vi.advanceTimersByTimeAsync(0);
      server.take()!.refuse('No.', 'offline');
      await vi.advanceTimersByTimeAsync(1000);
      server.take()!.refuse('Somebody removed it.');
      await vi.advanceTimersByTimeAsync(1000);
      expect(now()).toMatchObject({ saving: 0, stuck: false });
      expect(heard.now.map((m) => m.text)).toEqual([expect.stringMatching(/^Not saved: .+\. Somebody removed it\.$/)]);
      expect(firstName()).toBe(original);
    } finally { vi.useRealTimers(); }
  });
  it('isn’t made twice when only the answer went missing', async () => {
    vi.useFakeTimers();
    try {
      server.slowDown();
      const { version } = now().site;
      const done = now().change(rename(now().site, 'One'));
      await vi.advanceTimersByTimeAsync(0);
      server.take()!.loseAnswer();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(await done).toBe(true);
      expect(server.waiting()).toBe(0);
      expect(server.record().version).toBe(version + 1);
      expect(now()).toMatchObject({ saving: 0, stuck: false });
      expect(record(now().site)).toEqual(record(server.record()));
    } finally { vi.useRealTimers(); }
  });
  it('is saved even when looking at the rest fails afterwards', async () => {
    server.slowDown();
    const done = now().change(rename(now().site, 'One'), 'Renamed');
    server.someoneElse([{ op: 'site.update', patch: { name: 'Theirs' } }], false); // so ours is not the next one
    server.failWith('offline');
    (await server.next()).answer();
    expect(await done).toBe(true);
    expect(now().saving).toBe(0);
    expect(heard.now.map((m) => m.text)).toEqual(['Renamed']);
    server.failWith(null);
    await new Promise((r) => setTimeout(r, 1000));
    expect(record(now().site)).toEqual(record(server.record()));
    expect(now().site.name).toBe('Theirs');
  });
  it('says once that somebody was signed out, however many were waiting', async () => {
    server.slowDown();
    const all = ['One', 'Two', 'Three'].map((name) => now().change(rename(now().site, name)));
    server.failWith('signed-out');
    (await server.next()).refuse('Sign in to do that.', 'signed-out');
    expect(await Promise.all(all)).toEqual([false, false, false]);
    expect(heard.now.map((m) => m.text)).toEqual(['Not saved: 3 changes. You have been signed out. Sign in, then make them again.']);
    expect(server.waiting()).toBe(0);
    expect(now()).toMatchObject({ saving: 0, undos: [] });
    expect(firstName()).toBe(original);
  });
  it('is refused before it is sent when it can’t be right', async () => {
    server.slowDown();
    expect(await now().change([{ op: 'device.update', id: 'nobody', patch: { name: 'X' } }])).toBe(false);
    expect(await now().change([{ op: 'device.update', id: 'core', patch: { name: '' } }])).toBe(false);
    await settle();
    expect(server.waiting()).toBe(0);
    expect(heard.now.every((m) => m.tone === 'bad' && m.text)).toBe(true);
    expect(now()).toMatchObject({ saving: 0, undos: [] });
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
  it('takes back a change that is still being saved, instead of the one before it', async () => {
    await now().change(rename(now().site, 'One'), 'First');
    server.slowDown();
    void now().change(rename(now().site, 'Two'), 'Second');
    const undone = now().undo();
    expect(firstName()).toBe('One'); // at once
    expect(now().saving).toBe(2);
    (await server.next()).answer();
    expect(server.record().devices[0].name).toBe('Two');
    (await server.next()).answer();
    await undone;
    expect(firstName()).toBe('One');
    expect(server.record().devices[0].name).toBe('One');
  });
  it('that fails can be pressed again', async () => {
    await now().change(rename(now().site, 'One'));
    server.slowDown();
    const undone = now().undo();
    (await server.next()).refuse('Farend had a problem.', 'failed');
    await undone;
    expect(firstName()).toBe('One');
    expect(heard.now.map((m) => m.text)).toEqual([expect.stringMatching(/^Not undone: .+\. Farend had a problem\.$/)]);
    expect([now().undos.length, now().redos.length]).toEqual([1, 0]);
    server.speedUp();
    await now().undo();
    expect(firstName()).toBe(original);
    expect(server.record().devices[0].name).toBe(original);
    expect([now().undos.length, now().redos.length]).toEqual([0, 1]);
  });
  it('that fails goes back to its own place in the list', async () => {
    await now().change(rename(now().site, 'One'));
    await now().change(rename(now().site, 'Two'));
    const [first, second] = now().undos;
    server.slowDown();
    const both = [now().undo(), now().undo()];
    (await server.next()).refuse('No.');
    (await server.next()).refuse('No.');
    await Promise.all(both);
    expect(now().undos).toEqual([first, second]);
    expect(now().redos).toEqual([]);
    expect(firstName()).toBe('Two');
  });
  it('of a change that is then refused is forgotten along with it', async () => {
    server.slowDown();
    const change = now().change(rename(now().site, 'One'));
    const undone = now().undo();
    (await server.next()).refuse('Somebody removed it.');
    await undone;
    expect(await change).toBe(false);
    await settle();
    expect(server.waiting()).toBe(0); // and never sent
    expect(now()).toMatchObject({ undos: [], redos: [], saving: 0 });
    expect(firstName()).toBe(original);
    expect(heard.now.map((m) => m.text)).toEqual(['Somebody removed it.']);
  });
  it('leaves alone what somebody else has written since, and says so', async () => {
    const { id } = now().site.devices[0];
    await now().change([{ op: 'device.update', id, patch: { notes: 'Mine' } }]);
    server.someoneElse([{ op: 'device.update', id, patch: { notes: 'Mine, and theirs' } }]);
    await now().undo();
    expect(server.record().devices[0].notes).toBe('Mine, and theirs');
    expect(heard.now).toEqual([{ text: `That can’t be undone any more. ${original} has been changed since, so that stays as it is.`, about: 'change', tone: 'bad' }]);
    expect([now().undos.length, now().redos.length]).toEqual([0, 0]);
  });
  it('takes back more than fits in one request, and can do it again', async () => {
    const many: Op[] = Array.from({ length: 5000 }, (_, i) => ({ op: 'port.update', deviceId: 'core', portId: 'lan-1', patch: { label: `Try ${i}` } }));
    server.slowDown();
    void now().change([...many.slice(1), { op: 'device.remove', id: 'core' }]);
    const { ops, answer } = await server.next();
    expect(ops).toHaveLength(5000);
    answer();
    await settle();
    const without = now().site;
    const undone = now().undo();
    const parts = [await server.next()];
    parts[0].answer();
    parts.push(await server.next());
    parts[1].answer();
    await undone;
    expect(parts.map((p) => p.ops.length)[0]).toBe(5000);
    expect(now().site.devices).toHaveLength(without.devices.length + 1);
    expect(record(now().site)).toEqual(record(server.record()));
    expect(now().redos[0].parts).toHaveLength(2);
    server.speedUp();
    await now().redo();
    expect(now().site.devices).toHaveLength(without.devices.length);
    expect(record(now().site)).toEqual(record(server.record()));
  });
  it('sends as much at once as a request may hold', () => {
    const many = (n: number): Op[] => Array.from({ length: n }, () => ({ op: 'cable.remove', id: 'x' }));
    expect(checkShape(Ops, many(5000)).ok).toBe(true);
    expect(checkShape(Ops, many(5001)).ok).toBe(false);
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

describe('undo from the history', () => {
  const LONG_AGO = '2026-02-03T01:00:00.000Z';
  /** Somebody else makes a change, and this is what the history has about it. */
  const theirs = (ops: Op[]): [Activity, PastChange] => {
    const before = server.record();
    const { site, undo } = applyOps(before, ops, LONG_AGO);
    server.someoneElse(ops);
    return [{ id: 7, siteId: site.id, at: LONG_AGO, who: 'Jo', text: describeOps(before, site, ops), version: site.version, canUndo: true }, pastOf(undo, site)];
  };
  const sizes = () => [now().site.devices.length, now().site.cables.length];

  it('goes back on somebody else’s change, and can itself be undone', async () => {
    const before = sizes();
    const change = theirs([{ op: 'device.remove', id: 'core' }]);
    const without = sizes();
    await now().undoPast(...change);
    expect(sizes()).toEqual(before);
    expect(record(server.record())).toEqual(record(now().site));
    expect(heard.now).toEqual([{ text: expect.stringMatching(/^Undone: removed Core switch/), about: 'change', tone: 'plain' }]);
    expect(now().undos.map((s) => s.label)).toEqual([expect.stringMatching(/^Added Core switch/)]);
    await now().undo();
    expect(sizes()).toEqual(without);
    await now().redo();
    expect(sizes()).toEqual(before);
  });
  it('changes nothing when that has been done already, and says so', async () => {
    const change = theirs(rename(now().site, 'Theirs'));
    await now().undoPast(...change);
    const { version } = server.record();
    await now().undoPast(...change);
    expect(server.record().version).toBe(version);
    expect(heard.now).toEqual([{ text: 'That has already been undone.', about: 'change', tone: 'plain' }]);
    expect(now().undos).toHaveLength(1);
  });
  it('leaves what has been changed since, and says so', async () => {
    const [first, second] = now().site.devices;
    const change = theirs([first, second].map((d) => ({ op: 'device.update', id: d.id, patch: { notes: 'Theirs' } })));
    await now().change([{ op: 'device.update', id: first.id, patch: { notes: 'Mine' } }]);
    await now().undoPast(...change);
    expect(server.record().devices.slice(0, 2).map((d) => d.notes)).toEqual(['Mine', second.notes]);
    expect(heard.now).toEqual([{ text: `Undone, but not all of it. ${first.name} has been changed since, so that stays as it is.`, about: 'change', tone: 'plain' }]);
    await now().undoPast(...change); // the second one is back as it was, so there is nothing left to do
    expect(heard.now).toEqual([{ text: `That can’t be undone any more. ${first.name} has been changed since, so that stays as it is.`, about: 'change', tone: 'bad' }]);
  });
  it('says which photos are gone for good', async () => {
    const [change, past] = theirs([{ op: 'device.remove', id: 'core' }]);
    await now().undoPast(change, { ...past, lost: 2 });
    expect(heard.now.map((m) => m.text)).toEqual(['Undone, but not all of it. 2 photos can’t come back, because Farend only keeps a removed photo for a week.']);
    await now().undoPast(change, { ...past, undo: [], lost: 1 });
    expect(heard.now.map((m) => m.text)).toEqual(['That can’t be undone any more. 1 photo can’t come back, because Farend only keeps a removed photo for a week.']);
  });
  it('that is refused leaves everything as it was', async () => {
    const change = theirs(rename(now().site, 'Theirs'));
    server.slowDown();
    const undone = now().undoPast(...change);
    expect(firstName()).toBe(original); // at once
    (await server.next()).refuse('Farend had a problem.', 'failed');
    await undone;
    expect(firstName()).toBe('Theirs');
    expect(now()).toMatchObject({ undos: [], saving: 0 });
    expect(heard.now.map((m) => m.text)).toEqual(['Farend had a problem.']);
  });
  it('clears away what could have been done again', async () => {
    const change = theirs([{ op: 'site.update', patch: { name: 'Theirs' } }]);
    await now().change(rename(now().site, 'Mine'));
    await now().undo();
    expect(now().redos).toHaveLength(1);
    await now().undoPast(...change);
    expect([now().undos.length, now().redos.length]).toEqual([1, 0]);
  });
  it('sends one that is too big for a single request in parts', async () => {
    const many: Op[] = Array.from({ length: 4999 }, (_, i) => ({ op: 'port.update', deviceId: 'core', portId: 'lan-1', patch: { label: `Try ${i}` } }));
    const before = sizes();
    const change = theirs([...many, { op: 'device.remove', id: 'core' }]);
    await now().undoPast(...change);
    expect(sizes()).toEqual(before);
    expect(now().undos[0].parts).toHaveLength(2);
    expect(record(server.record())).toEqual(record(now().site));
  });
});

describe('changes by somebody else', () => {
  it('arrive without fetching everything again', () => {
    server.someoneElse(rename(now().site, 'Theirs'));
    expect(firstName()).toBe('Theirs');
    expect(server.reloads()).toBe(0);
  });
  it('that got lost before mine was saved are fetched', async () => {
    server.someoneElse(rename(now().site, 'Lost'), false);
    await now().change([{ op: 'site.update', patch: { name: 'Mine' } }]);
    await new Promise((r) => setTimeout(r, 400));
    expect(record(now().site)).toEqual(record(server.record()));
    expect(server.reloads()).toBe(1);
  });
  it('are caught up with when one was missed', async () => {
    server.someoneElse(rename(now().site, 'Missed'), false);
    server.someoneElse(rename(now().site, 'Theirs'));
    await settle();
    expect(firstName()).toBe('Theirs');
    expect(server.reloads()).toBe(1);
    expect(now().site.version).toBe(server.record().version);
  });
  it('go underneath mine when they were first', async () => {
    server.slowDown();
    const [first, second] = now().site.devices;
    const done = now().change([{ op: 'device.update', id: first.id, patch: { name: 'Mine' } }]);
    server.someoneElse([{ op: 'device.update', id: first.id, patch: { name: 'Theirs', notes: 'Theirs' } }, { op: 'device.update', id: second.id, patch: { name: 'Theirs too' } }]);
    expect(now().site.devices.slice(0, 2)).toMatchObject([{ name: 'Mine', notes: 'Theirs' }, { name: 'Theirs too' }]);
    (await server.next()).answer();
    await done;
    expect(record(now().site)).toEqual(record(server.record()));
    server.speedUp();
    await now().undo();
    expect(firstName()).toBe('Theirs'); // not what it was before both
  });
  it('aren’t wiped by a copy that was long on its way', async () => {
    const old = structuredClone(server.record());
    let deliver = (): void => {};
    const asking = server.backend.site;
    server.backend.site = () => new Promise((yes) => { deliver = () => yes({ site: old, live, share }); });
    const looking = now().reload();
    server.backend.site = asking;
    server.someoneElse(rename(now().site, 'Newer'));
    await now().change([{ op: 'site.update', patch: { name: 'Mine' } }]);
    deliver();
    await looking;
    expect(firstName()).toBe('Newer');
    expect(now().site.name).toBe('Mine');
    expect(record(now().site)).toEqual(record(server.record()));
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
  it('looks again when the copy it was waiting for is from before the drop', async () => {
    const asking = server.backend.site;
    const before = structuredClone(server.record());
    let deliver = (): void => {};
    server.backend.site = () => new Promise((yes) => { deliver = () => yes({ site: before, live, share }); });
    const looking = now().reload();
    server.link(false);
    server.someoneElse(rename(server.record(), 'Missed'), false);
    server.link(true);
    deliver();
    server.backend.site = asking;
    await looking;
    await new Promise((r) => setTimeout(r, 1000));
    expect(firstName()).toBe('Missed');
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
  it('finds out how a scan ended in the meantime', async () => {
    server.scanning();
    server.link(false);
    server.scanned();
    expect(now().scan?.found).toBe(3); // it may well still be going
    server.link(true);
    await settle();
    expect(now()).toMatchObject({ scan: null, scanEnded: { ok: true } });
    expect(now().live.lastScan?.id).toBe('scan_1');
  });
});

describe('a scan', () => {
  it('is known to be the one that was asked for here', async () => {
    await now().startScan(look);
    server.scanning();
    server.ended();
    expect(now().scanEnded).toMatchObject({ ok: true, message: 'Found 3 devices.', mine: true });
    server.scanning(); // Farend looking again by itself
    server.ended();
    expect(now().scanEnded?.mine).toBe(false);
  });
  it('that is turned down says why, and nobody is waiting for it', async () => {
    server.failWith('already-scanning');
    await expect(now().startScan(look)).rejects.toThrow('No.');
    expect(now().scanAsked).toEqual([]);
  });
});

describe('what a link points to', () => {
  const site = demoSite();
  it('is kept while it is still in the record', () => {
    for (const t of [{ type: 'rack', id: 'rack-main' }, { type: 'device', id: 'core' }, { type: 'cable', id: site.cables[0].id }, { type: 'port', deviceId: 'core', portId: 'lan-17' }] as const) expect(stillThere(site, t)).toEqual(t);
  });
  it('becomes the device when only its port has gone', () => {
    expect(stillThere(site, { type: 'port', deviceId: 'core', portId: 'lan-99' })).toEqual({ type: 'device', id: 'core' });
  });
  it('becomes nothing when it was removed', () => {
    for (const t of [{ type: 'rack', id: 'gone' }, { type: 'device', id: 'gone' }, { type: 'cable', id: 'gone' }, { type: 'port', deviceId: 'gone', portId: 'lan-1' }] as const) expect(stillThere(site, t)).toBeNull();
  });
  it('is left to the network page when it was seen by a scan', () => {
    expect(stillThere(site, { type: 'host', key: 'anything' })).toEqual({ type: 'host', key: 'anything' });
    expect(stillThere(site, null)).toBeNull();
  });
});
