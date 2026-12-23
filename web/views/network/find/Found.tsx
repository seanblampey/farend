// Everything on the network, to search, sort and sift, in the same kind of list as Devices and Cables. Choosing one opens it beside the list.
import { useDeferredValue, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Advice } from '../../../../shared/schema.ts';
import { count } from '../../../../shared/words.ts';
import { useSite } from '../../../app/site.tsx';
import { useNow } from '../../../app/time.ts';
import { Button, Empty } from '../../../ui/index.ts';
import { Finding, Only, Pick } from '../../lists/Finding.tsx';
import { ListTable } from '../../lists/ListTable.tsx';
import { sortBy, type Sort } from '../../lists/lists.ts';
import { SortMenu } from '../../lists/SortMenu.tsx';
import { useListing } from '../../lists/useListing.ts';
import { AdviceNote } from './AdviceNote.tsx';
import { FOUND_SORTS, foundBlock, foundCols } from './found-cells.tsx';
import s from './found.module.css';
import { FILTERS, elsewhere, only, searchRows, type Filter, type FoundRow } from './hosts.ts';

/** Enough to see what is here. Showing every row at first would push the rest of the page out of reach. */
const A_PAGE = 20;
const NEARLY_A_PAGE = 26;
const EVERYTHING: { q: string; only: Filter } = { q: '', only: 'all' };
const FIRST: Sort = { key: 'address' };
const nameOf = (r: FoundRow): string => r.name;

/** What the list is showing. The page keeps it, because the lines beside the scan can ask for just some of it. */
export function useFound() {
  const siteId = useSite((x) => x.site.id);
  const open = useSite(({ selected: t }) => (t?.type === 'host' ? t.key : null));
  return { ...useListing({ key: `${siteId}/found`, every: EVERYTHING, first: FIRST, target: (key) => ({ type: 'host', key }), open }), open };
}
type List = ReturnType<typeof useFound>;

type FoundProps = {
  list: List;
  rows: FoundRow[];
  /** How many each filter lets through. */
  counts: Record<Filter, number>;
  /** What the scanner noticed that explains something about this list. */
  advice: Advice[];
};
export function Found({ list: l, rows, counts, advice }: FoundProps) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const now = useNow();
  const { q, only: filter } = l.f;
  // Typing stays instant while a long list catches up. While something is typed there is no order, and the best match comes first.
  const looking = useDeferredValue(q);
  const order = useDeferredValue(l.order);
  const [isWhole, setWhole] = useState(false);
  // Only what was opened from here is brought into sight, or following a finding further up would drag the page down to the list.
  const [from, setFrom] = useState<string | null>(null);

  const isAnyRecorded = useMemo(() => rows.some((r) => r.device !== null), [rows]);
  const cols = useMemo(() => foundCols(now, isAnyRecorded), [now, isAnyRecorded]);
  const block = useMemo(() => foundBlock(now, isAnyRecorded), [now, isAnyRecorded]);
  const found = useMemo(() => searchRows(site, live, rows, looking), [site, live, rows, looking]);
  const fits = useMemo(() => {
    const some = only(found, filter);
    return order ? sortBy(some, FOUND_SORTS[order.key] ?? FOUND_SORTS.address, order.down) : some;
  }, [found, filter, order]);
  const shown = isWhole || fits.length <= NEARLY_A_PAGE ? fits : fits.slice(0, A_PAGE);
  l.rows.current = shown;

  // The button goes once it is pressed, so the keyboard carries on from the first row it brought out.
  const showWhole = (): void => { flushSync(() => setWhole(true)); l.list.current?.focus(A_PAGE); };

  const isLess = filter !== 'all' || q !== '';
  const filters = FILTERS.filter((f) => counts[f.id] > 0 || f.id === filter);
  const about = FILTERS.find((f) => f.id === filter)?.about;
  const all = count(counts.all, 'thing');
  const showing = filter === 'hidden' ? count(fits.length, 'hidden thing') : isLess ? `${fits.length.toLocaleString('en-AU')} of ${all}` : all; // hidden ones aren't among the rest
  return (
    <section className={s.found} id="found" aria-labelledby="found-title">
      <h2 id="found-title" tabIndex={-1}>Everything found</h2>
      {advice.length > 0 && <div className={s.notes} data-folded={l.stacked || undefined}>{advice.map((a) => <AdviceNote key={a.id} advice={a} folded={l.stacked} />)}</div>}
      <Finding ref={l.search} label="Search what was found" hint="Name, room, address or MAC" q={q} onReady={l.onReady} onType={(text) => l.set({ q: text })} onInto={l.onInto}
        showing={showing} onAll={isLess && fits.length > 0 ? l.clear : null} end={l.stacked && <SortMenu cols={cols} sort={l.order} onSort={l.onSort} onBest={l.onBest} />}>
        <div className={s.apart} data-many={filters.length > 4 || undefined}>{filters.map((f) => <Only key={f.id} on={f.id === filter} count={counts[f.id]} onChange={(on) => l.set({ only: on ? f.id : 'all' })}>{f.name}</Only>)}</div>
        {filters.length > 0 && <div className={s.folded} data-many={filters.length > 4 || undefined}><Pick name="Show" any="Everything" options={filters.map((f) => ({ value: f.id, label: f.name, count: counts[f.id] }))} value={filter === 'all' ? null : filter} onChange={(id) => l.set({ only: id ?? 'all' })} /></div>}
      </Finding>
      {about && shown.length > 0 && <p className={s.about}>{about}</p>}
      {shown.length > 0
        ? <ListTable ref={l.list} label="Everything found" rows={shown} cols={cols} nameOf={nameOf} block={block} open={l.open === from ? from : null} onOpen={(key, how) => { setFrom(key); l.onOpen(key, how); }} sort={order} onSort={l.onSort} onTop={l.onTop} onStacked={l.setStacked} />
        : <NoneLeft list={l} found={found} />}
      {shown.length < fits.length && <Button className={s.rest} onClick={showWhole}>Show all {fits.length.toLocaleString('en-AU')}</Button>}
    </section>
  );
}

/** What was typed may still fit something that a filter, or someone hiding it, has left out. */
function NoneLeft({ list: l, found }: { list: List; found: FoundRow[] }) {
  const { q, only: filter } = l.f;
  const typed = q.trim();
  const none = FILTERS.find((f) => f.id === filter)?.none ?? { title: 'Everything here is hidden', text: 'Someone asked for all of it to be left out.' };
  const there = typed || filter === 'all' ? elsewhere(found, filter) : null;
  const show = (id: Filter) => <Button onClick={() => { l.set({ only: id }); l.search.current?.focus({ preventScroll: true }); }}>{id === 'all' ? 'Take the filter off' : 'Show what is hidden'}</Button>;
  return (
    <div className={s.none}>
      <Empty title={typed ? `Nothing here matches “${typed}”` : none.title} actions={there ? show(there.filter) : <Button onClick={l.clear}>Show everything</Button>}>
        {!typed ? none.text
          : there ? `${count(there.many, there.filter === 'all' ? 'thing' : 'hidden thing')} ${there.many === 1 ? 'does' : 'do'}${there.filter === 'all' ? ' without the filter' : ''}.`
            : 'Try part of a name, a room, an address, or the last few characters of a MAC.'}
      </Empty>
    </div>
  );
}
