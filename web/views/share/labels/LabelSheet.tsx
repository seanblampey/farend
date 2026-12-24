// Labels drawn at their real size, in millimetres: on a sheet, or as pieces of tape.
import { memo } from 'react';
import type { Size } from '../print/paper.ts';
import type { Design, Side } from './design.ts';
import s from './labels.module.css';
import { placeOf } from './sheets.ts';
import type { Grid } from './stock.ts';

export type Printed = { key: string; design: Design };

const SideWords = ({ side }: { side: Side }) => (
  <g transform={side.turned ? `translate(${side.x + side.width} ${side.y}) rotate(90)` : `translate(${side.x} ${side.y})`}>
    {side.words.map((w, i) => <text key={i} x={w.x} y={w.y} fontSize={w.size} className={w.bold ? s.big : s.small}>{w.text}</text>)}
  </g>
);

/** The words of one label, from its own top-left corner. */
export const LabelWords = memo(function LabelWords({ design }: { design: Design }) {
  return <>{design.sides.map((side, i) => <SideWords key={i} side={side} />)}</>;
});

/** How far the printer puts everything from where it should be, in millimetres. */
export type Nudge = { x: number; y: number };

/** Drawings fill the width of the paper and start at its top, so they keep their true size on a sheet that is a pixel short. */
const TRUE_SIZE = 'xMinYMin slice';

export function LabelSheet({ grid, paper, labels, nudge, edges }: { grid: Grid; paper: Size; labels: (Printed | null)[]; nudge: Nudge; /** Draws round every label, to check on plain paper that they line up. */ edges?: boolean }) {
  return (
    <svg viewBox={`0 0 ${paper.width} ${paper.height}`} preserveAspectRatio={TRUE_SIZE} className={s.page} aria-hidden="true">
      <g transform={`translate(${nudge.x} ${nudge.y})`}>
        {labels.map((label, i) => {
          const { x, y } = placeOf(grid, i);
          return (
            <g key={i} transform={`translate(${x} ${y})`}>
              {edges && <rect width={grid.width} height={grid.height} rx={grid.corner} className={s.edge} />}
              {label && <LabelWords design={label.design} />}
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/** One label on its own piece of tape. */
export function TapePiece({ size, design }: { size: Size; design: Design }) {
  return <svg viewBox={`0 0 ${size.width} ${size.height}`} preserveAspectRatio={TRUE_SIZE} className={s.page} aria-hidden="true"><LabelWords design={design} /></svg>;
}
