// What the mouse rests on. It waits a moment before anything lights up, so crossing the map does not make it flicker.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Press } from './move/mover.ts';
import { sameSpot, type Spot } from './spot.ts';

const [TO_SHOW, TO_CHANGE, TO_CLEAR] = [90, 30, 170];

/** `covered` is how much of the right side of the map is under something else. */
export function useHover(find: (at: Press) => Spot | null, covered: number) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const card = useRef<HTMLDivElement | null>(null);
  const over = useRef<Press | null>(null);
  const wanted = useRef<Spot | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(find);
  latest.current = find;
  const edge = useRef(covered);
  edge.current = covered;
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Keeps the card beside the pointer, on the side with room for it. */
  const place = useCallback((el: HTMLDivElement | null) => {
    card.current = el;
    const at = over.current;
    const room = el?.parentElement;
    if (!el || !at || !room) return;
    el.style.setProperty('--x', `${at.x}px`);
    el.style.setProperty('--y', `${at.y}px`);
    el.toggleAttribute('data-left', at.x + el.offsetWidth + 30 > room.clientWidth - edge.current);
    el.toggleAttribute('data-up', at.y + el.offsetHeight + 30 > room.clientHeight);
  }, []);

  /** Gives back what is under the pointer right now, before any waiting. */
  const onHover = useCallback((at: Press | null): Spot | null => {
    const next = at && latest.current(at);
    if (at) over.current = at;
    place(card.current);
    if (sameSpot(next, wanted.current)) return next;
    wanted.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSpot(next), !next ? TO_CLEAR : card.current ? TO_CHANGE : TO_SHOW);
    return next;
  }, [place]);
  const forget = useCallback(() => { wanted.current = null; clearTimeout(timer.current); setSpot(null); }, []);
  return { spot, card: place, onHover, forget };
}
