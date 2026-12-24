// What a real sheet of labels looks like under the print. On screen only: none of this comes out of the printer.
import type { Size } from '../print/paper.ts';
import s from './labels.module.css';
import { perSheet, placeOf } from './sheets.ts';
import type { Grid } from './stock.ts';

const box = (x: number, y: number, w: number, h: number, r: number): string => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

type BackingProps = {
  grid: Grid;
  paper: Size;
  /** Labels before this one have been peeled off already. */
  startAt: number;
  /** Set on the first sheet: clicking a label starts there. The number box does the same from the keyboard. */
  onStart?: (label: number) => void;
};
export function Backing({ grid: g, paper, startAt, onStart }: BackingProps) {
  const cells = Array.from({ length: perSheet(g) }, (_, i) => ({ i, ...placeOf(g, i) }));
  const corner = Math.min(g.corner, g.width / 2, g.height / 2);
  return (
    <svg viewBox={`0 0 ${paper.width} ${paper.height}`} className={s.backing} data-pick={onStart ? true : undefined} aria-hidden="true">
      <path d={`M0 0h${paper.width}v${paper.height}H0z${cells.map((c) => box(c.x, c.y, g.width, g.height, corner)).join('')}`} fillRule="evenodd" className={s.liner} />
      {cells.map((c) => (
        <rect key={c.i} x={c.x} y={c.y} width={g.width} height={g.height} rx={corner} className={s.label} data-gone={c.i + 1 < startAt || undefined} onClick={onStart && (() => onStart(c.i + 1))}>
          {onStart && <title>{c.i + 1 === startAt ? `Starts here, at label ${c.i + 1}` : `Start at label ${c.i + 1}`}</title>}
        </rect>
      ))}
    </svg>
  );
}
