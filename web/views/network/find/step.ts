// The step that stands in for the scan button while something matters more: filling an empty record, then putting the gear in its rack.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** The ref for the step's box, and whether it is on the screen right now. That is a yes while there is no step. A step is busy while what it asked for is being saved. */
export function useStep(step: 'fill' | 'rack' | null, isBusy: boolean, page: RefObject<HTMLElement | null>) {
  const box = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(true);
  // Going by the box itself rather than by when it ought to be there, so it doesn't matter how late it turns up.
  const ref = useCallback((el: HTMLDivElement | null) => {
    box.current = el;
    if (!el) return;
    const watch = new IntersectionObserver((seen) => setInView(seen.at(-1)!.isIntersecting));
    watch.observe(el);
    return () => { box.current = null; watch.disconnect(); setInView(true); };
  }, []);

  // What the page says over it grows by a line or two when one step makes way for the next. On a phone that would push it under the message with Undo.
  const shown = useRef(step);
  useLayoutEffect(() => {
    const was = shown.current;
    shown.current = step;
    if (was && was !== step && inView) box.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [step]);

  /** What the keyboard was on last, if that was in the box. */
  const held = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onFocus = ({ target }: FocusEvent): void => { held.current = target instanceof HTMLElement && box.current?.contains(target) ? target : null; };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
  // One step makes way for the next, and comes back when that is undone or refused. The keyboard goes along, or up to what the page says when no step is left.
  // A busy button lets go of the keyboard and can't take it, so this has another go once it is done.
  useLayoutEffect(() => {
    const was = held.current;
    if (!was || (document.activeElement ?? document.body) !== document.body) return;
    const next = was.isConnected ? was : box.current?.querySelector<HTMLElement>('a, button') ?? page.current?.querySelector<HTMLElement>('[tabindex="-1"]');
    next?.focus({ preventScroll: true });
  }, [step, isBusy, page]);
  return { ref, inView };
}
