import { X } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Button, IconButton } from './Button.tsx';
import s from './kit.module.css';
import { useTopModal } from './modal.ts';

type Toast = { id: number; text: string; tone: 'plain' | 'bad'; action?: { label: string; run: () => void }; about?: string };
let list: Toast[] = [];
let next = 1;
const watchers = new Set<() => void>();
const set = (l: Toast[]) => { list = l; for (const w of watchers) w(); };
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const drop = (id: number) => { clearTimeout(timers.get(id)); timers.delete(id); set(list.filter((t) => t.id !== id)); };
const dropIn = (id: number, ms: number) => { clearTimeout(timers.get(id)); timers.set(id, setTimeout(() => drop(id), ms)); };

/**
 * A short message at the bottom of the screen. Bad news stays longer. The same words are never stacked twice,
 * and a newer message `about` the same thing takes the older one's place.
 */
export function say(text: string, o: { tone?: Toast['tone']; action?: Toast['action']; about?: string } = {}): void {
  for (const t of list) if (t.text === text || (o.about && t.about === o.about)) drop(t.id);
  const id = next++;
  set([...list.slice(-2), { id, text, tone: o.tone ?? 'plain', action: o.action, about: o.about }]);
  dropIn(id, o.tone === 'bad' ? 9000 : o.action ? 7000 : 4000);
}
/** Takes away a message that is no longer true. */
export function unsay(about: string): void { for (const t of list) if (t.about === about) drop(t.id); }

/** The `ref` of a bar floating at the bottom of a page: messages sit above it for as long as it is there. */
export function messagesAbove(bar: HTMLElement | null) {
  if (!bar) return;
  const root = document.documentElement.style;
  const sized = new ResizeObserver(() => root.setProperty('--dock', `${Math.round(innerHeight - bar.getBoundingClientRect().top)}px`));
  sized.observe(bar);
  return () => { sized.disconnect(); root.removeProperty('--dock'); };
}

/** Nothing leaves while someone is pointing at it or has the keyboard on it. */
const hold = () => { for (const t of timers.values()) clearTimeout(t); };
const letGo = () => { for (const t of list) dropIn(t.id, 3000); };

const NONE: Toast[] = [];

/** Messages sit at the bottom of the page, or inside the window that covers it, because nothing outside that can be pressed. */
export function Toasts() {
  const inside = useTopModal();
  return <><Shelf idle={!!inside} />{inside && createPortal(<Shelf />, inside)}</>;
}

/** Always on the page, even when empty: a screen reader only reads out what is added to something it already knows. */
function Shelf({ idle = false }: { idle?: boolean }) {
  const all = useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, () => list, () => list);
  const items = idle ? NONE : all;
  const box = useRef<HTMLDivElement>(null);
  // The top layer keeps messages above everything else; re-opening moves them back to the top.
  useEffect(() => {
    const el = box.current;
    if (!el?.isConnected) return; // its window has just closed, and the one on the page takes over
    if (el.matches(':popover-open')) el.hidePopover();
    if (items.length) el.showPopover();
  }, [items]);
  return (
    <div ref={box} popover="manual" className={s.toasts} role="status" aria-live="polite" onPointerEnter={hold} onPointerLeave={letGo} onFocus={hold} onBlur={letGo}>
      {items.map((t) => (
        <div key={t.id} className={s.toast} data-tone={t.tone} role={t.tone === 'bad' ? 'alert' : undefined}>
          <span>{t.text}</span>
          {t.action && <Button size="small" onClick={() => { t.action?.run(); drop(t.id); letGo(); }}>{t.action.label}</Button>}
          <IconButton size="small" icon={<X size={16} />} label="Dismiss" onClick={() => { drop(t.id); letGo(); }} />
        </div>
      ))}
    </div>
  );
}
