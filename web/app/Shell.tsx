// The frame around every page: which site, which part of it, search, and who you are.
import { Boxes, ChevronsUpDown, CircleHelp, EllipsisVertical, FlaskConical, History, List, LogOut, Map as MapIcon, Moon, Pencil, Plus, QrCode, Radar, RotateCcw, Search, Server, Settings, Sun, SunMoon, UserRound } from 'lucide-react';
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { closeEditor, openEditor, useEditor } from '../views/edit/open.ts';
import { groupWorth } from '../views/network/find/worth.ts';
import type { SiteCard } from '../../shared/schema.ts';
import { Button, CableIcon, Dialog, IconButton, Key, Logo, Mark, Menu, MenuItem, MenuRule, MenuTitle, RackIcon, State, Tip, startHere } from '../ui/index.ts';
import { keyText, useKeys } from './keys.ts';
import { useKeepKeyboard } from './lost-keyboard.ts';
import { useScanNews } from './scan-news.ts';
import { SearchDialog } from './Search.tsx';
import { useSession } from './session.tsx';
import s from './shell.module.css';
import { useCanEdit, useSite, useSiteStore, useSuggestions } from './site.tsx';
import { chooseTheme, useThemeChoice } from './theme.ts';
import { siteLink, type Section } from './where.ts';

const Editors = lazy(() => import('../views/edit/Editors.tsx').then((m) => ({ default: m.Editors })));

const SECTIONS: { id: Section; name: string; Icon: (p: { size?: number }) => ReactNode }[] = [
  { id: 'rack', name: 'Racks', Icon: RackIcon },
  { id: 'map', name: 'Map', Icon: MapIcon },
  { id: 'devices', name: 'Devices', Icon: List },
  { id: 'cables', name: 'Cables', Icon: CableIcon },
  { id: 'network', name: 'Network', Icon: Radar },
  { id: 'history', name: 'History', Icon: History },
  { id: 'share', name: 'Share and print', Icon: QrCode },
];
const ON_PHONE: Section[] = ['rack', 'devices', 'network'];

/** For pages that belong to no one site: the list of sites, equipment, settings. */
export function Shell({ children }: { children: ReactNode }) {
  const [searching, setSearching] = useState(false);
  useKeys({ 'mod+k': () => setSearching(true), '/': () => setSearching(true) });
  return (
    <Frame bar={<Bar left={<SiteSwitch name="All sites" />} middle={<AppLinks className={s.tabs} link={s.tab} />} onSearch={() => setSearching(true)} />} below={<AppLinks className={s.bottom} link={s.bottomTab} withIcons />}>
      {children}
      {searching && <SearchDialog onClose={() => setSearching(false)} />}
    </Frame>
  );
}

/** For the pages of one open site. */
export function SiteShell({ section, children }: { section: Section; children: ReactNode }) {
  const store = useSiteStore();
  const site = useSite((x) => x.site);
  const canEdit = useCanEdit();
  const [, go] = useLocation();
  const [searching, setSearching] = useState(false);
  const [helping, setHelping] = useState(false);
  const worth = useSuggestions();
  const isSmall = groupWorth(worth).every((g) => g.id === 'tidy');
  const editing = useEditor() !== null;
  useEffect(() => closeEditor, []); // a window belongs to the site it was opened on
  useScanNews(section);
  useKeys({
    'mod+k': () => setSearching(true), '/': () => setSearching(true), 'shift+?': () => setHelping(true), '?': () => setHelping(true),
    ...Object.fromEntries(SECTIONS.map((x, i) => [String(i + 1), () => go(siteLink(site.id, x.id))])),
  });
  useKeys({ 'mod+z': () => void store.getState().undo(), 'mod+shift+z': () => void store.getState().redo(), 'mod+y': () => void store.getState().redo() }, canEdit);
  const link = (x: (typeof SECTIONS)[number], className: string, withIcon: boolean) => (
    <Link key={x.id} to={siteLink(site.id, x.id)} className={className} aria-current={x.id === section ? 'page' : undefined}>
      {withIcon && <x.Icon size={20} />}<span>{x.name}</span>
      {x.id === 'network' && worth.length > 0 && <span className={s.count} data-small={isSmall || undefined}>{worth.length.toLocaleString('en-AU')}<span className="only-read-aloud"> to look at</span></span>}
    </Link>
  );
  return (
    <Frame
      bar={(
        <Bar left={<SiteSwitch name={site.name} current={site.id} onEdit={canEdit ? () => openEditor({ type: 'site' }) : undefined} />} onSearch={() => setSearching(true)} onHelp={() => setHelping(true)}
          middle={<nav aria-label="This site" className={s.tabs}>{SECTIONS.map((x) => link(x, s.tab, false))}</nav>}
          right={<Keeping />} />
      )}
      below={(
        <nav aria-label="This site" className={s.bottom}>
          {SECTIONS.filter((x) => ON_PHONE.includes(x.id)).map((x) => link(x, s.bottomTab, true))}
          <Menu label="More of this site" align="end" button={<button type="button" className={s.bottomTab} data-on={!ON_PHONE.includes(section) || undefined}><EllipsisVertical size={20} aria-hidden="true" /><span>More</span></button>}>
            {SECTIONS.filter((x) => !ON_PHONE.includes(x.id)).map((x) => <MenuItem key={x.id} icon={<x.Icon size={18} />} to={siteLink(site.id, x.id)}>{x.name}</MenuItem>)}
          </Menu>
        </nav>
      )}>
      {children}
      {searching && <SearchDialog siteId={site.id} section={section} onClose={() => setSearching(false)} />}
      {helping && <Shortcuts section={section} onClose={() => setHelping(false)} />}
      {editing && <Suspense fallback={null}><Editors /></Suspense>}
    </Frame>
  );
}

/** Says when what is on the page isn't safe yet, or may be behind. When all is well it says nothing. */
function Keeping() {
  const isStuck = useSite((x) => x.stuck);
  const isSaving = useSite((x) => x.saving > 0);
  const isLinked = useSite((x) => x.linked);
  if (isStuck) return <State tone="bad">Not saved yet</State>;
  if (isSaving) return <span key="saving" className={s.late}><State tone="plain">Saving</State></span>;
  return !isLinked && <span key="linking" className={s.late}><State tone="slow">Reconnecting</State></span>;
}

function Frame({ bar, below, children }: { bar: ReactNode; /** The tabs along the bottom of a phone. */ below: ReactNode; children: ReactNode }) {
  const main = useRef<HTMLElement>(null);
  const [path] = useLocation();
  const see = new URLSearchParams(useSearch()).get('see');
  const first = useRef(true);
  // After moving to another page, start reading (and scrolling) from its top, or from the part the link was about.
  useEffect(() => {
    const isFirst = first.current;
    first.current = false;
    if (see) return landOn(see);
    if (isFirst) return;
    scrollTo({ top: 0, behavior: 'instant' });
    main.current?.focus({ preventScroll: true });
  }, [path, see]);
  useKeepKeyboard(main);
  // On the page itself, because messages are outside this frame and have to stay clear of the tabs too.
  useLayoutEffect(() => { document.documentElement.toggleAttribute('data-below', true); return () => document.documentElement.removeAttribute('data-below'); }, []);
  return (
    <div className={s.app}>
      <button type="button" className={`skip ${s.skip}`} onClick={() => main.current?.focus()}>Skip to the page</button>
      {bar}
      <main ref={main} tabIndex={-1} className={s.main}>{children}</main>
      {below}
    </div>
  );
}

const PATIENCE = 4000;
/** Goes to the part of the page with this id as soon as the page has drawn it. */
function landOn(id: string): () => void {
  const until = performance.now() + PATIENCE;
  let frame = 0;
  const look = (): void => {
    const el = document.getElementById(id);
    if (el) { el.scrollIntoView({ block: 'start', behavior: 'instant' }); el.focus({ preventScroll: true }); }
    else if (performance.now() < until) frame = requestAnimationFrame(look);
  };
  look();
  return () => cancelAnimationFrame(frame);
}

function Bar({ left, middle, right, onSearch, onHelp }: { left: ReactNode; middle?: ReactNode; right?: ReactNode; onSearch: () => void; onHelp?: () => void }) {
  const { backend } = useSession();
  return (
    <header className={s.bar}>
      <Tip text={backend.mode === 'sample' ? 'Leave the sample' : 'All sites'}><Link to={backend.mode === 'sample' ? '~/' : '/sites'} className={s.home} aria-label={backend.mode === 'sample' ? 'Farend, leave the sample' : 'Farend, all sites'}><Mark size={26} /></Link></Tip>
      {left}
      {middle}
      <div className={s.end}>
        {right}
        {backend.mode === 'sample' && <SampleNote />}
        <button type="button" className={s.find} onClick={onSearch}><Search size={16} aria-hidden="true" /><span>Find anything</span><Key>{keyText('mod+k')}</Key></button>
        <span className={s.findSmall}><IconButton icon={<Search size={20} />} label="Find anything" onClick={onSearch} /></span>
        <Account onHelp={onHelp} />
      </div>
    </header>
  );
}

function SiteSwitch({ name, current, onEdit }: { name: string; current?: string; onEdit?: () => void }) {
  const { backend, can } = useSession();
  const [sites, setSites] = useState<SiteCard[] | null>(null);
  const load = () => { backend.sites().then(setSites, () => setSites([])); };
  return (
    <Menu label="Sites" button={<button type="button" className={s.site} onPointerEnter={load} onFocus={load}><span className="clip">{name}</span><ChevronsUpDown size={15} aria-hidden="true" /></button>}>
      {sites?.slice(0, 12).map((x) => <MenuItem key={x.id} checked={x.id === current} to={siteLink(x.id)} end={x.quiet > 0 ? <State tone="bad">{x.quiet} quiet</State> : undefined}>{x.name}</MenuItem>)}
      {!!sites?.length && <MenuRule />}
      {onEdit && <><MenuItem icon={<Pencil size={17} />} onSelect={onEdit}>Edit site details</MenuItem><MenuRule /></>}
      <MenuItem icon={<Boxes size={17} />} to="/sites">All sites</MenuItem>
      {can('editor') && <MenuItem icon={<Plus size={17} />} to="/sites?new=1">Add a site</MenuItem>}
    </Menu>
  );
}

const APP_LINKS = [{ to: '/sites', name: 'Sites', Icon: Boxes }, { to: '/equipment', name: 'Equipment', Icon: Server }, { to: '/settings', name: 'Settings', Icon: Settings }];
function AppLinks({ className, link, withIcons }: { className: string; link: string; withIcons?: boolean }) {
  const [path] = useLocation();
  return <nav aria-label="Farend" className={className}>{APP_LINKS.map(({ to, name, Icon }) => <Link key={to} to={to} className={link} aria-current={path === to ? 'page' : undefined}>{withIcons && <Icon size={20} aria-hidden="true" />}<span>{name}</span></Link>)}</nav>;
}

function SampleNote() {
  return (
    <Menu label="About the sample" align="end" button={<button type="button" className={s.sample} aria-label="Sample site"><FlaskConical size={15} aria-hidden="true" /><span>Sample site</span></button>}>
      <p className={s.sampleText}>Change anything you like. It all lives in this browser tab and goes back to the start when you reload.</p>
      <MenuRule />
      <MenuItem icon={<RotateCcw size={17} />} onSelect={() => location.reload()}>Start again</MenuItem>
      {!__DEMO_ONLY__ && <MenuItem icon={<RackIcon size={17} />} to="~/sites">Open your own sites</MenuItem>}
    </Menu>
  );
}

function Account({ onHelp }: { onHelp?: () => void }) {
  const { backend, user, refresh } = useSession();
  const [, go] = useLocation();
  const theme = useThemeChoice();
  const leave = async () => { await backend.signOut().catch(() => {}); await refresh(); go('/sign-in'); };
  return (
    <Menu label="You and Farend" align="end" button={<IconButton icon={<UserRound size={19} />} label="You and Farend" />}>
      {user && <MenuTitle>{user.name}{user.email ? `, ${user.email}` : ''}</MenuTitle>}
      <MenuItem icon={<Sun size={17} />} checked={theme === 'light'} onSelect={() => chooseTheme('light')}>Light</MenuItem>
      <MenuItem icon={<Moon size={17} />} checked={theme === 'dark'} onSelect={() => chooseTheme('dark')}>Dark</MenuItem>
      <MenuItem icon={<SunMoon size={17} />} checked={theme === 'device'} onSelect={() => chooseTheme('device')}>Same as this device</MenuItem>
      <MenuRule />
      <MenuItem icon={<Boxes size={17} />} to="/equipment">Equipment</MenuItem>
      <MenuItem icon={<Settings size={17} />} to="/settings">Settings and people</MenuItem>
      {onHelp && <MenuItem icon={<CircleHelp size={17} />} onSelect={onHelp} end={<Key>?</Key>}>Keyboard shortcuts</MenuItem>}
      {backend.mode === 'server' && <><MenuRule /><MenuItem icon={<LogOut size={17} />} onSelect={() => void leave()}>Sign out</MenuItem></>}
    </Menu>
  );
}

type Shortcut = [what: string, keys: string[], between?: ' to ' | ' and '];
const SHORTCUTS: { where: string; on: Section[]; keys: Shortcut[] }[] = [
  { where: 'Racks', on: ['rack'], keys: [['Lights on or off', ['l']], ['See the whole rack', ['0']], ['Edit the rack', ['e']], ['Connect two ports', ['c']]] },
  { where: 'Map', on: ['map'], keys: [
    ['Follow the cables', ['arrows']], ['Lights on or off', ['l']], ['Show what stops', ['s']], ['Find on the map', ['f']], ['Zoom in and out', ['+', '-'], ' and '], ['See it all', ['0']],
  ] },
  { where: 'Lists', on: ['devices', 'cables'], keys: [['Up and down the list', ['up', 'down'], ' and '], ['First and last', ['home', 'end'], ' and '], ['Choose as you go', ['shift+up', 'shift+down'], ' and ']] },
  { where: 'Everywhere', on: [], keys: [
    ['Find anything', ['mod+k', '/']], ['Go to a part of the site', ['1', '7'], ' to '], ['Undo', ['mod+z']], ['Do it again', ['mod+shift+z']], ['Let go of what is selected', ['escape']], ['Show these', ['?']],
  ] },
];
/** Every shortcut, those of the page they are on first. */
function Shortcuts({ section, onClose }: { section: Section; onClose: () => void }) {
  const groups = [...SHORTCUTS].sort((a, b) => Number(b.on.includes(section)) - Number(a.on.includes(section)));
  return (
    <Dialog title="Keyboard shortcuts" width={720} onClose={onClose} foot={<Button ref={startHere} onClick={onClose}>Close</Button>}>
      <div className={s.shortcuts}>
        {groups.map((g) => (
          <section key={g.where}>
            <h3>{g.where}</h3>
            <dl>{g.keys.map(([what, keys, between = ' or ']) => <div key={what}><dt>{what}</dt><dd>{keys.map((k, i) => <span key={k}>{i > 0 && between}<Key>{keyText(k)}</Key></span>)}</dd></div>)}</dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

/** Centred on its own with the logo: setting up, signing in. */
export function Doorway({ children }: { children: ReactNode }) {
  return <div className={s.doorway}><Logo to="~/" /><main className={s.doorwayBody}>{children}</main></div>;
}
