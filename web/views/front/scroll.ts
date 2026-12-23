import { useEffect, useRef, type RefObject } from 'react';

export const clamp = (x: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, x));
/** How far x is on its way from a to b, 0 to 1. */
export const between = (x: number, a: number, b: number): number => clamp((x - a) / (b - a));
/** Slow at both ends. */
export const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Runs `fn` with the element's place on screen each time the page scrolls or changes size, at most once a frame. */
export function useOnScroll(ref: RefObject<HTMLElement | null>, fn: (box: DOMRect, viewport: number) => void): void {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    let frame = 0;
    const run = () => { frame = 0; if (ref.current) latest.current(ref.current.getBoundingClientRect(), innerHeight); };
    const ask = () => { frame ||= requestAnimationFrame(run); };
    const sized = new ResizeObserver(ask);
    if (ref.current) sized.observe(ref.current);
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', ask);
    ask();
    return () => { cancelAnimationFrame(frame); sized.disconnect(); removeEventListener('scroll', ask); removeEventListener('resize', ask); };
  }, [ref]);
}

/** True once the element has been on screen. */
export function useSeen(ref: RefObject<HTMLElement | null>, onSeen: () => void, amount = 0.4): void {
  const latest = useRef(onSeen);
  latest.current = onSeen;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); latest.current(); } }, { threshold: amount });
    o.observe(el);
    return () => o.disconnect();
  }, [ref, amount]);
}
