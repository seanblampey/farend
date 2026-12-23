// Pressing something can take it off the page: a suggestion that has been dealt with, a card that made way for another. The browser then
// puts the keyboard back at the top without a word. This puts it on the nearest title instead, so a screen reader says where they are now.
import { useEffect, type RefObject } from 'react';

const TITLES = 'h1, h2, h3, h4';
const PARTS = 'section, article, aside, form, dialog';
const isNowhere = (): boolean => !document.activeElement || document.activeElement === document.body;

/** Pages with a better idea of where to go next, such as the row below, have already gone there by the time this looks. */
export function useKeepKeyboard(page: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = page.current;
    if (!root) return;
    /** What has the keyboard, then everything it is in, from the inside out. */
    let at: HTMLElement[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const comes = (e: FocusEvent): void => {
      at = [];
      for (let el = e.target as HTMLElement | null; el && el !== root; el = el.parentElement) at.push(el);
    };
    const goes = (): void => {
      const [was] = at;
      // Pressing an empty part of the page lets go on purpose.
      setTimeout(() => { if (at[0] === was && was?.isConnected && isNowhere()) at = []; });
    };
    const land = (was: HTMLElement[]): void => {
      if (!isNowhere()) return;
      const part = was.find((x) => x.isConnected && x.matches(PARTS) && x.querySelector(TITLES))
        ?? (was.some((x) => x.matches('aside')) ? root.querySelector('aside') : null) ?? root;
      const title = part.querySelector<HTMLElement>(TITLES) ?? root;
      if (!title.hasAttribute('tabindex')) title.tabIndex = -1;
      title.focus({ preventScroll: true });
    };
    const watcher = new MutationObserver(() => {
      if (!at.length || at[0].isConnected) return;
      const was = at;
      at = [];
      clearTimeout(timer);
      timer = setTimeout(land, 80, was);
    });
    root.addEventListener('focusin', comes);
    root.addEventListener('focusout', goes);
    watcher.observe(root, { childList: true, subtree: true });
    return () => { root.removeEventListener('focusin', comes); root.removeEventListener('focusout', goes); watcher.disconnect(); clearTimeout(timer); };
  }, [page]);
}
