// Who is using Farend, where its data comes from, and what they may do.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppState, Role, User } from '../../shared/schema.ts';
import { ROLES } from '../../shared/words.ts';
import { say } from '../ui/index.ts';
import { asBackendError, type Backend, type BackendError } from './backend.ts';
import { noticing } from './notice.ts';

type Session = {
  backend: Backend;
  app: AppState | null;
  problem: BackendError | null;
  user: User | null;
  /** Whether somebody was signed in on this page until a moment ago, and is out without having asked to be. */
  wasPutOut: boolean;
  /** True when this person may do things that need `role`. */
  can: (role: Role) => boolean;
  /** Asks the server again: after signing in or out, or after changing settings. */
  refresh: () => Promise<void>;
};
const Context = createContext<Session | null>(null);
const RANK: Record<Role, number> = { viewer: 0, editor: 1, admin: 2 };

export function SessionProvider({ backend, children }: { backend: Backend; children: ReactNode }) {
  const [app, setApp] = useState<AppState | null>(null);
  const [problem, setProblem] = useState<BackendError | null>(null);
  const [wasPutOut, setPutOut] = useState(false);
  /** Who was signed in when we last asked. */
  const last = useRef<User | null>(null);
  const refresh = useCallback(async () => {
    try {
      const now = await backend.state();
      const [was, is] = [last.current, now.user];
      last.current = is;
      if (is) setPutOut(false); else if (was) setPutOut(true);
      if (is && was?.id === is.id && was.role !== is.role) say(`You’re now ${ROLES[is.role].one}. ${ROLES[is.role].you}`, { about: 'role' });
      setApp((before) => (JSON.stringify(before) === JSON.stringify(now) ? before : now));
      setProblem(null);
    } catch (e) { setProblem(asBackendError(e)); }
  }, [backend]);
  useEffect(() => {
    void refresh();
    // A page nobody was looking at may have missed the news, and only the pages of a site get any.
    const onSight = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onSight);
    return () => document.removeEventListener('visibilitychange', onSight);
  }, [refresh]);
  // Signed out without having asked for it, they get the sign-in page, which says so.
  const watched = useMemo(() => noticing(backend, { onChange: () => void refresh(), onSignOut: () => { last.current = null; } }), [backend, refresh]);
  const value = useMemo<Session>(() => {
    let user = app?.user ?? null;
    // While building: sessionStorage.setItem('farend-as', 'viewer') shows every page the way a viewer sees it.
    if (import.meta.env.DEV && user) user = { ...user, role: (sessionStorage.getItem('farend-as') as Role | null) ?? user.role };
    return { backend: watched, app, problem, user, wasPutOut, refresh, can: (role) => !!user && RANK[user.role] >= RANK[role] };
  }, [watched, app, problem, wasPutOut, refresh]);
  return <Context value={value}>{children}</Context>;
}

export function useSession(): Session {
  const s = useContext(Context);
  if (!s) throw new Error('useSession needs a SessionProvider above it');
  return s;
}

export { asBackendError };

/** Loads something once, with the three states every screen has to show. `reload` fetches again without blanking the page. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]): { data: T | null; problem: BackendError | null; reload: () => Promise<void>; set: (v: T) => void } {
  const [data, set] = useState<T | null>(null);
  const [problem, setProblem] = useState<BackendError | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps);
  const reload = useCallback(async () => {
    try { set(await run()); setProblem(null); } catch (e) { setProblem(asBackendError(e)); }
  }, [run]);
  useEffect(() => {
    let current = true;
    run().then((v) => { if (current) { set(v); setProblem(null); } }, (e) => { if (current) setProblem(asBackendError(e)); });
    return () => { current = false; };
  }, [run]);
  return { data, problem, reload, set };
}
