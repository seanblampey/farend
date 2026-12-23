// Where the keyboard goes as windows, rows and buttons come and go. Without this it falls back to the top of the page.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

const isLost = (): boolean => !document.activeElement || document.activeElement === document.body;
const hasMouse = (): boolean => matchMedia('(pointer: fine)').matches;

/** Puts the cursor in the first box when a window opens. Not on a phone, where the keyboard would cover half of it. */
export function useStartIn(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => { if (hasMouse()) ref.current?.focus(); }, [ref]);
}

/** Moves to something that has just appeared, so the keyboard and screen readers follow along. */
export function useMoveTo(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => { ref.current?.focus(); }, [ref]);
}

/** Which window is open, if any. When it closes, the keyboard goes back to the button that opened it, or to `heading` (an id) if that button has gone. `then` is for going somewhere else instead, and waits until the window has let go. */
export function useWindow<T>(heading: string): [T | null, (which: T | null, then?: () => void) => void] {
  const [open, setOpen] = useState<T | null>(null);
  const from = useRef<Element | null>(null);
  const after = useRef<(() => void) | undefined>(undefined);
  const show = useCallback((which: T | null, then?: () => void) => { if (which) from.current = document.activeElement; after.current = then; setOpen(which); }, []);
  useEffect(() => {
    if (open || !from.current) return;
    const back = from.current.isConnected ? from.current : document.getElementById(heading);
    const then = after.current;
    from.current = null;
    after.current = undefined;
    if (then) then(); else if (isLost() && back instanceof HTMLElement) back.focus({ preventScroll: true });
  }, [open, heading]);
  return [open, show];
}

/** Boxes and buttons are switched off while something is being tried, and one that is switched off drops the keyboard. Picks it up again afterwards. */
export function useKeepFocus(busy: boolean): void {
  const was = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (busy) { was.current = document.activeElement; return; }
    const back = was.current;
    was.current = null;
    if (back?.isConnected && back instanceof HTMLElement && isLost() && hasMouse()) back.focus({ preventScroll: true });
  }, [busy]);
}
