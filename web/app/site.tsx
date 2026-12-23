// Opens a site and hands it to everything inside.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useSearch } from 'wouter';
import { suggestions, type Suggestion } from '../../shared/live.ts';
import type { Site, SiteLive } from '../../shared/schema.ts';
import { Button, ButtonLink, Empty, Waiting, say } from '../ui/index.ts';
import type { BackendError } from './backend.ts';
import { asBackendError, useSession } from './session.tsx';
import { createSiteStore, stillThere, type SiteState, type SiteStore } from './site-store.ts';
import { siteLink, textToTarget, type Section } from './where.ts';

const Context = createContext<SiteStore | null>(null);

/** `around` frames the messages shown while the site is opening or could not be opened. */
export function SiteProvider({ id, around = (x) => x, children }: { id: string; around?: (content: ReactNode) => ReactNode; children: ReactNode }) {
  const { backend } = useSession();
  const [store, setStore] = useState<SiteStore | null>(null);
  const [problem, setProblem] = useState<BackendError | null>(null);
  /** What the site was called, once somebody has removed it from under us. */
  const [gone, setGone] = useState('');
  const [tries, setTries] = useState(0);
  const [path, go] = useLocation();
  const search = useSearch();
  const at = new URLSearchParams(search).get('at');
  useEffect(() => {
    let current = true;
    let opened: SiteStore | null = null;
    setStore(null);
    setProblem(null);
    setGone('');
    backend.site(id).then((bundle) => {
      if (!current) return;
      opened = createSiteStore(backend, bundle, () => { if (current) setGone(opened?.getState().site.name ?? bundle.site.name); });
      setStore(() => opened);
    }, (e) => { if (current) setProblem(asBackendError(e)); });
    return () => { current = false; opened?.close(); };
  }, [backend, id, tries]);
  // A link such as '?at=port.core.lan-17' selects that thing. It may be an old link, or on a sign that has been on a door for years.
  useEffect(() => {
    const t = textToTarget(at);
    if (!store || !t) return;
    const found = stillThere(store.getState().site, t);
    store.getState().select(found);
    if (found) return;
    say('That link is about something that is no longer in the record.', { tone: 'bad' });
    const rest = new URLSearchParams(search);
    rest.delete('at');
    go(rest.size ? `${path}?${rest}` : path, { replace: true });
  }, [store, at]);

  if (gone) return around(<Empty alone title={`${gone} has been removed`} actions={<ButtonLink look="main" to="/sites">See all sites</ButtonLink>}>Somebody removed this site while you had it open. An admin can bring it back from a saved file or a backup.</Empty>);
  if (problem) {
    return around(problem.kind === 'not-found'
      ? <Empty alone title="That site isn’t here" actions={<ButtonLink look="main" to="/sites">See all sites</ButtonLink>}>It may have been removed, or the address may be wrong.</Empty>
      : <Empty alone title="The site didn’t open" actions={<Button look="main" onClick={() => setTries((n) => n + 1)}>Try again</Button>}>{problem.message}</Empty>);
  }
  if (!store) return around(<Waiting>Opening the site</Waiting>);
  return <Context value={store}>{children}</Context>;
}

/** Reads from the open site: `const site = useSite((s) => s.site)`. Pick small pieces so pages redraw only when they need to. */
export function useSite<T>(pick: (s: SiteState) => T): T {
  const store = useContext(Context);
  if (!store) throw new Error('useSite needs a SiteProvider above it');
  return store(pick);
}
/** The store itself, for reading or acting outside a render. */
export function useSiteStore(): SiteStore {
  const store = useContext(Context);
  if (!store) throw new Error('useSiteStore needs a SiteProvider above it');
  return store;
}
// Several parts of a page ask for the same list, and working it out looks at everything, so the last answer is kept.
let last: { site: Site; live: SiteLive; list: Suggestion[] } | null = null;
/** What is worth a look right now, most important first. */
export function useSuggestions(): Suggestion[] {
  const site = useSite((s) => s.site);
  const live = useSite((s) => s.live);
  if (last?.site !== site || last.live !== live) last = { site, live, list: suggestions(site, live) };
  return last.list;
}

/** Keeps the address in step with what is selected, so it can be copied, bookmarked or reloaded. */
export function useSelectionInAddress(section: Section): void {
  const id = useSite((s) => s.site.id);
  const selected = useSite((s) => s.selected);
  const [, go] = useLocation();
  const before = useRef(selected);
  useEffect(() => {
    if (before.current === selected) return; // when first opened, the address says what to select and not the other way round
    before.current = selected;
    go(siteLink(id, section, selected), { replace: true });
  }, [selected, id, section, go]);
}

/** Can this person change the open site? */
export const useCanEdit = (): boolean => useSession().can('editor');
