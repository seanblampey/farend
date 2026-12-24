// Moving to another page doesn't load anything as far as the browser knows, so it says nothing and leaves the keyboard where it was, or nowhere.
// This starts every page from its top, and puts the keyboard on its title, which a screen reader then reads out. A link about one thing goes to
// the card of that thing, and a link about one part of a page goes there.
import { useEffect, useRef } from 'react';
import { useLocation, useSearch } from 'wouter';

/** Longer than a page takes to come over a slow connection. */
const PATIENCE = 10_000;
/** How long after its title a page may take to draw a card. */
const CARD_PATIENCE = 1000;

const title = (): HTMLElement | undefined => [...document.querySelectorAll('h1')].find((el) => el.getClientRects().length > 0);
const card = (): HTMLElement | null => document.querySelector('main aside[data-beside]');

/** Goes to a part of the page as soon as it has been drawn. */
function whenThere(find: () => HTMLElement | null | undefined, then: (el: HTMLElement) => void, patience = PATIENCE): () => void {
  const until = performance.now() + patience;
  let frame = 0;
  const look = (): void => {
    const el = find();
    if (el) then(el);
    else if (performance.now() < until) frame = requestAnimationFrame(look);
  };
  look();
  return () => cancelAnimationFrame(frame);
}
/** The words of a title and the name of a card are read out when the keyboard gets there. Neither is a stop for the Tab key. */
function goOn(el: HTMLElement): void {
  if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
  el.focus({ preventScroll: true });
}

function toTop(isAboutOne: boolean): () => void {
  scrollTo({ top: 0, behavior: 'instant' });
  const main = document.querySelector('main');
  const at = document.activeElement;
  if (main && at !== main && main.contains(at)) return () => {}; // the page knew of somewhere better, such as its first box
  if (main && !at?.closest('dialog')) main.focus({ preventScroll: true });
  let since = 0;
  const start = (): HTMLElement | null | undefined => {
    const words = title();
    if (!isAboutOne || !words) return words;
    since ||= performance.now();
    return card() ?? (performance.now() - since > CARD_PATIENCE ? words : null);
  };
  return whenThere(start, (el) => { if (!document.activeElement || document.activeElement.matches('body, main')) goOn(el); }); // unless somebody has gone on by now
}

/** Once, around everything. */
export function useArrivals(): void {
  const [path] = useLocation();
  const asks = new URLSearchParams(useSearch());
  const [see, isAboutOne] = [asks.get('see'), asks.has('at')];
  const before = useRef(path);
  const about = useRef(isAboutOne);
  about.current = isAboutOne;
  useEffect(() => {
    const hasMoved = before.current !== path;
    before.current = path;
    if (see) return whenThere(() => document.getElementById(see), (el) => { el.scrollIntoView({ block: 'start', behavior: 'instant' }); el.focus({ preventScroll: true }); });
    // A page that sends people on to another while it opens is still opening, and the browser says what that is.
    if (hasMoved && navigator.userActivation?.hasBeenActive !== false) return toTop(about.current);
  }, [path, see]);
}

/** Goes on into the card of what was just chosen with the keyboard. It is drawn a moment after that. */
export const intoCard = (): void => { requestAnimationFrame(() => { whenThere(card, goOn, CARD_PATIENCE); }); };
