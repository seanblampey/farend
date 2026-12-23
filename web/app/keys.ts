import { useEffect, useRef } from 'react';

type Keys = Record<string, (e: KeyboardEvent) => void>;
const mac = /Mac|iPhone|iPad/.test(navigator.platform);

/** How a shortcut is written for this person's keyboard: 'mod+k' is 'Ctrl K' or '⌘K'. */
export const keyText = (combo: string): string => {
  const parts = combo.split('+').map((k) => (k === 'mod' ? (mac ? '⌘' : 'Ctrl') : k === 'shift' ? (mac ? '⇧' : 'Shift') : k === 'escape' ? 'Esc' : k.length === 1 ? k.toUpperCase() : k));
  return parts.join(mac ? '' : ' ');
};

const nameOf = (e: KeyboardEvent): string => {
  const key = e.key.toLowerCase();
  const shifted = e.shiftKey && (key.length > 1 || /[a-z]/.test(key));
  return `${e.ctrlKey || e.metaKey ? 'mod+' : ''}${shifted ? 'shift+' : ''}${key}`;
};
const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || t.matches('input:not([type=checkbox],[type=radio],[type=range]), textarea, select'));

/**
 * Keyboard shortcuts for a page: `useKeys({ 'mod+k': open, l: lights })`. They stay out of the way while someone is typing
 * or a window is open. 'mod+k' is the exception and works while typing.
 */
export function useKeys(keys: Keys, on = true): void {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    if (!on) return;
    const down = (e: KeyboardEvent) => {
      const name = nameOf(e);
      const run = latest.current[name];
      if (!run || e.defaultPrevented || e.altKey || e.isComposing) return;
      if (document.querySelector('dialog[open]') || (typing(e.target) && name !== 'mod+k')) return;
      e.preventDefault();
      run(e);
    };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, [on]);
}
