// Keeps the address in step with what is open, so a link can be passed on, a reload lands in the same place, and the phone's own
// Back button closes a card instead of leaving the rack.
import { useEffect, useRef } from 'react';
import { useLocation } from 'wouter';
import type { Target } from '../../../shared/live.ts';
import { targetToText, textToTarget } from '../../app/where.ts';

/** Left with every address this page writes. The browser keeps it when the page is loaded again, which is how those are told from one that was scanned. */
type Mark = { ours: true; card?: true };
const mark = (): Mark | null => history.state as Mark | null;
export const OURS: Mark = { ours: true };
export const isOurs = (): boolean => !!mark()?.ours;

const asked = (): string => new URLSearchParams(location.search).get('at') ?? '';
/** True while the page before this one is the rack this card was opened from. */
const onTop = (): boolean => !!mark()?.card;

/** `open` is what a card is showing, or null at the rack itself. Gives back the way to close the card; `home` is for when there is nothing to go back to. */
export function useAddress(open: Target | null, rackId: string | null, home: () => void): () => void {
  const [path, go] = useLocation();
  const want = open ? targetToText(open) : rackId ? `rack.${rackId}` : '';
  const before = useRef(want);
  const link = want ? `${path}?at=${encodeURIComponent(want)}` : path;
  // An address that names nothing takes the name of the rack that is showing.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (want && !textToTarget(asked())) go(link, { replace: true, state: OURS }); }, []);
  useEffect(() => {
    if (before.current === want) return;
    before.current = want;
    if (asked() === want) return; // the Back button got here first
    if (open && !onTop()) go(link, { state: { ...OURS, card: true } });
    else go(link, { replace: true, state: { ...(open && mark()), ...OURS } });
  }, [want, link, open, go]);
  return () => { if (onTop()) history.back(); else home(); };
}
