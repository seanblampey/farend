import { useLayoutEffect, useRef } from 'react';
import type { At } from './address.ts';

/** How long a list may go without growing before it is taken to be all there. A slow phone needs a while for each lot of rows. */
const PATIENCE = 2000;
/** Anything done by hand counts for more than going back to a place. */
const HANDS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
const goTo = (y: number): void => scrollTo({ top: y, behavior: 'instant' });

/** Every view opens at its top. Coming back to the wall returns to the same place on it, with the keyboard on what was opened. */
export function useReturn(at: At): void {
  const left = useRef({ y: 0, id: '' });
  const view = at.at === 'wall' || at.at === 'start' ? at.at : `${at.at} ${at.at === 'make' ? at.from : at.id}`;
  useLayoutEffect(() => {
    if (at.at !== 'wall') {
      if (at.at === 'see' && !left.current.id) left.current.id = at.id;
      goTo(0);
      return undefined;
    }
    const { y, id } = left.current;
    left.current = { y, id: '' };
    const stop = id ? goBackTo(y, id) : undefined;
    // Noted all along, because by the time the wall is being taken away the page is already too short to ask. And at the press itself, as news of the last scroll comes a moment late.
    const note = () => { left.current.y = scrollY; };
    addEventListener('scroll', note, { passive: true });
    addEventListener('click', note, true);
    return () => { stop?.(); removeEventListener('scroll', note); removeEventListener('click', note, true); };
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The browser's own Back lands close by a moment later, and close is not the same place, so this goes there twice. A long list fills in as it is scrolled, so a place far down it takes a few goes more. */
function goBackTo(y: number, id: string): () => void {
  let [frame, tall, until] = [0, 0, 0];
  const stop = () => { cancelAnimationFrame(frame); for (const hand of HANDS) removeEventListener(hand, stop); };
  const go = (first: boolean) => {
    goTo(y);
    const opened = document.querySelector(`[data-type="${CSS.escape(id)}"]`)?.closest<HTMLElement>('a, button');
    opened?.focus({ preventScroll: true });
    const { scrollHeight } = document.documentElement;
    if (scrollHeight !== tall) [tall, until] = [scrollHeight, performance.now() + PATIENCE]; // still filling in
    if (first || (Math.abs(scrollY - y) > 1 && performance.now() < until)) { frame = requestAnimationFrame(() => go(false)); return; }
    stop();
    const spot = opened?.getBoundingClientRect();
    if (spot && (spot.bottom < 130 || spot.top > innerHeight)) opened?.scrollIntoView({ block: 'center', behavior: 'instant' });
  };
  for (const hand of HANDS) addEventListener(hand, stop, { passive: true });
  go(true);
  return stop;
}
