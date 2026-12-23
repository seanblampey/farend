import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useSyncExternalStore, type FocusEvent } from 'react';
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

/** The `ref` of a bar along the bottom of a page or a window: messages sit above it for as long as it is there. It may slide in, or ride up with the end of the page, so where it is gets looked up each time. */
export function messagesAbove(bar: HTMLElement | null) {
  if (!bar) return;
  const dialog = bar.closest('dialog');
  const on = (dialog ?? document.documentElement).style;
  let was = -1;
  const place = () => {
    const now = bar.offsetHeight ? Math.max(0, Math.round(innerHeight - bar.getBoundingClientRect().top)) : 0;
    if (now !== was) on.setProperty('--dock', `${was = now}px`);
  };
  const sized = new ResizeObserver(place);
  sized.observe(bar);
  if (dialog) sized.observe(dialog); // it sits in the middle, so its bar moves with it
  const from = dialog ?? bar;
  for (const moved of ['animationend', 'transitionend']) from.addEventListener(moved, place);
  addEventListener('resize', place);
  addEventListener('scroll', place, { passive: true });
  return () => {
    sized.disconnect();
    for (const moved of ['animationend', 'transitionend']) from.removeEventListener(moved, place);
    removeEventListener('resize', place);
    removeEventListener('scroll', place);
    on.removeProperty('--dock');
  };
}

/** Nothing leaves while someone is pointing at it or has the keyboard on it. */
const hold = () => { for (const t of timers.values()) clearTimeout(t); };
const letGo = () => { for (const t of list) dropIn(t.id, 3000); };

const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
/** The first message to come after each window opened. Older ones belong to the page behind it. */
const since = new WeakMap<HTMLDialogElement, number>();

/** Messages sit at the bottom of the page, or inside the window that was open when they came, because nothing outside that can be pressed. */
export function Toasts() {
  const all = useSyncExternalStore(watch, () => list, () => list);
  const inside = useTopModal();
  if (inside && !since.has(inside)) since.set(inside, next);
  const from = inside ? since.get(inside)! : Infinity;
  const [behind, within] = useMemo(() => [all.filter((t) => t.id < from), all.filter((t) => t.id >= from)], [all, from]);
  return <><Shelf items={behind} covered={!!inside} />{inside && createPortal(<Shelf items={within} />, inside)}</>;
}

/** Always on the page, even when empty: a screen reader only reads out what is added to something it already knows. */
function Shelf({ items, covered = false }: { items: Toast[]; /** A window is open in front of it. */ covered?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  /** Where the keyboard was before it came here. */
  const before = useRef<HTMLElement | null>(null);
  const comes = (e: FocusEvent) => { hold(); const from = e.relatedTarget as HTMLElement | null; if (from && !box.current?.contains(from)) before.current = from; };
  // The button is about to go, so the keyboard goes back to where it was instead of to the top of the page.
  const done = (t: Toast) => { drop(t.id); letGo(); (before.current?.isConnected ? before.current : document.querySelector('main'))?.focus({ preventScroll: true }); };
  // The top layer keeps messages above everything else; re-opening moves them back to the top.
  useEffect(() => {
    const el = box.current;
    if (!el?.isConnected) return; // its window has just closed, and the one on the page takes over
    const isOpen = el.matches(':popover-open');
    if (covered && isOpen && items.length) return; // at the top it would be in front of the window
    if (isOpen) el.hidePopover();
    if (items.length && !covered) el.showPopover();
  }, [items, covered]);
  return (
    <div ref={box} popover="manual" className={s.toasts} role="status" aria-live="polite" onPointerEnter={hold} onPointerLeave={letGo} onFocus={comes} onBlur={letGo}>
      {items.map((t) => (
        <div key={t.id} className={s.toast} data-tone={t.tone} role={t.tone === 'bad' ? 'alert' : undefined}>
          <span>{t.text}</span>
          {t.action && <Button size="small" onClick={() => { t.action?.run(); done(t); }}>{t.action.label}</Button>}
          <IconButton size="small" icon={<X size={16} />} label="Dismiss" onClick={() => done(t)} />
        </div>
      ))}
    </div>
  );
}
