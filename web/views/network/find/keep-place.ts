import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const headingsIn = (box: HTMLElement | null): HTMLElement[] => [...(box?.querySelectorAll<HTMLElement>('[tabindex="-1"]') ?? [])];
const isNowhere = (): boolean => !document.activeElement || document.activeElement === document.body;

/**
 * Dealing with something takes it off the page, along with the button that was just pressed. The keyboard then goes to whatever took its
 * place: the next thing in the same list (those are marked with data-list) or, when that list has nothing left, the next heading.
 * `isBusy` is while something asked for in here is being saved.
 */
export function useKeepPlace(box: RefObject<HTMLElement | null>, isBusy: boolean): void {
  const last = useRef<{ el: HTMLElement; list: string; index: number; heading: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    const onFocus = (e: FocusEvent): void => {
      const on = e.target as HTMLElement;
      const item = on.closest('[data-list] > *');
      const list = item?.parentElement;
      last.current = {
        el: on, list: list?.dataset.list ?? '', index: item && list ? [...list.children].indexOf(item) : 0,
        heading: headingsIn(el).filter((h) => h.compareDocumentPosition(on) & Node.DOCUMENT_POSITION_FOLLOWING).length - 1,
      };
    };
    el?.addEventListener('focusin', onFocus);
    return () => el?.removeEventListener('focusin', onFocus);
  }, [box]);
  useLayoutEffect(() => {
    const was = last.current;
    if (!was || was.el.isConnected) return;
    last.current = null;
    if (!isNowhere()) return; // someone has moved on already
    const left = was.list ? [...(box.current?.querySelector(`[data-list="${was.list}"]`)?.children ?? [])] : [];
    const headings = headingsIn(box.current);
    const next = left[Math.min(was.index, left.length - 1)]?.querySelector<HTMLElement>('button') ?? headings[Math.min(was.heading, headings.length - 1)];
    next?.focus({ preventScroll: true });
    if (next?.matches(':focus-visible')) next.scrollIntoView({ block: 'nearest' }); // only for the keyboard: a page that moves under a mouse is a nuisance
  });
  // A button lets go of the keyboard while it is busy. It gets it back once that is done or, with nothing left for it to do, its heading does.
  useLayoutEffect(() => {
    const was = last.current;
    if (isBusy || !was?.el.isConnected || !isNowhere()) return;
    (was.el.matches(':disabled') ? headingsIn(box.current)[was.heading] : was.el)?.focus({ preventScroll: true });
  }, [isBusy, box]);
}
