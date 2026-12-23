import { useSyncExternalStore } from 'react';

const watching = (query: string) => {
  const media = matchMedia(query);
  const watch = (w: () => void) => { media.addEventListener('change', w); return () => media.removeEventListener('change', w); };
  return (): boolean => useSyncExternalStore(watch, () => media.matches);
};

/** True on screens with room for a panel beside the picture; false on phones, where it becomes a sheet. Matches the width where the shell swaps its tabs for the bar along the bottom. */
export const useWide = watching('(min-width: 941px)');
/** True on a phone held upright, where one row of buttons is all there is room for. */
export const useNarrow = watching('(max-width: 480px)');
