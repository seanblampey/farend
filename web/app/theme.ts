// Light or dark: follows the device until someone chooses. The rack view can also turn the room dark for a while.
import { useEffect, useSyncExternalStore } from 'react';

export type ThemeChoice = 'device' | 'light' | 'dark';
const KEY = 'farend-theme';
const prefersDark = matchMedia('(prefers-color-scheme: dark)');
const watchers = new Set<() => void>();
let choice: ThemeChoice = 'device';
try { const v = localStorage.getItem(KEY); if (v === 'light' || v === 'dark') choice = v; } catch { /* storage can be switched off */ }
let lightsOff = 0;

export const currentTheme = (): 'light' | 'dark' => (lightsOff > 0 ? 'dark' : choice === 'device' ? (prefersDark.matches ? 'dark' : 'light') : choice);

function apply(): void {
  const t = currentTheme();
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#1c2224' : '#e3e8e6');
  for (const w of watchers) w();
}
prefersDark.addEventListener('change', apply);

export function chooseTheme(next: ThemeChoice): void {
  choice = next;
  try { if (next === 'device') localStorage.removeItem(KEY); else localStorage.setItem(KEY, next); } catch { /* fine without it */ }
  apply();
}
const subscribe = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
export const useTheme = (): 'light' | 'dark' => useSyncExternalStore(subscribe, currentTheme);
export const useThemeChoice = (): ThemeChoice => useSyncExternalStore(subscribe, () => choice);

/** While `off` is true the whole page goes dark, whatever was chosen. */
export function useLightsOff(off: boolean): void {
  useEffect(() => {
    if (!off) return;
    lightsOff++;
    apply();
    return () => { lightsOff--; apply(); };
  }, [off]);
}

const stillness = matchMedia('(prefers-reduced-motion: reduce)');
export const useReducedMotion = (): boolean => useSyncExternalStore((w) => { stillness.addEventListener('change', w); return () => stillness.removeEventListener('change', w); }, () => stillness.matches);
