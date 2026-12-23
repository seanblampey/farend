import { useSyncExternalStore } from 'react';

// Matches the width where the shell swaps its tabs for the bar along the bottom.
const wide = matchMedia('(min-width: 941px)');
const watch = (w: () => void) => { wide.addEventListener('change', w); return () => wide.removeEventListener('change', w); };
/** True on screens with room for a panel beside the picture; false on phones, where it becomes a sheet. */
export const useWide = (): boolean => useSyncExternalStore(watch, () => wide.matches);
