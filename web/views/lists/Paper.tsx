// The same list on paper: every row, plain columns, and no more ink than it needs.
import { useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { openPrint } from '../../ui/index.ts';
import type { Col } from './ListTable.tsx';
import s from './list.module.css';

const today = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

/** Only drawn while the browser is printing, because on screen only a few rows are drawn at a time. */
export function Paper<T extends { id: string }>({ title, about, rows, cols }: { title: string; /** '12 of 47 devices' */ about: string; rows: T[]; cols: Col<T>[] }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const before = () => flushSync(() => setOn(true));
    const after = () => setOn(false);
    addEventListener('beforeprint', before);
    addEventListener('afterprint', after);
    return () => { removeEventListener('beforeprint', before); removeEventListener('afterprint', after); };
  }, []);
  if (!on) return null;
  // Beside the page and not inside it, so everything else can be left off the paper.
  return createPortal(
    <table className={s.paper}>
      <caption>{title}<span>{about}, printed {today.format(Date.now())}</span></caption>
      <thead><tr>{cols.map((c) => <th key={c.key}>{c.title}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.id}>{cols.map((c, i) => (i ? <td key={c.key}>{c.text(r)}</td> : <th key={c.key} scope="row">{c.text(r)}</th>))}</tr>)}</tbody>
    </table>, document.body);
}

/** Once the menu has closed, so it isn't in the picture. */
export const printPage = (): void => { requestAnimationFrame(() => requestAnimationFrame(openPrint)); };
