// A long list with columns. Only the rows on screen are drawn, so thousands stay quick; several can be chosen at once; and where
// there is no room for columns each row becomes a small block.
import { ArrowDown, ArrowUp } from 'lucide-react';
import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { forLetters, useBeside } from '../../app/wide.ts';
import s from './list.module.css';
import { between, rowsInView, type Sort } from './lists.ts';

export type Col<T> = {
  key: string;
  title: string;
  /** The cell in plain words: for paper, for the tip when it doesn't fit, and for sorting unless `sort` says otherwise. */
  text: (row: T) => string;
  cell?: (row: T) => ReactNode;
  sort?: (row: T) => string | number | null;
  /** A grid track, e.g. 'minmax(0, 2fr)'. One that is always the same is in rem, so that it grows along with the letters. */
  width: string;
  /** Left out when the list is narrower than this many pixels, or than as much more as the letters are larger. */
  from?: number;
  /** Lines up on the right. */
  number?: boolean;
};
export type ListHandle = {
  /** Moves the keyboard to a row, counting from 0. `still` leaves the page where it is, and does nothing when the row isn't drawn. */
  focus: (index: number, still?: boolean) => void;
  /** Moves the keyboard back to the row it was on last, or to what is in its place now. */
  back: () => void;
};

type ListTableProps<T> = {
  ref?: Ref<ListHandle>;
  label: string;
  rows: T[];
  /** The first column names the row and is the button that opens it. */
  cols: Col<T>[];
  nameOf: (row: T) => string;
  /** The same row where there is no room for columns. */
  block: (row: T) => ReactNode;
  /** `how` says whether it was a click, Enter, or the arrow keys moving along with the panel already open. */
  onOpen: (id: string, how: 'click' | 'key' | 'along') => void;
  /** The row that is showing in the side panel. */
  open: string | null;
  /** Leave out for people who may only look. */
  picked?: Set<string>;
  onPick?: (ids: Set<string>) => void;
  /** Blocks only have boxes while someone is choosing, so a thumb scrolling past can't tick them. */
  choosing?: boolean;
  sort: Sort | null;
  onSort: (s: Sort) => void;
  /** Pressing Up on the first row. */
  onTop?: () => void;
  onStacked?: (stacked: boolean) => void;
};

/** Narrower than this and rows become blocks. The side panel on a small laptop still leaves room for a few columns. */
const STACK = 470;
const NO_ONE = new Set<string>();

export function ListTable<T extends { id: string }>({ ref, label, rows, cols, nameOf, block, onOpen, open, picked = NO_ONE, onPick, choosing = false, sort, onSort, onTop, onStacked }: ListTableProps<T>) {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLElement>(null);
  const last = useRef<string | null>(null);
  const opened = useRef<string | null>(null);
  /** Where a row was on the screen when it was clicked. */
  const held = useRef<{ id: string; top: number } | null>(null);
  /** For letters of the usual size. */
  const [width, setWidth] = useState(0);
  /** The row the Tab key stops at. The arrow keys go on from there, so a long list is one stop and not thousands. */
  const [stop, setStop] = useState<{ id: string; i: number } | null>(null);
  const beside = useBeside();
  const stacked = width > 0 && width < STACK;
  const { view, reveal } = useWindow(body, rows.length, width ? `${stacked}` : '');

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(forLetters(el.clientWidth));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => { onStacked?.(stacked); }, [stacked, onStacked]);
  useImperativeHandle(ref, () => ({
    focus: (i, still) => (still ? body.current?.querySelector(`[data-i="${i}"]`) : reveal(i))?.querySelector('button')?.focus({ preventScroll: true }),
    back: () => body.current?.querySelector<HTMLElement>('button[tabindex="0"]')?.focus({ preventScroll: true }),
  }), [reveal]);

  // Bring what was opened into sight: from a link, from the side panel, or when the sheet on a phone has just covered it.
  useEffect(() => {
    if (!open) { opened.current = null; return; }
    if (opened.current === open || !width) return;
    const i = rows.findIndex((r) => r.id === open);
    if (i < 0) return;
    const soon = requestAnimationFrame(() => {
      opened.current = open;
      // The panel takes some of the width, so what is above the list can wrap and push it down. The row that was clicked stays under the pointer.
      const row = body.current?.querySelector(`[data-i="${i}"]`);
      if (row && held.current?.id === open) scrollBy({ top: row.getBoundingClientRect().top - held.current.top, behavior: 'instant' });
      held.current = null;
      reveal(i, beside ? 1 : 0.42);
    });
    return () => cancelAnimationFrame(soon);
  }, [open, rows, width, beside, reveal]);

  // The handlers stay the same between draws, so rows that haven't changed aren't drawn again.
  const now = useRef({ rows, picked, onPick, onOpen, onTop, choosing, stacked });
  now.current = { rows, picked, onPick, onOpen, onTop, choosing, stacked };
  const pick = useCallback((id: string, range: boolean) => {
    const { rows: all, picked: before, onPick: set } = now.current;
    const next = new Set(before);
    const add = !before.has(id);
    for (const x of range ? between(all, last.current, id) : [id]) { if (add || range) next.add(x); else next.delete(x); }
    last.current = id;
    set?.(next);
  }, []);
  const press = useCallback((id: string, e: MouseEvent) => {
    const { onPick: set, choosing: on, stacked: small, onOpen: go } = now.current;
    if (set && (e.shiftKey || e.ctrlKey || e.metaKey || (small && on))) { pick(id, e.shiftKey); return; }
    const row = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-i]');
    opened.current = null;
    held.current = row && { id, top: row.getBoundingClientRect().top };
    row?.querySelector('button')?.focus({ preventScroll: true }); // so the arrow keys carry on from here
    go(id, e.detail === 0 ? 'key' : 'click');
  }, [pick]);

  const onKeyDown = (e: KeyboardEvent) => {
    const at = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
    if (!at || e.altKey || e.ctrlKey || e.metaKey) return;
    const i = Number(at.dataset.i);
    const page = Math.max(1, Math.floor(innerHeight / (view.h || 40)) - 4);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, PageDown: i + page, PageUp: i - page, Home: 0, End: rows.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (to < 0 && i === 0) { onTop?.(); return; }
    const next = Math.max(0, Math.min(rows.length - 1, to));
    if (e.shiftKey && onPick) onPick(new Set([...picked, ...between(rows, rows[i].id, rows[next].id)]));
    else if (open && beside) { opened.current = rows[next].id; onOpen(rows[next].id, 'along'); }
    reveal(next)?.querySelector<HTMLElement>((e.target as HTMLElement).matches('input') ? 'input' : 'button')?.focus({ preventScroll: true });
  };

  const onFocus = (e: FocusEvent) => {
    const i = Number(e.target.closest<HTMLElement>('[data-i]')?.dataset.i ?? -1);
    if (rows[i]) setStop({ id: rows[i].id, i });
  };

  const boxed = !!onPick && (!stacked || choosing);
  const shown = useMemo(() => cols.filter((c) => !c.from || width >= c.from), [cols, width]);
  const drawn = rows.slice(view.from, view.to);
  const tabbed = (drawn.find((r) => r.id === stop?.id) ?? drawn.find((r) => r.id === open) ?? drawn[stop ? Math.min(stop.i, rows.length - 1) - view.from : 0] ?? drawn[0])?.id;
  const gap: CSSProperties = { paddingTop: view.from * view.h, paddingBottom: Math.max(0, rows.length - view.to) * view.h };
  const row = (r: T, k: number) => {
    const p = { row: r, i: view.from + k, name: nameOf(r), on: open === r.id, stop: tabbed === r.id, boxed, checked: boxed && picked.has(r.id), onPress: press, onPick: pick };
    return stacked ? <Block key={r.id} {...p} block={block} /> : <Row key={r.id} {...p} cols={shown} />;
  };
  return (
    <div ref={box} className={s.list} onKeyDown={onKeyDown} onFocus={onFocus} onMouseDown={(e) => { if (e.shiftKey && onPick) e.preventDefault(); /* no text selected while taking a range */ }}>
      {width > 0 && (stacked
        ? <ul ref={body as Ref<HTMLUListElement>} className={s.blocks} aria-label={label} style={gap}>{drawn.map(row)}</ul>
        : (
          <table role="table" className={s.table} aria-label={label} aria-rowcount={rows.length + 1} style={{ '--cols': [...(boxed ? ['40px'] : []), ...shown.map((c) => c.width)].join(' ') } as CSSProperties}>
            <thead role="rowgroup"><Head cols={shown} sort={sort} onSort={onSort} rows={rows} picked={picked} onPick={boxed ? onPick : undefined} /></thead>
            <tbody role="rowgroup" ref={body as Ref<HTMLTableSectionElement>} style={gap}>{drawn.map(row)}</tbody>
          </table>
        ))}
    </div>
  );
}

function Head<T extends { id: string }>({ cols, sort, onSort, rows, picked, onPick }: { cols: Col<T>[]; sort: Sort | null; onSort: (s: Sort) => void; rows: T[]; picked: Set<string>; onPick?: (ids: Set<string>) => void }) {
  const chosen = useMemo(() => (picked.size ? rows.filter((r) => picked.has(r.id)).length : 0), [rows, picked]);
  const all = rows.length > 0 && chosen === rows.length;
  return (
    <tr role="row">
      {onPick && (
        <th role="columnheader" scope="col" className={s.box}>
          <label><input type="checkbox" aria-label={`Choose all ${rows.length}`} checked={all} ref={(el) => { if (el) el.indeterminate = chosen > 0 && !all; }} onChange={() => onPick(all ? NO_ONE : new Set(rows.map((r) => r.id)))} /></label>
        </th>
      )}
      {cols.map((c) => {
        const on = sort?.key === c.key;
        return (
          <th key={c.key} role="columnheader" scope="col" data-number={c.number || undefined} aria-sort={on ? (sort.down ? 'descending' : 'ascending') : undefined}>
            <button type="button" className={s.sort} data-on={on || undefined} onClick={() => onSort({ key: c.key, down: on && !sort.down })}>
              <span className="clip">{c.title}</span>{on && sort.down ? <ArrowDown size={13} aria-hidden="true" /> : <ArrowUp size={13} aria-hidden="true" />}
            </button>
          </th>
        );
      })}
    </tr>
  );
}

type RowProps<T> = { row: T; i: number; name: string; on: boolean; stop: boolean; boxed: boolean; checked: boolean; onPress: (id: string, e: MouseEvent) => void; onPick: (id: string, range: boolean) => void };
/** Clicking anywhere on a row opens it, but not when that was really a click on a button, or the end of selecting some text to copy. */
const isForRow = (e: MouseEvent): boolean => !(e.target as HTMLElement).closest('a, button, input, label') && !String(getSelection());
const Tick = ({ row, name, stop, checked, onPick }: Pick<RowProps<{ id: string }>, 'row' | 'name' | 'stop' | 'checked' | 'onPick'>) => (
  <label className={s.tick}><input type="checkbox" tabIndex={stop ? 0 : -1} aria-label={`Choose ${name}`} checked={checked} onChange={(e) => onPick(row.id, (e.nativeEvent as globalThis.MouseEvent).shiftKey === true)} /></label>
);

const Row = memo(function Row<T extends { id: string }>({ row, i, name, on, stop, boxed, checked, onPress, onPick, cols }: RowProps<T> & { cols: Col<T>[] }) {
  return (
    <tr role="row" data-i={i} aria-rowindex={i + 2} className={s.row} data-on={on || undefined} data-picked={checked || undefined} onClick={(e) => { if (isForRow(e)) onPress(row.id, e); }}>
      {boxed && <td role="cell" className={s.box}><Tick row={row} name={name} stop={stop} checked={checked} onPick={onPick} /></td>}
      {cols.map((c, n) => (n === 0
        ? <th key={c.key} role="rowheader" scope="row" title={c.text(row)}><button type="button" tabIndex={stop ? 0 : -1} aria-current={on || undefined} onClick={(e) => onPress(row.id, e)}>{c.cell ? c.cell(row) : <span className="clip">{c.text(row)}</span>}</button></th>
        : <td key={c.key} role="cell" title={c.text(row) || undefined} data-number={c.number || undefined}>{c.cell ? c.cell(row) : <span className="clip">{c.text(row)}</span>}</td>))}
    </tr>
  );
}) as <T extends { id: string }>(p: RowProps<T> & { cols: Col<T>[] }) => ReactNode;

const Block = memo(function Block<T extends { id: string }>({ row, i, name, on, stop, boxed, checked, onPress, onPick, block }: RowProps<T> & { block: (row: T) => ReactNode }) {
  return (
    <li data-i={i} className={s.block} data-on={on || undefined} data-picked={checked || undefined}>
      {boxed && <Tick row={row} name={name} stop={stop} checked={checked} onPick={onPick} />}
      <button type="button" tabIndex={stop ? 0 : -1} aria-current={on || undefined} aria-pressed={boxed ? checked : undefined} onClick={(e) => onPress(row.id, e)}>{block(row)}</button>
    </li>
  );
}) as <T extends { id: string }>(p: RowProps<T> & { block: (row: T) => ReactNode }) => ReactNode;

/** Works out which rows are on screen as the page scrolls. Every row is the same height, so one is measured and the rest is arithmetic. */
function useWindow(body: { current: HTMLElement | null }, total: number, shape: string) {
  const [view, setView] = useState(() => ({ ...rowsInView(0, 0, 0, total), h: 0 }));
  const look = useCallback(() => {
    const el = body.current;
    if (!el) return;
    const h = el.querySelector('[data-i]')?.getBoundingClientRect().height;
    const above = -el.getBoundingClientRect().top;
    setView((v) => {
      const next = { ...rowsInView(above, innerHeight, h || v.h, total), h: h || v.h };
      return next.from === v.from && next.to === v.to && next.h === v.h ? v : next;
    });
  }, [body, total]);
  useLayoutEffect(look, [look, shape]);
  useEffect(() => {
    let frame = 0;
    const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; flushSync(look); }); }; // drawn in the same frame, so a fast flick shows no gap
    addEventListener('scroll', soon, { passive: true });
    addEventListener('resize', soon);
    return () => { removeEventListener('scroll', soon); removeEventListener('resize', soon); cancelAnimationFrame(frame); };
  }, [look]);
  /** Scrolls only as far as it must. `part` is how much of the screen can be seen, from the top. */
  const reveal = useCallback((i: number, part = 1): HTMLElement | null => {
    const find = () => body.current?.querySelector<HTMLElement>(`[data-i="${i}"]`) ?? null;
    const first = body.current?.querySelector('[data-i]')?.getBoundingClientRect();
    if (!body.current || !first) return null;
    if (!find()) {
      scrollBy({ top: body.current.getBoundingClientRect().top + i * first.height - innerHeight * part * 0.5, behavior: 'instant' });
      flushSync(look);
    }
    const row = find();
    if (!row) return null;
    const r = row.getBoundingClientRect();
    const [{ scrollMarginTop, scrollMarginBottom }, { scrollPaddingTop, scrollPaddingBottom }] = [getComputedStyle(row), getComputedStyle(document.documentElement)]; // keeps clear of what stays on screen
    const top = parseFloat(scrollPaddingTop) + parseFloat(scrollMarginTop);
    const bottom = part < 1 ? innerHeight * part : innerHeight - parseFloat(scrollPaddingBottom) - parseFloat(scrollMarginBottom);
    if (r.top < top) scrollBy({ top: r.top - top, behavior: 'instant' });
    else if (r.bottom > bottom) scrollBy({ top: r.bottom - bottom, behavior: 'instant' });
    return row;
  }, [body, look]);
  return { view, reveal };
}
