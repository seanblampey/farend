// One open site: the record, what the network says, what is selected, and instant edits with undo.
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { checkShape } from '../../shared/checking.ts';
import type { Target } from '../../shared/live.ts';
import { lookup, portInfo } from '../../shared/lookup.ts';
import { newId } from '../../shared/make.ts';
import { OpError } from '../../shared/ops.ts';
import { describeOps } from '../../shared/ops.words.ts';
import type { PastChange } from '../../shared/past-change.ts';
import { Ops, type Activity, type Op, type ScanRequest, type Share, type Site, type SiteEvent, type SiteLive } from '../../shared/schema.ts';
import { pathToInternet, wholeRun } from '../../shared/trace.ts';
import { count } from '../../shared/words.ts';
import { say, unsay } from '../ui/Toast.tsx';
import { BackendError, type Backend } from './backend.ts';
import { followScan, type ScanState } from './follow-scan.ts';
import { openLine } from './line.ts';
import { openRecord, type Mine } from './open-record.ts';
import { pastStep, wayBack, wayBackWords, type Step } from './undo.ts';
import { sameTarget } from './where.ts';

export type Mode = 'look' | 'edit' | 'connect';

export type SiteState = ScanState & {
  site: Site;
  live: SiteLive;
  share: Share;
  /** False while live updates have dropped out. */
  linked: boolean;
  /** Changes the server hasn't answered yet. `site` has them already. */
  saving: number;
  /** True while those can't get through. They are kept, and tried again until they do. */
  stuck: boolean;

  selected: Target | null;
  /** Somebody got to it with the arrow keys, moving along a list, and may only be passing by. */
  along: boolean;
  /** Lights on shows the gear; lights off shows the traffic. */
  lights: boolean;
  mode: Mode;
  /** null shows every rack. */
  rackId: string | null;

  /** What this person did on this visit and can take back, newest last. */
  undos: Step[];
  redos: Step[];

  select: (t: Target | null, along?: boolean) => void;
  setLights: (on: boolean) => void;
  setMode: (m: Mode) => void;
  showRack: (id: string | null) => void;
  /**
   * Makes a change at once and saves it in the background. Resolves true when it is saved, or is taking a while (it is kept until
   * it gets through), and false when it was refused (the reason has already been shown). `said` is the message to show, e.g. 'Added to the record'.
   */
  change: (ops: Op[], said?: string) => Promise<boolean>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  /** Goes back on a change from the history, whoever made it and however long ago. It is a change of mine, so it can be undone like any other. */
  undoPast: (a: Activity, past: PastChange) => Promise<void>;
  setShare: (s: Share) => void;
  /** Starts a scan of the network. Throws when it is turned down. */
  startScan: (r: ScanRequest) => Promise<void>;
  /** Fetches everything again. */
  reload: () => Promise<void>;
  /** Shows a live change before the server confirms it, e.g. hiding a host. */
  patchLive: (fn: (l: SiteLive) => SiteLive) => void;
};
export type SiteStore = UseBoundStore<StoreApi<SiteState>> & { close: () => void };

/** The most that one request may hold. */
const AT_ONCE = 5000;
const STEPS = 50;
/** How often to fetch the whole site while live updates can't get through, and while something is missing here although they do. */
const WAITS = { cutOff: [500, 60_000], behind: [250, 10_000] } as const;
const isSeen = (): boolean => typeof document === 'undefined' || document.visibilityState === 'visible';
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** `onGone` is told once if the site turns out to have been removed. Nothing more is asked about it after that. */
export function createSiteStore(backend: Backend, first: { site: Site; live: SiteLive; share: Share }, onGone: () => void = () => {}): SiteStore {
  const siteId = first.site.id;
  const record = openRecord(first.site);
  const scans = followScan(() => store.getState(), (s) => store.setState(s));
  let isClosed = false;
  let isUp = true;
  /** How often live updates have dropped out, and whether something may have been missed since. */
  let drops = 0;
  let isStale = false;

  const store = create<SiteState>()((set, get) => {
    /* ---------------------------------------------------------------- my changes */

    /** What an undo or a redo goes back on, and which list that step came from. */
    const goesBackOn = new Map<Mine, { step: Step; from: 'undos' | 'redos' }>();
    /** Whether one was refused since Farend stopped answering. */
    let hasLost = false;
    const line = openLine({
      post: async (c) => {
        // When only the answer got lost, live updates may have told us already that the server has it.
        if (c.version === null) record.saved(c.id, (await backend.change(siteId, c.ops, c.id)).version);
        goesBackOn.delete(c);
        show();
        if (record.isBehind()) catchUp(WAITS.behind[0]); // live updates may be about to say what came before it
      },
      onCount: (saving, stuck) => {
        if (get().stuck && !stuck) { if (hasLost) unsay('stuck'); else say('Everything is saved now.', { about: 'stuck' }); }
        set({ saving, stuck });
      },
      onStuck: (isAway) => {
        hasLost = false;
        say(`Farend ${isAway ? 'isn’t answering' : 'is very busy'}. Your changes are kept on this page and saved as soon as they can be, so leave it open.`, { tone: 'bad', about: 'stuck' });
      },
      onRefused: (c, problem, wasKept) => {
        hasLost = true;
        const { undos, redos } = get();
        const mine = [...undos, ...redos].find((s) => s.parts.includes(c));
        const back = goesBackOn.get(c);
        const isSignedOut = problem.kind === 'signed-out';
        // None of the others will get through without a sign-in, and an undo of something that was never made has no point.
        const gone = new Set(isSignedOut ? [c, ...line.waiting()] : [c]);
        for (const w of line.waiting()) if (goesBackOn.get(w)?.step.parts.some((p) => gone.has(p))) gone.add(w);
        for (const g of gone) { line.drop(g); record.drop(g.id); goesBackOn.delete(g); }
        const isWhole = (s: Step): boolean => !s.parts.some((p) => gone.has(p));
        const lists = { undos: undos.filter(isWhole), redos: redos.filter(isWhole) };
        // What couldn't be undone is still there to be undone.
        if (back && isWhole(back.step) && !lists[back.from].includes(back.step)) lists[back.from] = [...lists[back.from], back.step].sort((a, b) => a.at - b.at);
        show(lists);
        const why = isSignedOut ? `You have been signed out. Sign in, then make ${gone.size > 1 ? 'them' : 'that change'} again.` : problem.message;
        const what = gone.size > 1 && isSignedOut ? count(gone.size, 'change') : mine && lower(mine.label);
        const how = back ? (back.from === 'undos' ? 'Not undone' : 'Not done again') : wasKept || isSignedOut ? 'Not saved' : '';
        say(how && what ? `${how}: ${what}. ${why}` : why, { tone: 'bad' });
        if (!isClosed) void get().reload().catch(() => {}); // the reason may be something this page doesn't know yet
      },
    });
    /** Shows the record as it is now. */
    const show = (more: Partial<SiteState> = {}): void => {
      const site = record.site();
      set((s) => ({ ...more, ...(site === s.site ? {} : { site, ...keepSelection(site, s.selected) }) }));
    };

    let steps = 0;
    /** Makes a list of changes of any length, in parts that fit in a request. */
    const addAll = (ops: Op[]): Mine[] => {
      const parts: Mine[] = [];
      for (let i = 0; i < ops.length; i += AT_ONCE) parts.push(record.add(newId('c'), ops.slice(i, i + AT_ONCE)));
      return parts;
    };
    /** Sends them, and says what came of it once they are saved. */
    const sendAll = async (parts: Mine[], text: string, isFine: boolean): Promise<void> => {
      const ends = await Promise.all(parts.map((c) => line.add(c)));
      if (ends.every((e) => e === 'saved')) say(text, { about: 'change', tone: isFine ? 'plain' : 'bad' });
    };
    const goBack = (from: 'undos' | 'redos') => async (): Promise<void> => {
      const step = get()[from].at(-1);
      if (!step) return;
      const way = wayBack(step, get().site);
      const { text, isAll } = wayBackWords(step, way, from === 'redos');
      set((s) => ({ [from]: s[from].filter((x) => x !== step) }));
      const parts = addAll(way.ops);
      for (const c of parts) goesBackOn.set(c, { step, from });
      const back: Step = { label: step.label, parts, at: ++steps };
      show(!parts.length ? {} : from === 'undos' ? { redos: [...get().redos, back] } : { undos: [...get().undos, back] });
      await sendAll(parts, text, isAll);
    };

    /* ---------------------------------------------------------------- whole copies */

    let asked = 0;
    let taken = 0;
    const reload = async (): Promise<void> => {
      const mine = ++asked;
      const heldSince = isUp ? drops : -1;
      const knew = record.newest();
      const { live, share } = get();
      const fresh = await backend.site(siteId).catch((e) => { if (e instanceof BackendError && e.kind === 'not-found') gone(); throw e; });
      line.hurry();
      record.take(fresh.site, knew);
      const isLatest = mine > taken;
      if (isLatest) { taken = mine; if (heldSince === drops) isStale = false; }
      // Whatever has come in or been set here since asking is newer than the copy.
      show(isLatest ? { ...(get().live === live ? { live: fresh.live } : {}), ...(get().share === share ? { share: fresh.share } : {}) } : {});
      scans.caughtUp(isUp);
    };

    return {
      ...first, linked: true, saving: 0, stuck: false, scan: null, scanAsked: [], scanEnded: null,
      selected: null, along: false, lights: true, mode: 'look', rackId: null, undos: [], redos: [],
      select: (t, along = false) => { if (!sameTarget(t, get().selected)) set({ selected: t, along }); },
      setLights: (lights) => set({ lights, ...(lights ? {} : { mode: 'look' as const }) }),
      setMode: (mode) => set({ mode, ...(mode === 'look' ? {} : { lights: true }) }),
      showRack: (rackId) => set({ rackId }),
      change: async (ops, said) => {
        if (!ops.length) return true;
        const before = get().site;
        const checked = checkShape(Ops, ops); // tidied just as the server will tidy it, so that both hold the same
        if (!checked.ok) { say(checked.message, { tone: 'bad' }); return false; }
        let c: Mine;
        try { c = record.add(newId('c'), checked.value); } catch (e) {
          if (!(e instanceof OpError)) throw e;
          say(e.message, { tone: 'bad' });
          return false;
        }
        const step: Step | null = c.undo.length ? { label: describeOps(before, c.after, c.ops), parts: [c], at: ++steps } : null;
        show(step ? { undos: [...get().undos, step].slice(-STEPS), redos: [] } : {});
        const end = await line.add(c);
        if (end !== 'saved') return end === 'kept';
        // Only the newest change can be undone, so its message takes the place of the one before.
        if (said) say(said, step ? { about: 'change', action: { label: 'Undo', run: () => { if (get().undos.at(-1) === step) void get().undo(); } } } : {});
        else if (step) unsay('change');
        return true;
      },
      undo: goBack('undos'),
      redo: goBack('redos'),
      undoPast: async (a, past) => {
        const before = get().site;
        const step = pastStep(a, past);
        const way = wayBack(step, before);
        const { text, isAll } = wayBackWords(step, way, false);
        const parts = addAll(way.ops);
        const mine = parts.at(-1);
        show(mine ? { undos: [...get().undos, { label: describeOps(before, mine.after, way.ops), parts, at: ++steps }].slice(-STEPS), redos: [] } : {});
        await sendAll(parts, text, isAll || parts.length > 0); // what has to stay as it is was said before this was agreed to
      },
      setShare: (share) => set({ share }),
      startScan: async (r) => {
        scans.ask(r.targets);
        try { await backend.startScan(siteId, r); } catch (e) { scans.turnedDown(); throw e; }
      },
      reload,
      patchLive: (fn) => set((s) => ({ live: fn(s.live) })),
    };
  });

  /* ------------------------------------------------------------------ keeping up with everybody else */

  let looking: ReturnType<typeof setTimeout> | undefined;
  let due = Infinity;
  let isLooking = false;
  /**
   * Fetches the whole site until nothing is missing here. It goes on for as long as live updates can't get through, which
   * also finds out why: the site may be gone, or the sign-in over.
   */
  function catchUp(wait: number): void {
    if (isClosed || isLooking || Date.now() + wait >= due) return;
    clearTimeout(looking);
    due = Date.now() + wait;
    looking = setTimeout(async () => {
      due = Infinity;
      if (isUp && !isStale && !record.isBehind()) return; // live updates have filled the gap
      isLooking = true;
      if (isSeen()) await store.getState().reload().catch(() => {});
      isLooking = false;
      const [least, most] = isUp ? WAITS.behind : WAITS.cutOff;
      if (!isUp || isStale || record.isBehind()) catchUp(Math.min(Math.max(wait * 2, least), most));
    }, wait);
  }
  const onEvent = (e: SiteEvent): void => {
    if (e.type === 'live') store.setState({ live: e.live });
    else if (e.type === 'scan' || e.type === 'scan-ended') scans.hear(e);
    else if (e.type === 'ops') {
      record.hear(e.version, e.ops, e.from);
      const site = record.site();
      if (site !== store.getState().site) store.setState((s) => ({ site, ...keepSelection(site, s.selected) }));
      if (record.isBehind()) catchUp(0); // they come in order, so one that isn't here by now was missed
    }
  };
  const stop = backend.listen(siteId, onEvent, (up) => {
    const isBack = up && !isUp;
    isUp = up;
    if (!up) { isStale = true; drops++; scans.dropped(); }
    store.setState({ linked: up });
    if (isBack) catchUp(0); else if (!up) catchUp(WAITS.cutOff[0]);
  });
  function close(): void { isClosed = true; clearTimeout(looking); scans.close(); stop(); }
  function gone(): void { if (!isClosed) { close(); onGone(); } }
  return Object.assign(store, { close });
}

/** The same thing if it is still in the record, the device for a port that isn't, or null. */
export function stillThere(site: Site, t: Target | null): Target | null {
  if (!t || t.type === 'site' || t.type === 'host') return t;
  if (t.type !== 'port') return lookup(site)[t.type].has(t.id) ? t : null;
  if (portInfo(site, t.deviceId, t.portId)) return t;
  return lookup(site).device.has(t.deviceId) ? { type: 'device', id: t.deviceId } : null;
}
/** Lets go of a selection that no longer exists. */
const keepSelection = (site: Site, selected: Target | null): { selected: Target | null } => ({ selected: stillThere(site, selected) });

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
