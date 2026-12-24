import { useEffect, useRef, type RefObject } from 'react';

export function bringIntoView(el: HTMLElement, block: 'start' | 'nearest'): void {
  el.scrollIntoView({ block, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/**
 * Moves something up as far as it goes when the end of it can't be seen, because the window is low or a phone's keyboard
 * covers half of it. At once, because this happens while somebody is typing, and the next letter would stop it halfway.
 */
export function makeRoomFor(el: HTMLElement): void {
  let inside: HTMLElement | null = el.parentElement;
  while (inside && !/auto|scroll/.test(getComputedStyle(inside).overflowY)) inside = inside.parentElement;
  if (!inside) return;
  const [at, box, view] = [el.getBoundingClientRect(), inside.getBoundingClientRect(), window.visualViewport];
  const [top, bottom] = [Math.max(box.top, view?.offsetTop ?? 0), Math.min(box.bottom, view ? view.offsetTop + view.height : innerHeight)];
  if (at.bottom > bottom) inside.scrollTop += at.top - top - 6; // 6 for the ring round what has the keyboard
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
      if (toTop && ref.current && matchMedia('(max-width: 560px), (max-height: 600px) and (pointer: coarse)').matches) bringIntoView(ref.current, 'start');
    }, 0);
    return () => clearTimeout(t);
  }, [toTop]);
  return ref;
}
