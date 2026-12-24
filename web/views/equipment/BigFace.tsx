// One side of a piece of gear, drawn large enough to read the name of every port. On a narrow screen it folds into strips.
import { useId, type ReactNode } from 'react';
import type { PortBox } from '../../../shared/faceplate.ts';
import type { Template } from '../../../shared/schema.ts';
import type { Jack } from '../../draw/Face.tsx';
import { boxesOf, type Side } from '../../draw/flat.ts';
import s from './big.module.css';
import { tear, unprinted, type Drawn, type Strip } from './folds.ts';
import { Gear } from './Gear.tsx';
import { pathOf } from './wall.ts';

type Props = {
  t: Template;
  side: Side;
  how: Drawn;
  /** Read aloud. */
  label: string;
  jack?: (portId: string) => Jack;
  onPort?: (portId: string) => void;
  onOver?: (portId: string | null) => void;
  /** Pixels to keep clear above the face: for a ruler, or to stand level with the other side. */
  head?: number;
  /** Drawn over each strip, in millimetres. `top` is the lowest line the ruler can sit on. What is drawn here can be used, so the picture is no longer just a picture. */
  over?: (strip: Strip & { first: boolean; last: boolean; top: number }) => ReactNode;
};

/** A name outside the face goes over it for sockets in its upper half, and under it for the rest. */
const goesOver = (b: PortBox, height: number): boolean => b.y + b.h / 2 < height / 2 - 1;

/** The names a face has no room to print, how large to write them outside it, and the space that takes above and below. In millimetres. */
function outside(t: Template, side: Side, scale: number): { out: PortBox[]; names: number; top: number; bottom: number } {
  // Out there a name only makes sense beside a socket near that edge.
  const out = unprinted(boxesOf(t, side)).filter((b) => Math.min(b.y, t.height - b.y - b.h) < 12);
  const names = Math.max(4.2, Math.min(5.4, 11 / scale)); // about what the face prints, and never under 11 pixels while there is room
  const above = out.some((b) => goesOver(b, t.height));
  const below = out.some((b) => !goesOver(b, t.height));
  return { out, names, top: above ? names + 2 : 0, bottom: below ? names + 2.5 : 0 };
}
/** How far down its picture a face starts, in pixels. */
export const topOf = (t: Template, side: Side, scale: number): number => outside(t, side, scale).top * scale;

export function BigFace({ t, side, how, label, jack, onPort, onOver, head = 0, over }: Props) {
  const boxes = boxesOf(t, side);
  const { out, names, top, bottom } = outside(t, side, how.scale);
  const find = (e: React.PointerEvent) => onOver?.((e.target as Element).closest('[data-port]')?.getAttribute('data-port') ?? null);
  return (
    <div className={s.strips} style={{ margin: -how.scale }} role={over ? 'group' : 'img'} aria-label={label} onPointerOver={(e) => { if (e.pointerType === 'mouse') find(e); }} onPointerLeave={() => onOver?.(null)}>
      {how.strips.map((strip, i) => {
        const [first, last] = [i === 0, i === how.strips.length - 1];
        const lift = top + head / how.scale;
        const box = { x: strip.from - 1, y: -1 - lift, w: strip.to - strip.from + 2, h: t.height + 2 + lift + bottom };
        return (
          <svg key={i} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} width={box.w * how.scale} height={box.h * how.scale} data-strip={strip.from}>
            {first && last ? <Gear template={t} side={side} jack={jack} onPort={onPort} /> : <Cut strip={strip} height={t.height} boxes={boxes} first={first} last={last}><Gear template={t} side={side} jack={jack} onPort={onPort} /></Cut>}
            {out.map((b) => <Name key={b.id} b={b} height={t.height} size={names} />)}
            {over?.({ ...strip, first, last, top: -1 - top })}
          </svg>
        );
      })}
    </div>
  );
}

function Name({ b, height, size }: { b: PortBox; height: number; size: number }) {
  // Kept a little narrower than its port, so it never runs into the name beside it.
  const most = b.w - 0.4;
  return <text x={b.x + b.w / 2} y={goesOver(b, height) ? -1.8 : height + size + 0.6} fontSize={size} className={s.name} textLength={b.label.length * size * 0.5 > most ? most : undefined} lengthAdjust="spacingAndGlyphs">{b.label}</text>;
}

/** One strip of a folded face, with torn edges where it carries on in the next. */
function Cut({ strip: { from, to }, height, boxes, first, last, children }: { strip: Strip; height: number; boxes: PortBox[]; first: boolean; last: boolean; children: ReactNode }) {
  const id = useId();
  const left: [number, number][] = first ? [[from - 1, -1], [from - 1, height + 1]] : tear(from, height, boxes, -1);
  const right: [number, number][] = last ? [[to + 1, -1], [to + 1, height + 1]] : tear(to, height, boxes, 1);
  return (
    <>
      <clipPath id={id}><path d={`${pathOf([...left, ...right.toReversed()])}z`} /></clipPath>
      <g clipPath={`url(#${id})`}>{children}</g>
      {!first && <path d={pathOf(left)} className={s.torn} />}
      {!last && <path d={pathOf(right)} className={s.torn} />}
    </>
  );
}

/** A dimension line, the way they are written on a drawing. */
export const Across = ({ children, width }: { children: ReactNode; width: number }) => <span className={s.across} style={{ width }}><i /><span>{children}</span><i /></span>;
export const Up = ({ children, height, top }: { children: ReactNode; height: number; top: number }) => <span className={s.up} style={{ height, marginTop: top }}><i /><span>{children}</span><i /></span>;
