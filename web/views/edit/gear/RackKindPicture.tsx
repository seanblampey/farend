// What the four kinds of rack look like from across the room.
import type { ReactNode } from 'react';
import type { RackKind } from '../../../../shared/schema.ts';
import s from './rack.module.css';

const FLOOR = 60;
const Bar = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => <rect x={x} y={y} width={w} height={h} rx={1} />;
/** Gear bolted in, one line for each piece. */
const gear = (x: number, w: number, ys: number[]) => <g className={s.gear}>{ys.map((y) => <Bar key={y} x={x} y={y} w={w} h={3.4} />)}</g>;

const PICTURES: Record<RackKind, ReactNode> = {
  floor: (
    <>
      <path d="M22 5h28v50H22z" className={s.box} /><path d="M25.500 55v4M46.500 55v4" className={s.post} />
      {gear(26, 20, [9.5, 15, 20.5, 26, 37, 47.500])}
    </>
  ),
  wall: (
    <>
      <path d="M18 12h36v23H18z" className={s.box} /><path d="M26 11V6.500M46 11V6.500" className={s.post} />
      {gear(22, 28, [16.5, 22, 27.500])}
    </>
  ),
  open: (
    <>
      <path d="M23 58V5.500h26V58" className={s.post} /><path d="M15 58.300h42" className={s.base} />
      {gear(25.5, 21, [10, 15.5, 21, 32, 37.500])}
    </>
  ),
  shelf: (
    <>
      <path d="M13 6v53.500M59 6v53.500" className={s.post} /><path d="M13 23.500h46M13 41.500h46M13 58.300h46" className={s.base} />
      <g className={s.gear}><Bar x={18} y={14.500} w={20} h={7.200} /><Bar x={43} y={12} w={9} h={9.700} /><Bar x={19} y={30} w={12} h={9.700} /><Bar x={35} y={33.500} w={19} h={6.200} /></g>
    </>
  ),
};

export const RackKindPicture = ({ kind }: { kind: RackKind }) => (
  <svg viewBox="0 0 72 64" className={s.picture} aria-hidden="true"><path d={`M4 ${FLOOR + 0.6}h64`} className={s.ground} />{PICTURES[kind]}</svg>
);
