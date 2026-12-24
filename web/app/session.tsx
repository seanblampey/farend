// Who is using Farend, where its data comes from, and what they may do.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppState, Role, User } from '../../shared/schema.ts';
import { BackendError, asBackendError, type Backend } from './backend.ts';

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
  const isIn = useRef(false);
  const refresh = useCallback(async () => {
    try {
      const now = await backend.state();
      if (now.user) setPutOut(false); else if (isIn.current) setPutOut(true);
      isIn.current = !!now.user;
      setApp(now);
      setProblem(null);
    } catch (e) { setProblem(asBackendError(e)); }
  }, [backend]);
  useEffect(() => { void refresh(); }, [refresh]);
  // If the sign-in runs out while working, any refused call brings the sign-in page up.
  const watched = useMemo(() => new Proxy(backend, {
    get(from, name) {
      const member: unknown = Reflect.get(from, name);
      if (typeof member !== 'function' || name === 'state' || name === 'signIn') return typeof member === 'function' ? member.bind(from) : member;
      return (...args: unknown[]) => {
        if (name === 'signOut') isIn.current = false; // they asked for it, so there is nothing to explain
        const reply: unknown = member.apply(from, args);
        if (reply instanceof Promise) reply.catch((e) => { if (e instanceof BackendError && e.kind === 'signed-out') void refresh(); });
        return reply;
      };
    },
  }), [backend, refresh]);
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
