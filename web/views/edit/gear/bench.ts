// What keeps a bench with several hundred drawings on it quick, on a phone as well.
import { startTransition, useCallback, useEffect, useRef, useState, type RefObject } from 'react';

const FIRST = 48;
const STEP = 90;
/**
 * How many pieces to set out. A cheap phone needs a second or two for the whole library, so the first screenful comes at once
 * and the rest follows a few at a time. `list` says what is being shown: another list starts again.
 */
export function useSteps(total: number, list: string): number {
  const [done, setDone] = useState({ list, n: FIRST });
  const n = done.list === list ? done.n : FIRST;
  useEffect(() => {
    if (n >= total) return;
    const next = setTimeout(() => startTransition(() => setDone({ list, n: n + STEP })), 40);
    return () => clearTimeout(next);
  }, [list, n, total]);
  return n;
}

export type Watch = (el: Element, tell: (near: boolean) => void) => () => void;
/** Says when something comes near the visible part of the bench, so only those are drawn. */
export function useWatcher(root: RefObject<HTMLElement | null>): Watch {
  const eye = useRef<IntersectionObserver | null>(null);
  const tells = useRef(new Map<Element, (near: boolean) => void>());
  useEffect(() => () => { eye.current?.disconnect(); eye.current = null; }, []);
  return useCallback((el, tell) => {
    eye.current ??= new IntersectionObserver((list) => { for (const e of list) tells.current.get(e.target)?.(e.isIntersecting); }, { root: root.current, rootMargin: '400px 0px' });
    tells.current.set(el, tell);
    eye.current.observe(el);
    return () => { tells.current.delete(el); eye.current?.unobserve(el); };
  }, [root]);
}
