// What the QR code on a rack door opens: no sign-in, nothing to change, nothing to learn.
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'wouter';
import { lookup } from '../../../shared/lookup.ts';
import type { Site } from '../../../shared/schema.ts';
import type { BackendError } from '../../app/backend.ts';
import { SessionProvider, asBackendError, useLoad, useSession } from '../../app/session.tsx';
import { SiteProvider, useSiteStore } from '../../app/site.tsx';
import { timeOfDay } from '../../app/time.ts';
import { textToTarget } from '../../app/where.ts';
import { Button, ButtonLink, Empty, Waiting, useTitle } from '../../ui/index.ts';
import { Bar, ViewOnly } from './Bar.tsx';
import { openedWith, startAt, type Opened, type Start } from './door.ts';
import { Look } from './Look.tsx';
import s from './shared.module.css';
import { OURS, isOurs } from './useAddress.ts';

const EVERY = 60_000;

export function SharedPage() {
  const { backend } = useSession();
  const [path, go] = useLocation();
  const { data, problem, reload } = useLoad(() => backend.site(''), [backend]);
  const [gone, setGone] = useState<BackendError | null>(null);
  const opened = useMemo(() => data && openedWith(backend, data), [backend, data]);
  const start = useMemo(() => data && arrive(data.site, path), [data, path]);
  // A sign can outlive its rack. This page says so in words of its own, so the address stops asking before anything else complains.
  useLayoutEffect(() => { if (start?.missing) go(start.rackId ? `${path}?at=rack.${start.rackId}` : path, { replace: true, state: OURS }); }, [start, path, go]);
  const wrong = gone ?? (data ? null : problem);
  if (wrong) return <Shut problem={wrong} again={async () => { await reload(); setGone(null); }} />;
  if (!data || !opened || !start) return <Opening />;
  return (
    <SessionProvider backend={opened}>
      <SiteProvider id={data.site.id} around={() => <Opening />}><Open first={data} start={start} onGone={setGone} /></SiteProvider>
    </SessionProvider>
  );
}

/** Everything a code opens, kept up to date for as long as someone is looking. */
function Open({ first, start, onGone }: { first: Opened; start: Start; onGone: (e: BackendError) => void }) {
  const stale = useNews(onGone);
  if (!first.site.racks.length && !first.site.devices.length) {
    return <Plain name={first.site.name} note={<ViewOnly />}><Empty alone title="Nothing here yet">Nobody has written down what is on this network. Come back once whoever looks after it has added the racks.</Empty></Plain>;
  }
  return <Look start={start} stale={stale} />;
}

/** Asks for news once a minute, and at once when the phone is taken out again. Says since when there has been none. */
function useNews(onGone: (e: BackendError) => void): string {
  const store = useSiteStore();
  const [since, setSince] = useState('');
  const ask = useCallback(async () => {
    try { await store.getState().reload(); setSince(''); } catch (e) {
      const problem = asBackendError(e);
      if (problem.kind === 'not-found') onGone(problem);
      else setSince((x) => x || new Date().toISOString());
    }
  }, [store, onGone]);
  useEffect(() => {
    let last = Date.now();
    const look = () => { if (document.visibilityState === 'visible' && Date.now() - last >= EVERY) { last = Date.now(); void ask(); } };
    const now = () => { last = Date.now(); void ask(); };
    const timer = setInterval(look, EVERY / 4);
    document.addEventListener('visibilitychange', look);
    addEventListener('online', now);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); removeEventListener('online', now); };
  }, [ask]);
  return since && `No connection since ${timeOfDay(since)}`;
}

/** Where to start, from the address as it is now. `missing` means it asks for a rack that has left the record. */
function arrive(site: Site, path: string): Start & { missing: boolean } {
  const at = textToTarget(new URLSearchParams(location.search).get('at'));
  const asked = at?.type === 'rack' ? at.id : null;
  if (asked && !isOurs()) remember(path, asked);
  return { ...startAt(site, at, recall(path), isOurs()), missing: !!asked && !lookup(site).rack.has(asked) };
}
const keyFor = (path: string): string => `farend-sign ${path}`;
function recall(path: string): string | null { try { return sessionStorage.getItem(keyFor(path)); } catch { return null; } }
function remember(path: string, rackId: string): void { try { sessionStorage.setItem(keyFor(path), rackId); } catch { /* storage can be switched off */ } }

/** A page with a title of its own in place of a rack. */
const Plain = ({ name, note, children }: { name: string; note?: ReactNode; children: ReactNode }) => (
  <div className={s.app}><Bar name={name} note={note} titled /><main>{children}</main></div>
);

const Opening = () => (
  <div className={s.app}><Bar name="Farend" /><main><div className={s.opening}><Waiting>Opening the rack</Waiting></div></main></div>
);

/** The code opened nothing, or nothing answered. */
function Shut({ problem, again }: { problem: BackendError; again: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const dead = problem.kind === 'not-found';
  const away = problem.kind === 'offline';
  useTitle(dead ? 'This code doesn’t open anything' : 'Not open');
  const retry = async () => { setBusy(true); await again(); setBusy(false); };
  return (
    <Plain name="Farend">
      {dead ? (
        <Empty alone title="This code doesn’t open anything" actions={<ButtonLink to="/sites">Sign in and print a new sign</ButtonLink>}>
          It may have been turned off, or replaced with a newer one. Ask whoever looks after this network. If that is you, a new sign takes a minute.
        </Empty>
      ) : (
        <Empty alone title={away ? 'Farend isn’t answering' : 'The rack didn’t open'} actions={<Button look="main" busy={busy} onClick={() => void retry()}>Try again</Button>}>
          {away ? 'Check that this phone or computer is on the network here, and not on mobile data. Then try again.' : problem.message}
        </Empty>
      )}
    </Plain>
  );
}
