// What the devices and cables pages do the same way: keeping a search, sorting, choosing several, and getting about with the keyboard.
import { useEffect, useRef, useState } from 'react';
import type { Target } from '../../../shared/live.ts';
import { searchSite } from '../../../shared/search.ts';
import { useKeys } from '../../app/keys.ts';
import { useSite, useSiteStore } from '../../app/site.tsx';
import { useWide } from '../../app/wide.ts';
import { useKept } from './kept.ts';
import type { Sort } from './lists.ts';
import type { ListHandle } from './ListTable.tsx';

const NO_ONE = new Set<string>();

/** `target` turns a row's id into the thing the side panel shows, and `open` is the row it is showing now. */
export function useListing<F extends { q: string }>({ key, every, first, target, open }: { key: string; every: F; first: Sort; target: (id: string) => Target; open: string | null }) {
  const store = useSiteStore();
  const select = useSite((x) => x.select);
  const wide = useWide();
  const [f, keep] = useKept(`${key}/filter`, every);
  const [sort, keepSort] = useKept(`${key}/sort`, first);
  // While something is typed the best match comes first, until someone clicks a heading.
  const [own, setOwn] = useState(false);
  const [picked, pick] = useState<Set<string>>(NO_ONE);
  const [choosing, setChoosing] = useState(false);
  const [stacked, setStacked] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<ListHandle>(null);
  /** The rows as they are on screen, for the handlers below. */
  const rows = useRef<{ id: string }[]>([]);
  const pickNone = () => { pick(NO_ONE); setChoosing(false); };

  useKeys({ escape: () => { if (picked.size || choosing) pickNone(); else select(null); } }, picked.size > 0 || choosing || open !== null);
  // The bar goes when the last of them is let go, and the keyboard was most likely in it.
  const some = picked.size > 0 || choosing;
  const had = useRef(some);
  useEffect(() => {
    if (had.current && !some && document.activeElement === document.body) { if (list.current) list.current.back(); else if (wide) search.current?.focus(); }
    had.current = some;
  }, [some, wide]);
  // Closing the panel takes the keyboard back to the row it came from.
  const was = useRef(open);
  useEffect(() => {
    if (!open && was.current && document.activeElement === document.body) list.current?.focus(rows.current.findIndex((r) => r.id === was.current), true);
    was.current = open;
  }, [open]);

  return {
    f, keepSort, picked, pick, pickNone, choosing, setChoosing, stacked, setStacked, search, list, rows,
    /** null means best match first. */
    order: f.q.trim() && !own ? null : sort,
    set: (patch: Partial<F>) => { if (patch.q !== undefined) setOwn(false); keep({ ...f, ...patch }); },
    clear: () => { keep(every); if (document.activeElement?.matches(':focus-visible')) search.current?.focus(); }, // the button that was pressed is about to go
    onSort: (s: Sort) => { setOwn(true); keepSort(s); },
    onBest: f.q.trim() ? () => setOwn(false) : null,
    /** The first search of a very large site takes a moment, so a throwaway one goes ahead of the first letter. */
    onReady: () => { setTimeout(() => { const { site, live } = store.getState(); searchSite(site, live, '0', 1); }, 60); },
    /** Enter on a row, or in the search box, goes on into the panel; Escape there comes back. */
    onOpen: (id: string, how: 'click' | 'key' | 'along') => {
      select(target(id));
      if (how === 'key') intoPanel();
    },
    onInto: (enter: boolean) => {
      const best = rows.current[0];
      if (!best) return;
      if (!enter) { list.current?.focus(0); return; }
      select(target(best.id));
      if (wide) search.current?.select(); else search.current?.blur(); // a phone's keyboard would cover what was found
    },
    onTop: () => search.current?.focus(),
  };
}

/** The panel is drawn a moment after something is selected. */
function intoPanel(): void {
  requestAnimationFrame(() => {
    const panel = document.querySelector<HTMLElement>('main aside');
    if (!panel) return;
    panel.tabIndex = -1;
    panel.focus({ preventScroll: true });
  });
}
