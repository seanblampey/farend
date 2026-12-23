import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Link } from 'wouter';
import { Busy } from './Busy.tsx';
import s from './kit.module.css';
import { Tip } from './Tip.tsx';

type Look = {
  /** 'main' is jacket yellow: at most one on screen. */
  look?: 'main' | 'solid' | 'line' | 'plain' | 'danger';
  size?: 'small' | 'normal' | 'large';
  wide?: boolean;
  icon?: ReactNode;
};
const classes = ({ look = 'line', size = 'normal', wide }: Look, extra = '', square = false): string =>
  [s.button, s[look], size !== 'normal' && s[size], wide && s.wide, square && s.icon, extra].filter(Boolean).join(' ');

type ButtonProps = Look & { busy?: boolean; ref?: Ref<HTMLButtonElement> } & ButtonHTMLAttributes<HTMLButtonElement>;

export function Button({ look, size, wide, icon, busy, children, className, disabled, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} className={classes({ look, size, wide }, className)} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy ? <Busy /> : icon}
      {children}
    </button>
  );
}

/** A button that is only an icon. `label` is read aloud and shown as a tip. */
export function IconButton({ look = 'plain', size, icon, label, keys, className, type = 'button', ...rest }: Omit<ButtonProps, 'children' | 'busy' | 'wide'> & { label: string; keys?: string }) {
  return (
    <Tip text={label} keys={keys}>
      <button type={type} className={classes({ look, size }, className, true)} aria-label={label} {...rest}>{icon}</button>
    </Tip>
  );
}

type LinkProps = Look & { to?: string; href?: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>;

/** Looks like a button, goes somewhere. `to` stays inside Farend; `href` leaves it or downloads a file. */
export function ButtonLink({ look, size, wide, icon, to, href, children, className, ...rest }: LinkProps) {
  const cls = classes({ look, size, wide }, className);
  return to != null
    ? <Link to={to} className={cls} {...rest}>{icon}{children}</Link>
    : <a href={href} className={cls} {...rest}>{icon}{children}</a>;
}
