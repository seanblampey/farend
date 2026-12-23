// Where the keyboard goes once a window has closed. Without this it falls back to the top of the page.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

/** Back to whatever opened the window, or to `otherwise` when that has gone, as the row of someone just removed has. */
export function useWayBack(isOpen: boolean, otherwise?: RefObject<HTMLElement | null>): void {
  const from = useRef<Element | null>(null);
  // Before the window's own effects, because those take the keyboard into it.
  useLayoutEffect(() => { if (isOpen) from.current = document.activeElement; }, [isOpen]);
  useEffect(() => {
    if (isOpen || !from.current) return;
    const back = from.current.isConnected ? from.current : otherwise?.current;
    from.current = null;
    if (document.activeElement === document.body && back instanceof HTMLElement) back.focus({ preventScroll: true });
  }, [isOpen, otherwise]);
}
