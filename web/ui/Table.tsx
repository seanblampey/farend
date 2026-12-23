import { ArrowDown, ArrowUp } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import s from './kit.module.css';

export type Column<T> = {
  key: string;
  title: string;
  cell: (row: T) => ReactNode;
  /** Makes the heading sort. Numbers inside words sort the way people count: port 9 before port 10. Empty values go last. */
  sort?: (row: T) => string | number | null;
  width?: string;
  /** Lines up on the right. */
  number?: boolean;
};

type TableProps<T> = {
  /** Read aloud, e.g. 'Devices at Saltbush Brewing'. */
  label: string;
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  /** Makes rows clickable. The first column becomes a real button, so it works from the keyboard. */
  onRow?: (row: T) => void;
  selected?: string | null;
  sortBy?: { key: string; down?: boolean };
};

const order = new Intl.Collator('en-AU', { numeric: true, sensitivity: 'base' });
const STEP = 150;

/** A list with columns. On a phone each row stacks into a small block. The first column names the row. */
export function Table<T>({ label, rows, columns, rowKey, onRow, selected, sortBy }: TableProps<T>) {
  const [sort, setSort] = useState(sortBy ?? null);
  const [shown, setShown] = useState(STEP);
  const more = useRef<HTMLTableRowElement>(null);
  const sorted = useMemo(() => {
    const by = sort && columns.find((c) => c.key === sort.key)?.sort;
    if (!by) return rows;
    const way = sort.down ? -1 : 1;
    return rows.map((row) => ({ row, v: by(row) })).sort((a, b) => {
      const [x, y] = [a.v ?? '', b.v ?? ''];
      if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1;
      return way * (typeof x === 'number' && typeof y === 'number' ? x - y : order.compare(String(x), String(y)));
    }).map((x) => x.row);
  }, [rows, columns, sort]);
  // Long lists fill in as they are scrolled, so thousands of rows stay quick.
  const rest = sorted.length - shown;
  useEffect(() => {
    if (rest <= 0 || !more.current) return;
    const seen = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setShown((n) => n + STEP); }, { rootMargin: '600px' });
    seen.observe(more.current);
    return () => seen.disconnect();
  }, [rest]);
  const turn = (key: string) => setSort((now) => (now?.key !== key ? { key } : { key, down: !now.down }));
  return (
    <table className={s.table} aria-label={label} aria-rowcount={rows.length + 1}>
      <thead>
        <tr>
          {columns.map((c) => {
            const on = sort?.key === c.key;
            return (
              <th key={c.key} scope="col" style={{ width: c.width }} data-number={c.number || undefined} aria-sort={on ? (sort.down ? 'descending' : 'ascending') : undefined}>
                {c.sort ? <button type="button" className={s.sort} data-on={on || undefined} onClick={() => turn(c.key)}>{c.title}{on && sort.down ? <ArrowDown size={13} aria-hidden="true" /> : <ArrowUp size={13} aria-hidden="true" />}</button> : c.title}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {sorted.slice(0, shown).map((row) => {
          const key = rowKey(row);
          return (
            <tr key={key} data-on={selected === key || undefined} data-click={onRow ? true : undefined}
              onClick={onRow && ((e) => { if (!(e.target as HTMLElement).closest('a, button, input, select, label')) onRow(row); })}>
              {columns.map((c, i) => {
                const inside = c.cell(row);
                const empty = inside == null || inside === '' || inside === false;
                return i === 0
                  ? <th key={c.key} scope="row">{onRow ? <button type="button" className={s.rowButton} aria-current={selected === key || undefined} onClick={() => onRow(row)}>{inside}</button> : inside}</th>
                  : <td key={c.key} data-title={c.title} data-number={c.number || undefined} data-empty={empty || undefined} className={c.number ? 'num' : undefined}>{inside}</td>;
              })}
            </tr>
          );
        })}
        {rest > 0 && <tr ref={more}><td colSpan={columns.length} className="quiet">{rest.toLocaleString('en-AU')} more</td></tr>}
      </tbody>
    </table>
  );
}
