// The top of every page under the wall: the way back, a name, and what can be done here.
import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'wouter';
import s from './type.module.css';

type HeadProps = { back: string; backTo: string; title: string; children?: ReactNode; actions?: ReactNode; /** They come and go, so they get a place where nothing has to make room for them. */ passing?: boolean; /** The page puts the keyboard somewhere better by itself. */ keepFocus?: boolean };

export function Head({ back, backTo, title, children, actions, passing, keepFocus = false }: HeadProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The view changes without the page loading again, so someone using a keyboard or a screen reader has to be brought along.
  useEffect(() => { if (!keepFocus) heading.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <header className={s.head} data-passing={passing || undefined}>
      <Link to={backTo} className={s.back}><ChevronLeft size={16} aria-hidden="true" />{back}</Link>
      <div>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {children && <p className={s.sub}>{children}</p>}
      </div>
      {actions && <div className={s.actions}>{actions}</div>}
    </header>
  );
}
