// Windows that cover the page. The browser switches off everything outside the top one, so anything that has to work
// while one is open, such as a message with an Undo button, has to be shown inside it.
import { useLayoutEffect, useSyncExternalStore, type RefObject } from 'react';
import { opensOver } from './back.ts';

let open: HTMLDialogElement[] = [];
const watchers = new Set<() => void>();
const set = (list: HTMLDialogElement[]): void => { open = list; for (const w of watchers) w(); };
const watch = (fn: () => void) => { watchers.add(fn); return () => { watchers.delete(fn); }; };

type HowModal = {
  before?: (el: HTMLDialogElement) => void;
  /** The address already says that it is open, so going back closes it anyway. */
  inAddress?: boolean;
};
/** Opens a `<dialog>` over the page for as long as it is on screen. Going back closes it the way Escape does. */
export function useModal(ref: RefObject<HTMLDialogElement | null>, { before, inAddress }: HowModal = {}): void {
  // Before React takes the window off the page: only a window that is still there gives the keyboard back when it closes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!el.open) { before?.(el); el.showModal(); }
    // As when somebody gets to a box with the Tab key: what they type takes the place of what is there.
    if (document.activeElement instanceof HTMLInputElement && el.contains(document.activeElement)) document.activeElement.select();
    set([...open, el]);
    const closed = inAddress ? undefined : opensOver(() => { el.dispatchEvent(new Event('cancel', { cancelable: true })); });
    return () => { set(open.filter((x) => x !== el)); el.close(); closed?.(); };
  }, [ref]); // the rest only matters on the way in
}

/** With a finger, going to a box brings up a keyboard that covers half the window, so there the box waits to be touched. */
export const canTypeAtOnce = (): boolean => matchMedia('(pointer: fine)').matches;

/** A `ref` for what a window starts from, when that isn't its first box. React's own `autoFocus` runs before the window is open and is lost, so the browser is told instead. */
export const startHere = (el: HTMLElement | null): void => { if (canTypeAtOnce()) el?.setAttribute('autofocus', ''); };

const BOXES = ':is(input:not([type="hidden"], [type="file"], [type="checkbox"], [type="radio"]), select, textarea):enabled:not([hidden], [readonly])';
/** Marks where the keyboard goes when a window opens: its first box, or its heading for a finger. Otherwise the browser picks the first thing there is, which is always the Close button. */
export function markStart(el: HTMLDialogElement, heading: HTMLElement | null): void {
  if (el.querySelector('[autofocus]')) return;
  if (canTypeAtOnce()) { el.querySelector(BOXES)?.setAttribute('autofocus', ''); return; }
  if (!heading) return;
  heading.tabIndex = -1;
  heading.setAttribute('autofocus', '');
}

/** The window that has the page covered right now, if any. */
export const topModal = (): HTMLDialogElement | null => open.at(-1) ?? null;
export const useTopModal = (): HTMLDialogElement | null => useSyncExternalStore(watch, topModal, () => null);
