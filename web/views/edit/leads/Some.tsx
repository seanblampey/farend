import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../../ui/index.ts';

/** More than this many at once would be slow to draw and no use to read. */
const PART = 200;

/** The first few of a list, and a button for the rest. `children` draws one <li>. */
export function Some<T>({ of, first, className, what, children }: { of: T[]; first: number; className: string; /** 'cables' */ what: string; children: (item: T, i: number) => ReactNode }) {
  /** How many somebody has asked to see. The list itself may change under it, as when a column of a sheet is given another meaning. */
  const [asked, setAsked] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const from = useRef(0);
  // The button that was pressed may be gone, so the keyboard carries on from the first of the new ones.
  useEffect(() => { if (asked) (list.current?.children[from.current] as HTMLElement | undefined)?.focus({ preventScroll: true }); }, [asked]);
  const few = of.length <= first + 2 ? of.length : first; // a button that shows only one or two more is a waste of a press
  const shown = Math.min(of.length, Math.max(few, asked));
  const left = of.length - shown;
  const next = left > PART * 1.5 ? PART : left;
  return (
    <>
      <ul ref={list} className={className}>{of.slice(0, shown).map(children)}</ul>
      {left > 0 && <div><Button size="small" onClick={() => { from.current = shown; setAsked(shown + next); }}>{next < left ? `Show ${next} more ${what}` : `Show all ${of.length.toLocaleString('en-AU')} ${what}`}</Button></div>}
    </>
  );
}
