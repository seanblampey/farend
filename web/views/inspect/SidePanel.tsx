// The frame around whatever is selected: a panel on the right, or on a phone held upright a sheet that slides up from the bottom.
import { useEffect, useLayoutEffect, useRef, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { rem, useBeside } from '../../app/wide.ts';
import s from './panel.module.css';

export type SheetSize = 'peek' | 'half' | 'full';
/** How much of the sheet shows while it is down: its handle, then one line of a title and one of words, which are as tall as the letters are large. */
const PEEK = { px: 42, rem: 2.75 };
const peek = (): number => Math.round(PEEK.px + PEEK.rem * rem());

/** The one on the page now. */
let sheet: HTMLElement | null = null;
/** How tall the sheet is at each stop, in pixels, on this screen. */
export function sheetHeights(): Record<SheetSize, number> {
  const full = sheet?.offsetHeight || innerHeight - 120; // near enough until it is there to be measured
  return { peek: peek(), half: Math.round(full * 0.54), full };
}
/** How much of the right side of the page the panel takes up, in pixels, where it stands beside it. */
export function asideWidth(): number {
  return sheet?.offsetWidth ? document.documentElement.clientWidth - sheet.offsetLeft : Math.min(408, Math.round(innerWidth * 0.47)); // near enough as well
}

/** How far down a list was, and which one. Belongs to whoever takes the list away for a while and puts it back. */
export type ListPlace = { subject: string; top: number };

type SidePanelProps = {
  /** Read aloud, e.g. 'Core switch'. */
  label: string;
  size: SheetSize;
  onSize: (s: SheetSize) => void;
  /** Stays put while the rest scrolls, and is what shows when the sheet is low. */
  head: ReactNode;
  children: ReactNode;
  /** Scrolls back to the top when this changes. */
  subject: string;
  /** Starts where this says when it is about the same subject, and keeps it up to date. */
  place?: RefObject<ListPlace>;
};

export function SidePanel({ label, size, onSize, head: title, children, subject, place }: SidePanelProps) {
  const beside = useBeside();
  const panel = useRef<HTMLElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startY: number; open: number; y: number; at: number; speed: number; moved: boolean; handle: boolean } | null>(null);
  useLayoutEffect(() => { body.current?.scrollTo({ top: place?.current.subject === subject ? place.current.top : 0 }); }, [subject, place]);
  useLayoutEffect(() => {
    const el = panel.current;
    sheet = el;
    return () => { if (sheet === el) sheet = null; };
  }, []);
  // Without this a phone treats a flick of the sheet as the start of a scroll, and the next tap only stops it.
  useEffect(() => {
    const el = head.current;
    if (beside || !el) return;
    const still = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
    el.addEventListener('touchmove', still, { passive: false });
    return () => el.removeEventListener('touchmove', still);
  }, [beside]);

  /** What the handle says it does. */
  const step = () => onSize(size === 'half' ? 'full' : 'half');
  const down = (e: PointerEvent<HTMLElement>) => {
    const on = e.target as HTMLElement;
    if (beside || e.button !== 0 || on.closest('a, button:not([data-handle]), input')) return;
    drag.current = { startY: e.clientY, open: sheetHeights()[size], y: e.clientY, at: e.timeStamp, speed: 0, moved: false, handle: on.closest('[data-handle]') !== null };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || !panel.current) return;
    if (!d.moved && Math.abs(e.clientY - d.startY) < 5) return;
    d.moved = true;
    d.speed = (d.y - e.clientY) / Math.max(1, e.timeStamp - d.at);
    d.y = e.clientY;
    d.at = e.timeStamp;
    const open = Math.min(sheetHeights().full, Math.max(peek() * 0.7, d.open + d.startY - e.clientY));
    panel.current.style.setProperty('--open', `${open}px`);
    panel.current.dataset.dragging = 'true';
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !panel.current) return;
    delete panel.current.dataset.dragging;
    panel.current.style.removeProperty('--open');
    if (!d.moved) { if (d.handle || size === 'peek') step(); return; }
    // A flick carries on the way it was going; a slow drag settles at the nearest stop.
    const h = sheetHeights();
    const aim = d.open + d.startY - d.y + d.speed * 180;
    onSize((['peek', 'half', 'full'] as const).reduce((a, b) => (Math.abs(h[b] - aim) < Math.abs(h[a] - aim) ? b : a)));
  };

  return (
    <aside ref={panel} className={s.panel} data-beside data-size={size} aria-label={label} style={{ '--peek': `calc(${PEEK.px}px + ${PEEK.rem}rem)` } as React.CSSProperties}>
      <div ref={head} className={s.head} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <button type="button" data-handle className={s.handle} aria-label={size === 'full' ? 'Make the panel smaller' : 'Make the panel bigger'} aria-expanded={size !== 'peek'}
          onClick={(e) => { if (e.detail === 0) step(); }} />
        {title}
      </div>
      <div ref={body} className={s.body} inert={!beside && size === 'peek'} onScroll={place && ((e) => { if (e.target === e.currentTarget) place.current = { subject, top: e.currentTarget.scrollTop }; })}>{children}</div>
    </aside>
  );
}
