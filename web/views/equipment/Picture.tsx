// One piece of gear standing on the wall, at the same scale as everything around it.
import { memo, type CSSProperties } from 'react';
import type { Template } from '../../../shared/schema.ts';
import { FINISH } from '../../draw/finish.ts';
import { sideToShow } from '../../draw/flat.ts';
import { Gear } from './Gear.tsx';
import { useNear } from './near.ts';
import s from './wall.module.css';
import { cutDown, pathOf, torn } from './wall.ts';

/** Its size in millimetres, which the wall's own scale turns into pixels. */
const size = (width: number, height: number): CSSProperties => ({ '--w': width, '--h': height } as CSSProperties);

/** The face, or a plain block in the same paint until it is near the screen. Says nothing aloud: the words beside it do. */
export const Picture = memo(function Picture({ t }: { t: Template }) {
  const [ref, near] = useNear<HTMLSpanElement>();
  const cut = cutDown(t);
  const [w, h] = cut ? [cut.width, cut.height] : [t.width, t.height];
  return (
    <span ref={ref} className={s.picture} data-cut={cut ? true : undefined} style={{ ...size(w, h), background: near ? undefined : FINISH[t.finish].body }} aria-hidden="true">
      {near && (
        <svg viewBox={`-1 ${t.height - h - 1} ${w + 2} ${h + 2}`}>
          {cut ? <CutFace t={t} width={w} height={h} right={cut.right} top={cut.top} /> : <Gear template={t} side={sideToShow(t)} />}
        </svg>
      )}
    </span>
  );
});

function CutFace({ t, width, height, right, top }: { t: Template; width: number; height: number; right: boolean; top: boolean }) {
  const y = t.height - height;
  const id = `cut-${t.id}`;
  const corner: [number, number] = [right ? width - 6 : width + 1, top ? y + 6 : y - 1];
  const along = top ? torn([-1, corner[1]], corner) : [[-1, y - 1], corner] as [number, number][];
  const down = right ? torn(corner, [corner[0], t.height + 1]) : [corner, [corner[0], t.height + 1]] as [number, number][];
  return (
    <>
      <clipPath id={id}><path d={`${pathOf([...along, ...down])}L-1 ${t.height + 1}z`} /></clipPath>
      <g clipPath={`url(#${id})`}><Gear template={t} side={sideToShow(t)} /></g>
      {top && <path d={pathOf(along)} className={s.torn} />}
      {right && <path d={pathOf(down)} className={s.torn} />}
    </>
  );
}
