import { useSyncExternalStore } from 'react';

const watching = (query: string) => {
  const media = matchMedia(query);
  const watch = (w: () => void) => { media.addEventListener('change', w); return () => media.removeEventListener('change', w); };
  return (): boolean => useSyncExternalStore(watch, () => media.matches);
};

/** A phone on its side: width to spare, but no height. The stylesheets say it in the same words. */
const LYING = '(min-width: 640px) and (max-width: 940px) and (max-height: 480px)';

/** True on a big screen, false on phones. It changes where the shell swaps its tabs for the bar along the bottom. */
export const useWide = watching('(min-width: 941px)');
/** True where a card stands beside the page: on a big screen, and on a phone on its side. On a phone held upright it is a sheet that slides up over the page. */
export const useBeside = watching(`(min-width: 941px), ${LYING}`);
/** True on a phone, where one row of a few buttons is all there is room for. */
export const useNarrow = watching(`(max-width: 480px), ${LYING}`);

/** How far the camera or the round corners of a phone on its side come into the left of the page, in pixels. */
export const notch = (): number => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--notch-l')) || 0;
