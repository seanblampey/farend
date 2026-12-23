// Windows that cover the page. The browser switches off everything outside the top one, so anything that has to work
// while one is open, such as a message with an Undo button, has to be shown inside it.
import { useLayoutEffect, useSyncExternalStore, type RefObject } from 'react';

let open: HTMLDialogElement[] = [];
const watchers = new Set<() => void>();
const set = (list: HTMLDialogElement[]): void => { open = list; for (const w of watchers) w(); };
const watch = (fn: () => void) => { watchers.add(fn); return () => { watchers.delete(fn); }; };

/** Opens a `<dialog>` over the page for as long as it is on screen. */
export function useModal(ref: RefObject<HTMLDialogElement | null>): void {
  // Before React takes the window off the page: only a window that is still there gives the keyboard back when it closes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!el.open) el.showModal();
    set([...open, el]);
    return () => { set(open.filter((x) => x !== el)); el.close(); };
  }, [ref]);
}

/** The window that has the page covered right now, if any. */
export const useTopModal = (): HTMLDialogElement | null => useSyncExternalStore(watch, () => open.at(-1) ?? null, () => null);
