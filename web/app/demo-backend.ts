// The sample site, held in memory. It answers the way a Farend server would, so every page works, but nothing leaves this
// browser tab and it all goes back to the start on a reload.
import type { z } from 'zod';
import { version } from '../../package.json';
import { checkShape } from '../../shared/checking.ts';
import { demoLive } from '../../shared/demo/live.ts';
import { playScan } from '../../shared/demo/scan.ts';
import { DEMO_PEOPLE, demoPast } from '../../shared/demo/history.ts';
import { demoSite } from '../../shared/demo/site.ts';
import { LIBRARY } from '../../shared/library/index.ts';
import { mergeScan } from '../../shared/live.ts';
import { dayOf, emptyLive, makePhoto, newId, nowIso } from '../../shared/make.ts';
import { OpError, applyOps } from '../../shared/ops.ts';
import { describeOps } from '../../shared/ops.words.ts';
import { pastOf, type PastChange } from '../../shared/past-change.ts';
import { PhotoUpload, SiteFile, routes } from '../../shared/routes.ts';
import {
  NewCredential, NewUser, Ops, ScanRequest, Settings, Template, Watch, isForSite, type Activity, type Credential, type NetworkChoice, type Op, type Probe,
  type ScanReport, type Share, type Site, type SiteEvent, type SiteLive, type User,
} from '../../shared/schema.ts';
import { searchSites } from '../../shared/search.ts';
import { siteCard } from '../../shared/site-card.ts';
import { rebuildSite, starterSite } from '../../shared/starters.ts';
import { count } from '../../shared/words.ts';
import { BackendError, type Backend } from './backend.ts';

/** `url` is empty until a page asks to show the picture. Removed pictures are kept without one, so undo can bring them back. */
type Picture = { file: Blob; url: string };
type Running = { id: string; control: AbortController; latest: SiteEvent; done: Promise<void> };
type Entry = {
  site: Site; live: SiteLive; share: { on: boolean; made: boolean; details: boolean; code: string };
  history: Activity[]; changes: Map<number, PastChange>; probes: Probe[]; pictures: Map<string, Picture>; listeners: Set<(e: SiteEvent) => void>;
  scan: Running | null; watching: ReturnType<typeof setInterval> | undefined;
};

const YOU = 'you';
const PAGE = 50;
const MOST_PHOTO = 15 * 1024 * 1024;
/** Scans here always see the brewery's network, whichever site is open, so a new site can be filled in as well. */
const NETWORK: NetworkChoice = { adapter: 'Sample network', ip: '10.20.0.10', cidr: '10.20.0.0/24', gateway: '10.20.0.1', size: 256, type: 'wired', suggested: true };
const inNetwork = (target: string): boolean => target === NETWORK.cidr || /^10\.20\.0\.\d+(-\d+)?$/.test(target);

const bad = (message: string, index?: number): BackendError => new BackendError('bad-request', message, index);
const gone = (message: string): BackendError => new BackendError('not-found', message);
const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, 'en-AU', { numeric: true });

/** Copies what comes in and what goes out, so nothing outside can change what is stored, and passes refusals on the way a server does. */
const answer = <A extends unknown[], T>(work: (...given: A) => T | Promise<T>) => async (...given: A): Promise<T> => {
  try {
    return structuredClone(await work(...structuredClone(given)));
  } catch (e) {
    throw e instanceof OpError ? new BackendError(e.problem, e.message, e.index) : e;
  }
};

/** Turns away anything filled in wrongly, as a server does. */
function check<T>(shape: z.ZodType<T>, value: unknown): T {
  const read = checkShape(shape, value);
  if (read.ok) return read.value;
  throw bad(read.message, read.index);
}

export function createDemoBackend(o: { reducedMotion?: boolean } = {}): Backend {
  const sites = new Map<string, Entry>();
  const people = new Map<string, User>([[YOU, { id: YOU, name: 'You', email: '', role: 'admin', createdAt: nowIso(), lastSeenAt: nowIso() }]]);
  const credentials = new Map<string, Credential>();
  const equipment = new Map<string, Template>();
  let settings: Settings = { publicUrl: '' };
  let notes = 0;

  const you = (): User => people.get(YOU) as User;
  const open = (id: string): Entry => {
    const entry = sites.get(id);
    if (!entry) throw gone('That site isn’t here. It may have been removed.');
    return entry;
  };
  const note = (entry: Entry, text: string, undo: Op[] = []): void => {
    entry.history.unshift({ id: ++notes, siteId: entry.site.id, at: entry.site.updatedAt, who: you().name, text, version: entry.site.version, canUndo: undo.length > 0 });
    if (undo.length) entry.changes.set(notes, pastOf(undo, entry.site));
  };
  /** News arrives a moment later, as it would from a server, and each page gets a copy of its own. */
  const tell = (entry: Entry, event: SiteEvent): void => {
    for (const hear of entry.listeners) {
      const copy = structuredClone(event);
      queueMicrotask(() => { if (entry.listeners.has(hear)) hear(copy); });
    }
  };
  const setLive = (entry: Entry, live: SiteLive): void => {
    entry.live = live;
    tell(entry, { type: 'live', live });
  };
  const add = (site: Site, live: SiteLive, text: string | Pick<Entry, 'history' | 'changes'>, pictures: Entry['pictures'] = new Map()): Site => {
    const entry: Entry = { site, live, share: { on: false, made: false, details: false, code: newId('sample') }, ...(typeof text === 'string' ? { history: [], changes: new Map() } : text), probes: [], pictures, listeners: new Set(), scan: null, watching: undefined };
    sites.set(site.id, entry);
    if (typeof text === 'string') note(entry, text);
    keepWatch(entry);
    return site;
  };

  /* ------------------------------------------------------------------ the record */

  /** Lets go of pictures that are no longer on the site. */
  const tidyPictures = ({ site, pictures }: Entry): void => {
    const shown = new Set(site.photos.map((p) => p.id));
    for (const [id, p] of pictures) if (p.url && !shown.has(id)) { URL.revokeObjectURL(p.url); p.url = ''; }
  };
  const change = (entry: Entry, ops: Op[], name = ''): void => {
    const before = entry.site;
    const { site: after, undo } = applyOps(before, ops);
    if (ops.some((op) => op.op === 'photo.add' && !entry.pictures.has(op.photo.id))) throw new BackendError('missing', 'Farend no longer has the picture for that photo, so it can’t be put back.');
    entry.site = after;
    tidyPictures(entry);
    note(entry, describeOps(before, entry.site, ops), undo);
    tell(entry, { type: 'ops', ops, version: entry.site.version, who: you().name, from: name });
  };
  /** `.example` can never be a real address, so nobody can mistake this code for one that works. */
  const shareOf = ({ share }: Entry): Share => ({ on: share.on, made: share.made, url: share.on ? `https://farend.example/s/${share.code}` : '', details: share.details, views: 0 });

  /* ------------------------------------------------------------------ the network */

  /** Why a saved login can't be used at a site, or null when it can. */
  const whyNot = (entry: Entry, id: string): BackendError | null => {
    const login = credentials.get(id);
    if (!login) return gone('That saved login isn’t here any more. Choose another one.');
    return isForSite(login, entry.site.id) ? null : bad(`The saved login “${login.name}” belongs to another site, so it can’t be used here. Choose another one.`);
  };
  /** What a watch will repeat: the same request, without any login it couldn't use. */
  const forWatch = (entry: Entry, request: ScanRequest): ScanRequest => ({ ...request, credentialIds: request.credentialIds.filter((id) => !whyNot(entry, id)) });
  const take = (entry: Entry, report: ScanReport, request: ScanRequest): string => {
    const known = new Set(entry.live.hosts.map((h) => h.key));
    const live = mergeScan(entry.live, report);
    // Remember what was asked for, so a watch knows what to repeat.
    setLive(entry, live.watch.on ? live : { ...live, watch: { ...live.watch, request: forWatch(entry, request) } });
    const fresh = report.hosts.filter((h) => !known.has(h.key)).length;
    return `Found ${count(report.hosts.filter((h) => h.online).length, 'device')}${known.size && fresh ? `, including ${count(fresh, 'new one')}` : ''}.`;
  };
  const scan = (entry: Entry, request: ScanRequest): string => {
    const id = newId('scan');
    const control = new AbortController();
    const names = new Map<string, string>(); // by device, so a better name replaces the first guess
    let news = { targets: request.targets, stages: [] as ScanReport['stages'], found: 0, recent: [] as string[] };
    const say = (more: Partial<typeof news>): void => {
      news = { ...news, ...more };
      run.latest = { type: 'scan', scanId: id, ...news };
      if (entry.scan === run && !control.signal.aborted) tell(entry, run.latest);
    };
    const play = async (): Promise<{ ok: boolean; message: string }> => {
      try {
        const report = await playScan({
          signal: control.signal, pace: o.reducedMotion ? 0 : 1, at: nowIso(),
          onStages: (stages) => say({ stages: structuredClone(stages) }),
          onFound: ({ key, label, total }) => { names.set(key, label); say({ found: total, recent: [...names.values()].slice(-8) }); },
        });
        if (!control.signal.aborted) return { ok: true, message: take(entry, { ...report, id }, request) };
      } catch {
        if (!control.signal.aborted) return { ok: false, message: 'The scan stopped because something went wrong inside Farend. Nothing from it was saved.' };
      }
      return { ok: false, message: 'The scan was stopped. Nothing from it was saved.' };
    };
    const run: Running = { id, control, latest: { type: 'scan', scanId: id, ...news }, done: Promise.resolve() };
    entry.scan = run;
    run.done = play().then((end) => { entry.scan = null; tell(entry, { type: 'scan-ended', scanId: id, ...end }); });
    return id;
  };
  const keepWatch = (entry: Entry): void => {
    clearInterval(entry.watching);
    const { on, every, request } = entry.live.watch;
    if (on && request) entry.watching = setInterval(() => { if (!entry.scan) scan(entry, request); }, every * 60_000);
  };
  const withOrWithout = (list: string[], item: string, wanted: boolean): string[] => [...list.filter((x) => x !== item), ...(wanted ? [item] : [])];
  const mustKnow = (entry: Entry, key: string): void => { if (!entry.live.hosts.some((h) => h.key === key)) throw gone('That device isn’t in the list any more.'); };

  // The brewery, as three people who look after it have written it down over the last few weeks.
  const { history, changes } = demoPast(nowIso());
  const [newest, first] = [history[0], history[history.length - 1]];
  notes = history.length;
  add({ ...demoSite(), version: newest.version, createdAt: first.at, updatedAt: newest.at }, demoLive(nowIso()), { history, changes });
  for (const { id, name, role } of DEMO_PEOPLE) {
    const theirs = history.filter((a) => a.who === name);
    people.set(id, { id, name, email: `${id}@saltbush.example`, role, createdAt: theirs[theirs.length - 1].at, lastSeenAt: theirs[0].at });
  }

  return {
    mode: 'sample',

    state: answer(() => ({ setupNeeded: false, setupCodeNeeded: false, user: you(), version, addresses: [], settings })),
    setup: answer(() => { throw new BackendError('already-set-up', 'The sample is ready to use, so there is nothing to set up.'); }),
    signIn: answer(you),
    signOut: answer(() => {}),
    changePassword: answer(() => { throw new BackendError('not-allowed', 'The sample has no passwords, so there is nothing to change.'); }),
    saveSettings: answer((s) => { settings = check(Settings, s); return settings; }),

    people: answer(() => [...people.values()].sort(byName)),
    addPerson: answer((p) => {
      const { name, email, role } = check(NewUser, p); // the password is checked and then forgotten
      if ([...people.values()].some((x) => x.email === email)) throw new BackendError('exists', 'Someone already signs in with that email address.');
      const user: User = { id: newId('u'), name, email, role, createdAt: nowIso(), lastSeenAt: null };
      people.set(user.id, user);
      return user;
    }),
    updatePerson: answer((id, p) => {
      const { name, role } = check(routes.updatePerson.body!, p);
      const user = people.get(id);
      if (!user) throw gone('That person isn’t here any more.');
      if (id === YOU && role && role !== 'admin') throw new BackendError('last-admin', 'You stay an admin in the sample, so that you can try everything.');
      const next: User = { ...user, name: name ?? user.name, role: role ?? user.role };
      people.set(id, next);
      return next;
    }),
    removePerson: answer((id) => {
      if (id === YOU) throw new BackendError('last-admin', 'You can’t remove yourself from the sample.');
      if (!people.delete(id)) throw gone('That person isn’t here any more.');
    }),

    sites: answer(() => [...sites.values()].map((s) => siteCard(s.site, s.live)).sort(byName)),
    addSite: answer((p) => {
      const { starter, ...about } = check(routes.addSite.body!, p);
      const site = starterSite(starter, about);
      return add(site, emptyLive(site.id), 'Started this site');
    }),
    importSite: answer((file) => {
      const { site: from, photos, exportedAt } = check(SiteFile, file);
      const pictures = new Map(from.photos.map((p) => [p.id, { file: fromDataUrl(photos[p.id]), url: '' }]));
      let site: Site;
      try { site = rebuildSite(from); } catch (e) { throw e instanceof OpError ? bad(`This file doesn’t add up, so it wasn’t used. ${e.message}`) : e; }
      const id = sites.has(from.id) ? newId('s') : from.id;
      return add({ ...site, id }, emptyLive(id), `Brought in from a file saved on ${dayOf(Date.parse(exportedAt))}`, pictures);
    }),
    exportSite: answer(async (id) => {
      const { site, pictures } = open(id);
      const photos = await Promise.all(site.photos.map(async (p) => [p.id, await toDataUrl((pictures.get(p.id) as Picture).file)]));
      return { farend: 1, exportedAt: nowIso(), site, photos: Object.fromEntries(photos) };
    }),
    removeSite: answer((id) => {
      const entry = open(id);
      sites.delete(id);
      for (const login of credentials.values()) if (login.siteId === id) credentials.delete(login.id);
      entry.listeners.clear();
      entry.scan?.control.abort();
      clearInterval(entry.watching);
      for (const { url } of entry.pictures.values()) if (url) URL.revokeObjectURL(url);
    }),
    site: answer((id) => { const entry = open(id); return { site: entry.site, live: entry.live, share: shareOf(entry) }; }),
    change: answer((id, ops, name) => { const entry = open(id); change(entry, check(Ops, ops), name); return { version: entry.site.version }; }),
    activity: answer((id, before = Infinity) => open(id).history.filter((a) => a.id < before).slice(0, PAGE)),
    pastChange: answer((id, entryId) => {
      const past = open(id).changes.get(entryId);
      if (!past) throw gone('That change was too long ago. Farend no longer has what it takes to undo it.');
      return past;
    }),
    listen(id, onEvent, onLink) {
      const entry = sites.get(id);
      if (!entry) return () => {};
      const hear = (e: SiteEvent): void => onEvent(e);
      entry.listeners.add(hear);
      const { scan: running } = entry;
      queueMicrotask(() => {
        if (!entry.listeners.has(hear)) return;
        onLink?.(true);
        if (running && entry.scan === running) hear(structuredClone(running.latest)); // a scan was already under way
      });
      return () => { entry.listeners.delete(hear); };
    },

    networks: answer(() => [NETWORK]),
    startScan: answer((id, r) => {
      const entry = open(id);
      const request = check(ScanRequest, r);
      if (!request.targets.every(inNetwork)) throw bad(`The sample can only scan its own made-up network, ${NETWORK.cidr}. Farend on your own computer can scan yours.`);
      if (entry.scan) throw new BackendError('already-scanning', 'This site is being scanned already. Wait for that to finish, or stop it first.');
      for (const login of request.credentialIds) { const no = whyNot(entry, login); if (no) throw no; }
      return { scanId: scan(entry, request) };
    }),
    stopScan: answer(async (id) => {
      const { scan: running } = open(id);
      running?.control.abort();
      await running?.done;
    }),
    hideHost: answer((id, key, hidden) => {
      const entry = open(id);
      if (hidden) mustKnow(entry, key);
      setLive(entry, { ...entry.live, hidden: withOrWithout(entry.live.hidden, key, hidden) });
    }),
    forgetHost: answer((id, key) => {
      const entry = open(id);
      mustKnow(entry, key);
      const l = entry.live;
      setLive(entry, {
        ...l, hosts: l.hosts.filter((h) => h.key !== key), hidden: withOrWithout(l.hidden, key, false),
        switches: l.switches.filter((v) => v.hostKey !== key), links: l.links.filter((x) => x.hostKey !== key && x.switchKey !== key),
      });
    }),
    dismiss: answer((id, suggestionId, dismissed) => {
      const entry = open(id);
      setLive(entry, { ...entry.live, dismissed: withOrWithout(entry.live.dismissed, suggestionId, dismissed) });
    }),
    setWatch: answer((id, w) => {
      const entry = open(id);
      const watch = check(Watch, w);
      const request = watch.request ?? entry.live.watch.request;
      if (watch.on && !request) throw bad('Scan this network once first, so Farend knows where to look.');
      setLive(entry, { ...entry.live, watch: { ...watch, request: request && forWatch(entry, request) } });
      keepWatch(entry);
    }),

    addPhoto: answer((id, { file, ...p }) => {
      const entry = open(id);
      const { on, caption, width, height } = check(PhotoUpload, p);
      if (!file.size) throw bad('Choose a photo to add.');
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw bad('That file isn’t a photo Farend can use. Choose a JPEG, PNG or WebP.');
      if (file.size > MOST_PHOTO) throw new BackendError('too-big', 'That is too big to send. The most Farend takes here is 15 MB.');
      const photo = makePhoto({ on, caption, width, height, by: you().name });
      entry.pictures.set(photo.id, { file, url: '' });
      change(entry, [{ op: 'photo.add', photo }]);
      return photo;
    }),
    photoUrl(id, photoId) {
      const entry = sites.get(id);
      const picture = entry?.site.photos.some((p) => p.id === photoId) ? entry.pictures.get(photoId) : undefined;
      if (!picture) return '';
      return picture.url ||= URL.createObjectURL(picture.file);
    },
    setShare: answer((id, { on, details, fresh }) => {
      const entry = open(id);
      entry.share = { on, made: true, details, code: fresh ? newId('sample') : entry.share.code };
      return shareOf(entry);
    }),

    credentials: answer(() => [...credentials.values()].sort(byName)),
    addCredential: answer((c) => {
      const { siteId = null, ...given } = check(NewCredential, c);
      if (siteId) open(siteId);
      // Only what is safe to show is kept. There is nothing here to use the rest on.
      const hint = given.type === 'unifi' ? given.address.replace(/^.*@/, '') : given.type === 'snmp-v3' ? `user ${given.user}` : '';
      const made: Credential = { id: newId('login'), name: given.name, type: given.type, siteId, hint, createdAt: nowIso(), lastUsedAt: null };
      credentials.set(made.id, made);
      return made;
    }),
    removeCredential: answer((id) => {
      if (!credentials.delete(id)) throw gone('That saved login has already been removed.');
      for (const entry of sites.values()) {
        const { watch } = entry.live;
        if (watch.request?.credentialIds.includes(id)) setLive(entry, { ...entry.live, watch: { ...watch, request: forWatch(entry, watch.request) } });
      }
    }),
    testCredential: answer((id) => {
      if (!credentials.has(id)) throw gone('That saved login isn’t here any more. Choose another one.');
      return { ok: false, message: 'This is the sample, so there is no real network to try this login on. Farend on your own computer can try it on yours.' };
    }),

    probes: answer((id) => [...open(id).probes].sort(byName)),
    addProbe: answer((id, name) => {
      const entry = open(id);
      const probe: Probe = { id: newId('h'), name: check(routes.addProbe.body!, { name }).name, siteId: id, createdAt: nowIso(), lastReportAt: null, machine: '' };
      entry.probes = [...entry.probes, probe];
      return { probe, token: `sample-only-${newId('x')}` };
    }),
    removeProbe: answer((id, probeId) => {
      const entry = open(id);
      if (!entry.probes.some((p) => p.id === probeId)) throw gone('That helper has already been removed.');
      entry.probes = entry.probes.filter((p) => p.id !== probeId);
    }),

    equipment: answer(() => [...equipment.values()].sort((a, b) => a.id.localeCompare(b.id))),
    saveEquipment: answer((t) => {
      const made: Template = { ...check(Template, t), custom: true };
      if (LIBRARY.some((x) => x.id === made.id)) throw new BackendError('exists', 'That is one of Farend’s own equipment types. Save yours under a new name.');
      equipment.set(made.id, made);
      return made;
    }),
    removeEquipment: answer((id) => { if (!equipment.delete(id)) throw gone('That equipment type has already been removed.'); }),

    search: answer((q) => searchSites([...sites.values()], q, PAGE)),
  };
}

/* ------------------------------------------------------------------ photos inside a file */

// Done by hand because the page isn't allowed to fetch() from data: addresses.
async function toDataUrl(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 32_768) text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  return `data:${file.type};base64,${btoa(text)}`;
}

function fromDataUrl(url: string | undefined): Blob {
  if (!url) throw bad('This file lists a photo that isn’t inside it, so it may be damaged. Try another copy of the file.');
  const [, type, data] = /^data:(image\/(?:jpeg|png|webp));base64,(.*)$/s.exec(url) ?? [];
  try {
    if (type) return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type });
  } catch { /* not base64 after all */ }
  throw bad('One of the photos in this file is damaged. Try another copy of the file.');
}
