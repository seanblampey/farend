import { Check } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode, cloneElement } from 'react';
import { Link } from 'wouter';
import s from './kit.module.css';
import { placeNear } from './place.ts';

type Trigger = ReactElement<{ onClick?: unknown; 'aria-haspopup'?: 'menu'; 'aria-expanded'?: boolean; 'aria-controls'?: string; ref?: unknown }>;

/** A list of actions that opens from a button. Arrow keys, Home, End, Escape and typing a first letter all work. */
export function Menu({ button, label, align = 'start', children }: { button: Trigger; label: string; align?: 'start' | 'end'; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pop = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const id = useId();
  useEffect(() => {
    const el = pop.current;
    if (!open || !el || !anchor.current) return;
    // The browser shuts a menu for any press beside it. Told which button it belongs to, it leaves a press on that to us.
    if (anchor.current instanceof HTMLButtonElement) anchor.current.popoverTargetElement = el;
    el.showPopover();
    placeNear(el, anchor.current, 'below', 6, align);
    items(el)[0]?.focus();
    const reposition = () => anchor.current && placeNear(el, anchor.current, 'below', 6, align);
    addEventListener('resize', reposition);
    return () => removeEventListener('resize', reposition);
  }, [open, align]);
  const items = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)')];
  const close = () => { pop.current?.hidePopover(); anchor.current?.focus(); };
  const onKeyDown = (e: KeyboardEvent) => {
    const all = pop.current ? items(pop.current) : [];
    const i = all.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => { e.preventDefault(); all[(n + all.length) % all.length]?.focus(); };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(all.length - 1);
    else if (e.key === 'Tab') close();
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const next = [...all.slice(i + 1), ...all.slice(0, i + 1)].find((x) => x.textContent?.trim().toLowerCase().startsWith(e.key.toLowerCase()));
      if (next) next.focus();
    }
  };
  return (
    <>
      {cloneElement(button, {
        'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-controls': open ? id : undefined,
        onClick: (e: React.MouseEvent) => {
          e.preventDefault(); // or the browser would open or shut it as well
          anchor.current = e.currentTarget as HTMLElement;
          if (open) close(); else setOpen(true);
        },
      })}
      {open && (
        <div ref={pop} id={id} popover="auto" role="menu" aria-label={label} className={s.pop} onKeyDown={onKeyDown}
          onToggle={(e) => { if (e.newState === 'closed') setOpen(false); }}
          onClick={(e) => { if ((e.target as HTMLElement).closest('[role^="menuitem"]:not([data-stay])')) close(); }}>
          {children}
        </div>
      )}
    </>
  );
}

type ItemProps = { icon?: ReactNode; end?: ReactNode; bad?: boolean; disabled?: boolean; children: ReactNode };
export function MenuItem({ icon, end, bad, disabled, children, onSelect, to, href, checked }: ItemProps & { onSelect?: () => void; to?: string; href?: string; checked?: boolean }) {
  const inner = <>{icon}<span className="clip">{children}</span>{(end || checked) && <span className={s.itemEnd}>{end}{checked && <Check size={16} aria-hidden="true" />}</span>}</>;
  const cls = `${s.item} ${bad ? s.itemBad : ''}`;
  if (to != null) return <Link to={to} role="menuitem" className={cls} aria-current={checked || undefined} onClick={onSelect}>{inner}</Link>;
  if (href != null) return <a href={href} role="menuitem" className={cls} onClick={onSelect}>{inner}</a>;
  return <button type="button" role={checked == null ? 'menuitem' : 'menuitemradio'} aria-checked={checked} className={cls} disabled={disabled} onClick={onSelect}>{inner}</button>;
}
export const MenuRule = () => <hr className={s.rule} />;
export const MenuTitle = ({ children }: { children: ReactNode }) => <div className={s.menuTitle}>{children}</div>;
