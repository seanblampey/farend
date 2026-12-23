import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useSite, useSiteStore } from '../../../app/site.tsx';

/**
 * Opening the side panel makes the page narrower, so everything above what was pressed changes height and the page jumps.
 * This puts the thing someone was looking at back where it was on their screen.
 */
export function useSteady(box: RefObject<HTMLElement | null>): void {
  const store = useSiteStore();
  const isOpen = useSite((x) => x.selected !== null && x.selected.type !== 'site');
  const pressed = useRef<Element | null>(null);
  const held = useRef<{ el: Element; top: number } | null>(null);
  useEffect(() => {
    const onPress = (e: PointerEvent) => { pressed.current = e.target instanceof Element ? e.target : null; };
    addEventListener('pointerdown', onPress, true);
    const stop = store.subscribe((now, was) => {
      if ((now.selected === null) === (was.selected === null)) return;
      const inView = (el: Element | null | undefined): el is Element => {
        if (!el || !box.current?.contains(el)) return false;
        const { top, bottom } = el.getBoundingClientRect();
        return bottom > 0 && top < innerHeight;
      };
      const { left = 0, width = 0 } = box.current?.getBoundingClientRect() ?? {};
      const el = [document.activeElement, box.current?.querySelector('[aria-current="true"]'), pressed.current, document.elementFromPoint(left + width / 4, innerHeight / 2)].find(inView);
      held.current = el ? { el, top: el.getBoundingClientRect().top } : null;
    });
    return () => { stop(); removeEventListener('pointerdown', onPress, true); };
  }, [store, box]);
  useLayoutEffect(() => {
    const was = held.current;
    held.current = null;
    if (was?.el.isConnected) scrollBy({ top: was.el.getBoundingClientRect().top - was.top, behavior: 'instant' });
  }, [isOpen]);
}
