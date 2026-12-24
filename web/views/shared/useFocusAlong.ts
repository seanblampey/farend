// Moves the keyboard and screen readers along with what is on screen: to a card when it opens, and back to where they were once it closes.
import { useEffect, useRef, type FocusEvent, type RefObject } from 'react';

const ROWS = 'aside li > button';

/** `open` names the card that is showing. Gives back what to listen with on the element around the picture and the panel. */
export function useFocusAlong(open: string | null, around: RefObject<HTMLElement | null>, fallback: () => HTMLElement | null) {
  const from = useRef<{ el: Element | null; row: number }>({ el: null, row: -1 });
  const before = useRef(open);
  useEffect(() => {
    const [was, box] = [before.current, around.current];
    before.current = open;
    if (was === open || !box) return;
    if (open) {
      const words = box.querySelector<HTMLElement>('aside h2');
      if (!words || (document.activeElement?.closest('aside') && box.contains(document.activeElement))) return; // still where they pressed
      words.tabIndex = -1;
      words.focus({ preventScroll: true });
    } else if (document.activeElement === document.body) {
      // The list was taken away and has been built again, so the same row is a new button.
      const { el, row } = from.current;
      const back = el?.isConnected ? (el as HTMLElement) : row >= 0 ? box.querySelectorAll<HTMLElement>(ROWS)[row] : fallback();
      back?.focus({ preventScroll: !!el?.isConnected });
    }
  });
  return (e: FocusEvent<HTMLElement>): void => {
    if (!open) from.current = { el: e.target, row: [...e.currentTarget.querySelectorAll(ROWS)].indexOf(e.target) };
  };
}
