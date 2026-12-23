import { useEffect, useRef, type RefObject } from 'react';

export function bringIntoView(el: HTMLElement, block: 'start' | 'nearest'): void {
  el.scrollIntoView({ block, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/**
 * Moves to the next thing to do when a step appears, so the keyboard and screen readers follow along: whatever has
 * `data-arrive`. On a touch screen it goes to the heading instead, because going to a box brings up the keyboard.
 * `toTop` also moves the step to the top of a small screen, for steps that need the room.
 */
export function useArrive<T extends HTMLElement>(toTop = false): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    // The window opens after its contents are ready, and takes the focus when it does.
    const t = setTimeout(() => {
      const touch = matchMedia('(pointer: coarse)').matches;
      ref.current?.querySelector<HTMLElement>(touch ? '[data-arrive-touch]' : '[data-arrive]')?.focus({ preventScroll: touch });
      if (toTop && ref.current && matchMedia('(max-width: 560px)').matches) bringIntoView(ref.current, 'start');
    }, 0);
    return () => clearTimeout(t);
  }, [toTop]);
  return ref;
}
