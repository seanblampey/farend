// What is selected, and what the browser makes of it: the address, the name on its tab, and where going back leads.
import { useEffect, useRef } from 'react';
import { useLocation } from 'wouter';
import type { Target } from '../../shared/live.ts';
import { hasPast, onReturn, useTitle } from '../ui/index.ts';
import { cardName } from '../views/inspect/names.ts';
import { SECTIONS } from './sections.ts';
import { useSite, useSiteStore } from './site.tsx';
import { asksNow, inAddress, markNow, siteLink, textToTarget, type Section } from './where.ts';
import { useWide } from './wide.ts';

/**
 * Keeps the address and the tab in step with what is selected, so it can be copied, bookmarked or loaded again. On a big screen, where a card
 * stands beside the page, going back returns to the card before. Moving along a list with the arrow keys is one look at all of it, and leaves
 * nothing to go back through. On a phone a card covers the page, and has its place in the browser's history for that (see Inspector.tsx).
 */
export function useSelectionInAddress(section: Section): void {
  const id = useSite((s) => s.site.id);
  const selected = useSite((s) => (s.selected?.type === 'site' ? null : s.selected));
  const name = useSite((s) => `${selected ? cardName(s.site, s.live, selected) : SECTIONS.find((x) => x.id === section)?.name}, ${s.site.name}`);
  useTitle(name);
  const [, go] = useLocation();
  const along = useSite((s) => s.along);
  const steps = useWide() && hasPast && !along;
  const before = useRef<Target | null | undefined>(undefined);
  useEffect(() => {
    const was = before.current;
    if (was === selected) return;
    before.current = selected;
    const asks = asksNow();
    // When a page opens, its address says what to select and not the other way round. Only one that asks for nothing takes on what was still selected.
    if (was === undefined && asks.size) return;
    try {
      for (const { to, ...how } of inAddress({ said: textToTarget(asks.get('at')), was: was ?? null, now: selected, steps, from: markNow()?.from })) go(siteLink(id, section, to), how);
    } catch { /* A browser that has had enough of this for now. The address is right again after the next thing somebody selects. */ }
  }, [selected, id, section, go, steps]);
}

/** Once for each open site. Going back or forward to an address that names nothing closes the card, although going on to another page leaves it open. */
export function useClosedOnReturn(): void {
  const store = useSiteStore();
  useEffect(() => onReturn(() => { if (!asksNow().has('at')) store.getState().select(null); }), [store]);
}
