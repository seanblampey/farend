// Which page shows at which address.
import { Component, Suspense, lazy, useEffect, useMemo, type ComponentType, type ReactNode } from 'react';
import { Redirect, Route, Router, Switch, useLocation } from 'wouter';
import { Button, ButtonLink, Empty, Toasts, Waiting, moveOn } from '../ui/index.ts';
import type { Backend } from './backend.ts';
import { createHttpBackend, createSharedBackend } from './http-backend.ts';
import { SessionProvider, useSession } from './session.tsx';
import { Shell, SiteShell } from './Shell.tsx';
import { SiteProvider } from './site.tsx';
import { siteLink, useWhere, type Section } from './where.ts';

const page = <T extends string>(load: () => Promise<Record<T, ComponentType>>, name: T) => lazy(() => load().then((m) => ({ default: m[name] })));

const Front = lazy(() => import('../views/front/Front.tsx').then((m) => ({ default: m.Front })));
const SetupPage = page(() => import('../views/start/SetupPage.tsx'), 'SetupPage');
const SignInPage = page(() => import('../views/start/SignInPage.tsx'), 'SignInPage');
const SharedPage = page(() => import('../views/shared/SharedPage.tsx'), 'SharedPage');
const SitesPage = page(() => import('../views/lists/SitesPage.tsx'), 'SitesPage');
const EquipmentPage = page(() => import('../views/equipment/EquipmentPage.tsx'), 'EquipmentPage');
const SettingsPage = page(() => import('../views/settings/SettingsPage.tsx'), 'SettingsPage');
const Kit = import.meta.env.DEV ? page(() => import('../views/kit/Kit.tsx'), 'Kit') : null;
const SECTION: Record<Section, ComponentType> = {
  rack: page(() => import('../views/rack/RackPage.tsx'), 'RackPage'),
  map: page(() => import('../views/map/MapPage.tsx'), 'MapPage'),
  devices: page(() => import('../views/lists/DevicesPage.tsx'), 'DevicesPage'),
  cables: page(() => import('../views/lists/CablesPage.tsx'), 'CablesPage'),
  network: page(() => import('../views/network/NetworkPage.tsx'), 'NetworkPage'),
  history: page(() => import('../views/lists/HistoryPage.tsx'), 'HistoryPage'),
  share: page(() => import('../views/share/SharePage.tsx'), 'SharePage'),
};

let http: Backend | undefined;

export function App() {
  return (
    <Router hook={useWhere} aroundNav={moveOn}>
      <Fence>
        <Suspense fallback={<Waiting>Opening</Waiting>}>
          <Switch>
            <Route path="/">{__DEMO_ONLY__ ? <Front /> : <Home />}</Route>
            <Route path="/welcome"><Front /></Route>
            {Kit && <Route path="/kit"><Kit /></Route>}
            <Route path="/demo" nest><Sample /></Route>
            {!__DEMO_ONLY__ && <Route path="/s/:token">{(p) => <SharedDoor token={p.token} />}</Route>}
            <Route>{__DEMO_ONLY__ ? <Redirect to="/" /> : <Real />}</Route>
          </Switch>
        </Suspense>
      </Fence>
      <Toasts />
    </Router>
  );
}

/** Fetched when someone first looks around the sample. It keeps their changes while they wander off to the front page and back. */
const Sample = lazy(async () => {
  const [{ createDemoBackend }, { DEMO_SITE_ID }] = await Promise.all([import('./demo-backend.ts'), import('../../shared/demo/site.ts')]);
  const demo = createDemoBackend({ reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches });
  return { default: () => <SessionProvider backend={demo}><Pages home={siteLink(DEMO_SITE_ID)} /></SessionProvider> };
});

/** The plain address. People who are signed in go straight to their sites. Anyone else gets the front page, with their next step on it. */
function Home() {
  http ??= createHttpBackend();
  return <SessionProvider backend={http}><FrontDoor /></SessionProvider>;
}
function FrontDoor() {
  const { app, problem } = useSession();
  if (app?.user) return <Redirect to="/sites" replace />;
  if (!app && !problem) return <Waiting>Opening Farend</Waiting>;
  return <Front door={app?.setupNeeded ? 'setup' : 'sign-in'} />;
}

function Real() {
  http ??= createHttpBackend();
  return <SessionProvider backend={http}><Gate><Pages home="/sites" /></Gate></SessionProvider>;
}

function SharedDoor({ token }: { token: string }) {
  const backend = useMemo(() => createSharedBackend(token), [token]);
  return <SessionProvider backend={backend}><SharedPage /></SessionProvider>;
}

/** Sends people to set up or sign in first, and back to where they were going afterwards. */
function Gate({ children }: { children: ReactNode }) {
  const { app, problem, refresh } = useSession();
  const [path] = useLocation();
  if (!app) {
    return problem
      ? <Empty alone title="Farend isn’t answering" actions={<Button look="main" onClick={() => void refresh()}>Try again</Button>}>{problem.message}</Empty>
      : <Waiting>Opening Farend</Waiting>;
  }
  const next = new URLSearchParams(location.search).get('next') ?? '';
  const onward = /^\/(?!\/|\\)/.test(next) ? next : '/sites'; // only ever somewhere inside Farend
  if (app.setupNeeded) return path === '/setup' ? <SetupPage /> : <Redirect to="/setup" replace />;
  if (!app.user) return path === '/sign-in' ? <SignInPage /> : <Redirect to={path === '/setup' || path === '/sites' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(path + location.search)}`} replace />;
  if (path === '/setup' || path === '/sign-in') return <Redirect to={onward} replace />;
  return children;
}

function Pages({ home }: { home: string }) {
  return (
    <Switch>
      <Route path="/"><Redirect to={home} replace /></Route>
      <Route path="/sites"><Shell><SitesPage /></Shell></Route>
      <Route path="/equipment"><Shell><EquipmentPage /></Shell></Route>
      <Route path="/settings"><Shell><SettingsPage /></Shell></Route>
      <Route path="/sites/:id/:section?">{(p) => <SitePages id={p.id} section={p.section ?? 'rack'} />}</Route>
      <Route><Shell><Nowhere /></Shell></Route>
    </Switch>
  );
}

function SitePages({ id, section }: { id: string; section: string }) {
  const Section = Object.hasOwn(SECTION, section) ? SECTION[section as Section] : null;
  if (!Section) return <Shell><Nowhere /></Shell>;
  return (
    <SiteProvider id={id} around={(content) => <Shell>{content}</Shell>}>
      <SiteShell section={section as Section}>
        <Fence key={section}><Suspense fallback={<Waiting>Opening</Waiting>}><Section /></Suspense></Fence>
      </SiteShell>
    </SiteProvider>
  );
}

const Nowhere = () => <Empty alone title="There is nothing at this address" actions={<ButtonLink look="main" to="/sites">See all sites</ButtonLink>}>The page may have moved, or the address may have a typing mistake in it.</Empty>;

/** Catches a page that breaks, so the rest of Farend keeps working. Going somewhere else clears it. */
function Fence({ children }: { children: ReactNode }) {
  const [path] = useLocation();
  return <Catcher path={path}>{children}</Catcher>;
}
class Catcher extends Component<{ path: string; children: ReactNode }, { broken: Error | null }> {
  override state: { broken: Error | null } = { broken: null };
  static getDerivedStateFromError(broken: Error) { return { broken }; }
  override componentDidUpdate(before: { path: string }) { if (this.state.broken && before.path !== this.props.path) this.setState({ broken: null }); }
  override render() { return this.state.broken ? <Broken error={this.state.broken} /> : this.props.children; }
}
function Broken({ error }: { error: Error }) {
  // After an update the old page may ask for files that are gone. One reload fetches the new ones.
  const stale = /dynamically imported module|Importing a module script failed|error loading dynamically/i.test(error.message);
  useEffect(() => {
    if (!stale || sessionStorage.getItem('farend-reloaded')) return;
    sessionStorage.setItem('farend-reloaded', '1');
    location.reload();
  }, [stale]);
  return <Empty alone title="This page stopped working" actions={<Button look="main" onClick={() => location.reload()}>Load it again</Button>}>Nothing you saved is lost. If it keeps happening, this is what went wrong: {error.message}</Empty>;
}
