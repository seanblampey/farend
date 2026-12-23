// Every site in one list, the ones that need someone first.
import { Ellipsis, FileUp, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearch } from 'wouter';
import type { Site, SiteCard } from '../../../shared/schema.ts';
import { count } from '../../../shared/words.ts';
import { useLoad, useSession } from '../../app/session.tsx';
import { useNow } from '../../app/time.ts';
import { siteLink } from '../../app/where.ts';
import { useWide } from '../../app/wide.ts';
import { Bone, Button, IconButton, Menu, MenuItem, Page, SearchInput, State, say, useTitle } from '../../ui/index.ts';
import { Blank } from './Blank.tsx';
import { FirstSite } from './FirstSite.tsx';
import list from './list.module.css';
import { NewSite } from './NewSite.tsx';
import { SiteRow, type SiteDeed } from './SiteRow.tsx';
import s from './sites.module.css';
import { byNeed, findSites, summary } from './sites.ts';
import { RemoveSite, RenameSite, saveSite, useBringBack } from './SiteWindows.tsx';

/** Fewer than this and looking is quicker than typing. */
const ENOUGH_TO_SEARCH = 7;
const EVERY = 60_000;

export function SitesPage() {
  const { backend, can } = useSession();
  const { data, problem, reload } = useLoad(() => backend.sites(), [backend]);
  const [, go] = useLocation();
  const adding = new URLSearchParams(useSearch()).has('new') && can('editor');
  const now = useNow();
  const wide = useWide();
  const [q, setQ] = useState('');
  const [doing, setDoing] = useState<{ what: 'rename' | 'remove'; card: SiteCard } | null>(null);
  useTitle('Sites');

  // Which site needs someone can change while this is open, so it is asked again now and then, and when someone comes back to the tab.
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') void reload(); };
    const timer = setInterval(again, EVERY);
    document.addEventListener('visibilitychange', again);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', again); };
  }, [reload]);

  const cards = useMemo(() => byNeed(data ?? []), [data]);
  const shown = useMemo(() => findSites(cards, q), [cards, q]);
  const taken = useMemo(() => cards.map((c) => c.code).filter(Boolean), [cards]);
  const openSite = (site: Site) => go(siteLink(site.id), { replace: adding }); // so Back goes to the list and not to a filled-in form
  const back = useBringBack({ cards, onMade: openSite });
  const onDo = useCallback((what: SiteDeed, card: SiteCard) => {
    if (what === 'save') void saveSite(backend, card).then((ok) => { if (ok) say('Saved. Look in your downloads.'); });
    else setDoing({ what, card });
  }, [backend]);

  const windows = (
    <>
      {back.window}
      {adding && data && <NewSite taken={taken} onMade={openSite} onClose={() => go('/sites', { replace: true })} />}
      {doing?.what === 'rename' && <RenameSite card={doing.card} taken={cards.flatMap((c) => (c.id !== doing.card.id && c.code) || [])} onChanged={() => void reload()} onClose={() => setDoing(null)} />}
      {doing?.what === 'remove' && <RemoveSite card={doing.card} onRemoved={() => void reload()} onClose={() => setDoing(null)} />}
    </>
  );

  const intro = data ? summary(cards) : <span className={s.line}><Bone width={240} /></span>;
  if (!data && problem) return <Page title="Sites"><Blank title="The list of sites didn’t load" actions={<Button look="main" onClick={() => void reload()}>Try again</Button>}>{problem.message}</Blank></Page>;
  if (data && !data.length) return <><FirstSite onMade={(site) => go(siteLink(site.id, 'network'))} onNew={() => go('/sites?new=1')} onBringBack={back.pick} />{windows}</>;

  return (
    <Page title="Sites" intro={wide && intro} actions={can('editor') && (
      <>
        {wide ? <Button icon={<FileUp size={16} />} onClick={back.pick}>Bring back a saved site</Button>
          : <Menu label="More to do with sites" align="end" button={<IconButton look="line" icon={<Ellipsis size={19} />} label="More to do" />}><MenuItem icon={<FileUp size={17} />} onSelect={back.pick}>Bring back a saved site</MenuItem></Menu>}
        <Button look="main" icon={<Plus size={17} />} onClick={() => go('/sites?new=1')}><span>Add<span className={list.rest}> a site</span></span></Button>
      </>
    )}>
      {!wide && <div className={list.intro}>{intro}</div>}
      {problem && data && <p className={s.stale} role="status"><State tone="slow">This list may be out of date</State><span>{problem.message}</span><Button size="small" onClick={() => void reload()}>Try again</Button></p>}
      {cards.length >= ENOUGH_TO_SEARCH && (
        <div className={list.filters} role="search">
          <div className={list.find}><SearchInput label="Find a site" placeholder="Name, code or address" value={q} enterKeyHint="search" onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.preventDefault(); setQ(''); } else if (e.key === 'Enter' && q.trim() && shown[0]) go(siteLink(shown[0].id)); }} /></div>
          <div className={list.left}><span role="status" className="num">{shown.length !== cards.length ? `${shown.length} of ${count(cards.length, 'site')}` : wide && count(cards.length, 'site')}</span></div>
        </div>
      )}
      {!data ? <Bones />
        : shown.length > 0 ? <ul className={s.sites}>{shown.map((c) => <SiteRow key={c.id} card={c} now={now} onDo={onDo} />)}</ul>
          : <Blank title={`No site matches “${q.trim()}”`} actions={<Button onClick={() => setQ('')}>Show all of them</Button>}>Try part of its name, its short code, or the street it is on.</Blank>}
      {windows}
    </Page>
  );
}

const Bones = () => (
  <div className={s.sites} data-waiting role="status" aria-label="Loading your sites">
    {[190, 150, 220].map((w) => <div key={w} className={s.site}><span className={s.picture} /><div className={s.about}><Bone width={w} height={20} /><Bone width={w * 0.8} /><Bone width={w * 0.9} /></div><div className={s.now}><Bone width={150} /><Bone width={120} /></div></div>)}
  </div>
);
