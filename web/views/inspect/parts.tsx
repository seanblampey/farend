// What every card in the side panel is made of.
import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Target } from '../../../shared/live.ts';
import { useSite } from '../../app/site.tsx';
import s from './inspect.module.css';

export function Section({ title, end, children }: { title?: ReactNode; end?: ReactNode; children: ReactNode }) {
  return (
    <section className={s.section}>
      {title && <div className={s.sectionHead}><h3>{title}</h3>{end}</div>}
      {children}
    </section>
  );
}

/** A section that starts closed, for things people only sometimes need. */
export function Fold({ title, count, children }: { title: string; count?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className={s.fold}>
      <h3><button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}><span>{title}</span>{count != null && <span className="quiet num">{count}</span>}<ChevronDown size={17} aria-hidden="true" /></button></h3>
      {open && <div className={s.foldBody}>{children}</div>}
    </section>
  );
}

/** One line in a list. With `to` or `onClick` it is a button. */
export function Row({ icon, title, detail, end, to, onClick, on }: { icon?: ReactNode; title: ReactNode; detail?: ReactNode; end?: ReactNode; to?: Target; onClick?: () => void; on?: boolean }) {
  const select = useSite((x) => x.select);
  const inside = <>{icon && <span className={s.rowIcon}>{icon}</span>}<span className={s.rowText}><span className={s.rowTitle}>{title}</span>{detail && <span className={s.rowDetail}>{detail}</span>}</span>{end && <span className={s.rowEnd}>{end}</span>}</>;
  const go = onClick ?? (to && (() => select(to)));
  return <li>{go ? <button type="button" className={s.row} data-on={on || undefined} aria-current={on || undefined} onClick={go}>{inside}</button> : <div className={s.row}>{inside}</div>}</li>;
}

/** Words inside a sentence that take you to something. */
export function Jump({ to, children }: { to: Target; children: ReactNode }) {
  const select = useSite((x) => x.select);
  return <button type="button" className={s.jump} onClick={() => select(to)}>{children}</button>;
}
