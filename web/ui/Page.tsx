import { Check, Copy as CopyIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import s from './kit.module.css';
import { Tip } from './Tip.tsx';

/** Names the browser tab for as long as the page is open: 'Devices, Saltbush Brewing'. */
export function useTitle(title: string): void {
  useEffect(() => {
    const before = document.title;
    document.title = title ? `${title} | Farend` : 'Farend';
    return () => { document.title = before; };
  }, [title]);
}

/** An ordinary page that scrolls: a title, what you can do here, then the content. */
export function Page({ title, intro, actions, width = 'normal', children }: { title: string; intro?: ReactNode; actions?: ReactNode; width?: 'narrow' | 'normal' | 'full'; children: ReactNode }) {
  return (
    <div className={s.page} data-width={width}>
      <header className={s.pageHead}>
        <div className={s.pageTitle}><h1>{title}</h1>{intro && <div className={s.intro}>{intro}</div>}</div>
        {actions && <div className={s.actions}>{actions}</div>}
      </header>
      {children}
    </div>
  );
}

/** A raised area that groups one thing. `floating` adds the shadow, only for panels sitting over the 3D view or the map. */
export function Panel({ title, actions, floating, flush, className, children }: { title?: ReactNode; actions?: ReactNode; floating?: boolean; flush?: boolean; className?: string; children: ReactNode }) {
  return (
    <section className={[s.panel, floating && s.floating, className].filter(Boolean).join(' ')}>
      {(title || actions) && <header className={s.panelHead}>{title && <h2>{title}</h2>}{actions && <div className={s.actions}>{actions}</div>}</header>}
      <div className={flush ? undefined : s.panelBody}>{children}</div>
    </section>
  );
}

/** Short facts, each with its name: `<Facts><Fact name="IP address">10.20.0.2</Fact></Facts>`. Empty facts leave themselves out. */
export const Facts = ({ children }: { children: ReactNode }) => <dl className={s.facts}>{children}</dl>;
export function Fact({ name, children }: { name: string; children?: ReactNode }) {
  if (children == null || children === '' || children === false) return null;
  return <div className={s.fact}><dt>{name}</dt><dd>{children}</dd></div>;
}

/** Text worth copying, such as an address. Click it to copy. */
export function Copy({ text, what }: { text: string; what: string }) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    await writeClipboard(text);
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1600);
  };
  return (
    <Tip text={done ? 'Copied' : `Copy ${what}`}>
      <button type="button" className={`${s.copy} num`} onClick={copy} aria-label={done ? `Copied ${text}` : `Copy ${what} ${text}`}>
        {text}{done ? <Check size={13} aria-hidden="true" /> : <CopyIcon size={13} aria-hidden="true" />}
      </button>
    </Tip>
  );
}

/** Browsers only offer the clipboard on secure pages, and Farend is often opened by plain address on a home network. */
export async function writeClipboard(text: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); return; } catch { /* use the old way */ }
  const box = Object.assign(document.createElement('textarea'), { value: text });
  box.style.cssText = 'position:fixed;opacity:0';
  (document.querySelector('dialog[open]') ?? document.body).append(box);
  box.select();
  document.execCommand('copy');
  box.remove();
}
