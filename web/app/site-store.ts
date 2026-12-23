// One open site: the record, what the network says, what is selected, and instant edits with undo.
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { sortStages } from './stages.ts';
import type { Target } from '../../shared/live.ts';
import { lookup } from '../../shared/lookup.ts';
import { OpError, applyOps, describeOps } from '../../shared/ops.ts';
import type { Op, Share, Site, SiteEvent, SiteLive, Stage } from '../../shared/schema.ts';
import { pathToInternet, wholeRun } from '../../shared/trace.ts';
import { say, unsay } from '../ui/Toast.tsx';
import { BackendError, type Backend } from './backend.ts';
import { sameTarget } from './where.ts';

export type Step = { label: string; ops: Op[] };
export type ScanView = { id: string; /** Where it is looking. */ targets: string[]; stages: Stage[]; found: number; recent: string[] };
export type Mode = 'look' | 'edit' | 'connect';

export type SiteState = {
  site: Site;
  live: SiteLive;
  share: Share;
  /** False while live updates have dropped out. */
  linked: boolean;
  /** Changes still on their way to the server. */
  saving: number;
  scan: ScanView | null;
  scanEnded: { ok: boolean; message: string; at: number } | null;

  selected: Target | null;
  /** Lights on shows the gear; lights off shows the traffic. */
  lights: boolean;
  mode: Mode;
  /** null shows every rack. */
  rackId: string | null;

  undos: Step[];
  redos: Step[];

  select: (t: Target | null) => void;
  setLights: (on: boolean) => void;
  setMode: (m: Mode) => void;
  showRack: (id: string | null) => void;
  /**
   * Makes a change at once and saves it in the background. Resolves true when it is saved, false when it was refused
   * (the reason has already been shown). `said` is the message to show, e.g. 'Added to the record'.
   */
  change: (ops: Op[], said?: string) => Promise<boolean>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  setShare: (s: Share) => void;
  /** Fetches everything again. */
  reload: () => Promise<void>;
  /** Shows a live change before the server confirms it, e.g. hiding a host. */
  patchLive: (fn: (l: SiteLive) => SiteLive) => void;
};
export type SiteStore = UseBoundStore<StoreApi<SiteState>> & { close: () => void };

const FIRST_ASK = 500;
const LONGEST_ASK = 60_000;
const isSeen = (): boolean => typeof document === 'undefined' || document.visibilityState === 'visible';

/** `onGone` is told once if the site turns out to have been removed. Nothing more is asked about it after that. */
export function createSiteStore(backend: Backend, first: { site: Site; live: SiteLive; share: Share }, onGone: () => void = () => {}): SiteStore {
  const siteId = first.site.id;
  let queue: Promise<unknown> = Promise.resolve();
  /** Done when every change made so far has been saved or refused, and can be undone. */
  let settled: Promise<unknown> = Promise.resolve();
  const settle = <T,>(work: () => Promise<T>): Promise<T> => { const job = work(); settled = Promise.all([settled, job.catch(() => {})]); return job; };

  const store = create<SiteState>()((set, get) => {
    /** Applies here first, then sends. If the server says no, puts back the true record and explains. */
    const send = async (ops: Op[]): Promise<Op[] | null> => {
      let undo: Op[];
      try {
        const done = applyOps(get().site, ops);
        undo = done.undo;
        set((s) => ({ site: done.site, saving: s.saving + 1, ...keepSelection(done.site, s.selected) }));
      } catch (e) {
        say(e instanceof OpError ? e.message : 'That change could not be made.', { tone: 'bad' });
        return null;
      }
      const expected = get().site.version;
      const job = queue.then(() => backend.change(siteId, ops));
      queue = job.catch(() => {});
      try {
        const { version } = await job;
        set((s) => ({ saving: s.saving - 1 }));
        if (version !== expected && get().saving === 0) await get().reload();
        return undo;
      } catch (e) {
        set((s) => ({ saving: s.saving - 1 }));
        say(e instanceof BackendError ? e.message : 'That change could not be saved.', { tone: 'bad' });
        await get().reload().catch(() => {});
        return null;
      }
    };
    return {
      ...first, linked: true, saving: 0, scan: null, scanEnded: null,
      selected: null, lights: true, mode: 'look', rackId: null, undos: [], redos: [],
      select: (t) => { if (!sameTarget(t, get().selected)) set({ selected: t }); },
      setLights: (lights) => set({ lights, ...(lights ? {} : { mode: 'look' as const }) }),
      setMode: (mode) => set({ mode, ...(mode === 'look' ? {} : { lights: true }) }),
      showRack: (rackId) => set({ rackId }),
      change: (ops, said) => settle(async () => {
        if (!ops.length) return true;
        const before = get().site;
        const undo = await send(ops);
        if (!undo) return false;
        if (!undo.length) { if (said) say(said); return true; }
        const step: Step = { label: describeOps(before, applySafely(before, ops), ops), ops: undo };
        set((s) => ({ undos: [...s.undos.slice(-49), step], redos: [] }));
        // Only the newest change can be undone, so its message takes the place of the one before.
        if (said) say(said, { about: 'change', action: { label: 'Undo', run: () => { if (get().undos.at(-1) === step) void get().undo(); } } });
        else unsay('change');
        return true;
      }),
      undo: async () => {
        await settled; // a change still being saved is the newest one
        const step = get().undos.at(-1);
        if (!step) return;
        set((s) => ({ undos: s.undos.slice(0, -1) }));
        await settle(async () => {
          const redo = await send(step.ops);
          if (redo) { set((s) => ({ redos: [...s.redos, { label: step.label, ops: redo }] })); say(`Undone: ${lower(step.label)}`, { about: 'change' }); }
        });
      },
      redo: async () => {
        await settled;
        const step = get().redos.at(-1);
        if (!step) return;
        set((s) => ({ redos: s.redos.slice(0, -1) }));
        await settle(async () => {
          const undo = await send(step.ops);
          if (undo) { set((s) => ({ undos: [...s.undos, { label: step.label, ops: undo }] })); say(`Done again: ${lower(step.label)}`, { about: 'change' }); }
        });
      },
      setShare: (share) => set({ share }),
      reload: async () => {
        const fresh = await backend.site(siteId).catch((e) => { if (e instanceof BackendError && e.kind === 'not-found') gone(); throw e; });
        set((s) => (s.saving > 0 ? { live: fresh.live, share: fresh.share } : { ...fresh, ...keepSelection(fresh.site, s.selected) }));
      },
      patchLive: (fn) => set((s) => ({ live: fn(s.live) })),
    };
  });

  const onEvent = (e: SiteEvent): void => {
    const { site, reload } = store.getState();
    if (e.type === 'live') store.setState({ live: e.live });
    else if (e.type === 'scan') store.setState({ scan: { id: e.scanId, targets: e.targets, stages: sortStages(e.stages), found: e.found, recent: e.recent }, scanEnded: null });
    else if (e.type === 'scan-ended') store.setState({ scan: null, scanEnded: { ok: e.ok, message: e.message, at: Date.now() } });
    else if (e.version > site.version) {
      // Someone else's change. If we have missed one in between, fetch the lot.
      if (e.version !== site.version + 1 || store.getState().saving > 0) { void reload().catch(() => {}); return; }
      try { const done = applyOps(site, e.ops); store.setState((s) => ({ site: done.site, ...keepSelection(done.site, s.selected) })); } catch { void reload().catch(() => {}); }
    }
  };
  let dropped = false;
  let closed = false;
  let asking: ReturnType<typeof setTimeout> | undefined;
  /** While live updates can't get through, the page asks now and then instead. That also finds out why: the site may be gone, or the sign-in over. */
  const askLater = (wait: number): void => {
    clearTimeout(asking);
    asking = setTimeout(async () => {
      if (isSeen()) await store.getState().reload().catch(() => {});
      if (dropped && !closed) askLater(Math.min(wait * 2, LONGEST_ASK));
    }, wait);
  };
  const stop = backend.listen(siteId, onEvent, (up) => {
    // A scan may have ended while we weren't listening. One that is still going says so again straight away.
    store.setState({ linked: up, ...(up && dropped ? { scan: null } : {}) });
    if (up) { clearTimeout(asking); if (dropped) void store.getState().reload().catch(() => {}); } else if (!dropped) askLater(FIRST_ASK);
    dropped = !up;
  });
  const close = (): void => { closed = true; clearTimeout(asking); stop(); };
  const gone = (): void => { if (!closed) { close(); onGone(); } };
  return Object.assign(store, { close });
}

const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
const applySafely = (site: Site, ops: Op[]): Site => { try { return applyOps(site, ops).site; } catch { return site; } };

/** Lets go of a selection that no longer exists. */
function keepSelection(site: Site, t: Target | null): { selected: Target | null } {
  const l = lookup(site);
  const there = !t || t.type === 'site' || t.type === 'host'
    || (t.type === 'rack' && l.rack.has(t.id)) || (t.type === 'device' && l.device.has(t.id)) || (t.type === 'cable' && l.cable.has(t.id)) || (t.type === 'port' && l.device.has(t.deviceId));
  return { selected: there ? t : null };
}

/** The cables to light up for what is selected: the whole run of a port, a cable or something out in the building; with the lights off, any device's way to the internet. */
export function followedCables(site: Site, t: Target | null, lights: boolean): string[] | null {
  if (!t) return null;
  const run = t.type === 'cable' ? wholeRun(site, { cableId: t.id }) : t.type === 'port' ? wholeRun(site, { deviceId: t.deviceId, portId: t.portId }) : null;
  if (run) return run.cables.length ? run.cables : null;
  if (t.type !== 'device') return null;
  if (!lights) { const { cables } = pathToInternet(site, t.id); return cables.length ? cables : null; }
  // Something out in the building can't be seen in a rack, but the way its cables come in can.
  if (lookup(site).device.get(t.id)?.place.type === 'rack') return null;
  const cables = [...new Set((lookup(site).cablesOf.get(t.id) ?? []).flatMap((c) => wholeRun(site, { cableId: c.id }).cables))];
  return cables.length ? cables : null;
}
