import { cloneElement, useEffect, useId, useRef, useState, type ReactElement } from 'react';
import s from './kit.module.css';
import { placeNear } from './place.ts';

type Child = ReactElement<Record<string, unknown>>;

/** A short label on hover or keyboard focus. Never the only place something is said. */
export function Tip({ text, keys, children }: { text: string; keys?: string; children: Child }) {
  const [on, setOn] = useState(false);
  const tip = useRef<HTMLSpanElement>(null);
  const at = useRef<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = useId();
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const el = tip.current;
    if (!on || !el || !at.current) return;
    el.showPopover();
    placeNear(el, at.current, 'above', 7);
    const hide = () => setOn(false);
    // It may cover something, so it can be put away without moving the mouse. The page still gets the key.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    addEventListener('scroll', hide, true);
    addEventListener('keydown', key, true);
    return () => { removeEventListener('scroll', hide, true); removeEventListener('keydown', key, true); };
  }, [on]);
  const show = (el: EventTarget, delay: number) => {
    at.current = el as HTMLElement;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOn(true), delay);
  };
  const hide = () => { clearTimeout(timer.current); setOn(false); };
  const p = children.props;
  const also = (name: string) => (e: unknown) => (p[name] as ((e: unknown) => void) | undefined)?.(e);
  return (
    <>
      {cloneElement(children, {
        onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') show(e.currentTarget, 450); also('onPointerEnter')(e); },
        onPointerLeave: (e: React.PointerEvent) => { hide(); also('onPointerLeave')(e); },
        onPointerDown: (e: React.PointerEvent) => { hide(); also('onPointerDown')(e); },
        onFocus: (e: React.FocusEvent) => { if ((e.currentTarget as HTMLElement).matches(':focus-visible')) show(e.currentTarget, 150); also('onFocus')(e); },
        onBlur: (e: React.FocusEvent) => { hide(); also('onBlur')(e); },
      })}
      {on && <span ref={tip} id={id} popover="manual" className={s.tip} aria-hidden="true">{text}{keys && <> <kbd className={s.key}>{keys}</kbd></>}</span>}
    </>
  );
}
