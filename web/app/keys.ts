import { useEffect, useRef } from 'react';

type Keys = Record<string, (e: KeyboardEvent) => void>;
const mac = /Mac|iPhone|iPad/.test(navigator.platform);

const WRITTEN: Record<string, string> = { mod: mac ? '⌘' : 'Ctrl', shift: mac ? '⇧' : 'Shift', escape: 'Esc', up: '↑', down: '↓', home: 'Home', end: 'End', arrows: 'Arrow keys', '-': '−' };
/** How a shortcut is written for this person's keyboard: 'mod+k' is 'Ctrl K' or '⌘K'. */
export const keyText = (combo: string): string => combo.split(/\+(?=.)/).map((k) => WRITTEN[k] ?? (k.length === 1 ? k.toUpperCase() : k)).join(mac ? '' : ' ');

const nameOf = (e: KeyboardEvent): string => {
  const key = e.key.toLowerCase();
  const shifted = e.shiftKey && (key.length > 1 || /[a-z]/.test(key));
  return `${e.ctrlKey || e.metaKey ? 'mod+' : ''}${shifted ? 'shift+' : ''}${key}`;
};
const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || t.matches('input:not([type=checkbox],[type=radio],[type=range]), textarea, select'));

/** A window or a menu that is open gets every key first: Escape puts it away and nothing else, and letters are for finding things in it. */
const somethingOpen = (): boolean => document.querySelector('dialog[open], [role=menu]:popover-open') !== null;

/**
 * Keyboard shortcuts for a page: `useKeys({ 'mod+k': open, l: lights })`. They stay out of the way while someone is typing
 * or a window or a menu is open. 'mod+k' is the exception and works while typing.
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
      if (somethingOpen() || (typing(e.target) && name !== 'mod+k')) return;
      e.preventDefault();
      run(e);
    };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, [on]);
}
