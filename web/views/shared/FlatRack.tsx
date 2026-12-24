// The rack as a drawing, for phones and computers that can't manage 3D. It comes close enough to hit one port with a finger.
import { useLayoutEffect, useRef } from 'react';
import type { Target } from '../../../shared/live.ts';
import { useSite } from '../../app/site.tsx';
import { NamedRack } from '../../draw/NamedRack.tsx';
import { RackDrawing } from '../../draw/RackDrawing.tsx';
import type { Padding } from '../../draw/RackView.tsx';
import s from './shared.module.css';

/** How far to scroll to bring something to the middle of the clear part, or only just inside it. */
const shift = (at: number, size: number, from: number, room: number, middle: boolean): number =>
  middle ? at + size / 2 - (from + room / 2) : at < from ? at - from : Math.max(0, at + size - (from + room));

type FlatRackProps = { rackId: string; side: 'front' | 'rear'; selected: Target | null; followed: string[] | null; near: boolean; padding: Padding; onPick: (t: Target | null) => void };
export function FlatRack({ rackId, side, selected, followed, near, padding: { top, right, bottom, left }, onPick }: FlatRackProps) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (!near) box.current?.scrollTo({ top: 0, left: 0 }); }, [near, rackId, side]);
  // Keeps what was picked out from under the panels.
  useLayoutEffect(() => {
    const b = box.current;
    const it = b?.querySelector('[data-state="selected"], [data-on]');
    if (!b || !it) return;
    const [room, at] = [b.getBoundingClientRect(), it.getBoundingClientRect()];
    b.scrollBy({ left: shift(at.left, at.width, room.left + left, room.width - left - right, near), top: shift(at.top, at.height, room.top + top, room.height - top - bottom, near) });
  }, [near, selected, rackId, side, top, right, bottom, left]);
  const Drawing = near ? RackDrawing : NamedRack;
  return (
    <div ref={box} className={s.flat} data-near={near || undefined} style={{ padding: `${top}px ${right}px ${bottom}px ${left}px` }}>
      <Drawing className={s.drawing} site={site} rackId={rackId} live={live} side={side} selected={selected} followed={followed} onPick={onPick} />
    </div>
  );
}
