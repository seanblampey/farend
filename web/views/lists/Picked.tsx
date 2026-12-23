// What can be done with everything that has been chosen. It stays at the bottom of the screen, under a thumb.
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { count } from '../../../shared/words.ts';
import { useSiteStore } from '../../app/site.tsx';
import { Button, IconButton, say } from '../../ui/index.ts';
import type { Bulk } from './devices.ts';
import s from './list.module.css';

export function Picked({ many, total, one, onAll, onNone, children }: { many: number; total: number; /** 'device' */ one: string; onAll: () => void; onNone: () => void; children: ReactNode }) {
  return (
    <div ref={keepClear} className={s.picked} role="group" aria-label={`Do something with the ${count(many, one)} chosen`}>
      <p><span role="status" className="num">{many ? `${many.toLocaleString('en-AU')} chosen` : 'Tap the ones you want'}</span>{many < total && <Button size="small" look="plain" onClick={onAll}>Choose all {total.toLocaleString('en-AU')}</Button>}</p>
      <div className={s.deeds}>{children}</div>
      <IconButton icon={<X size={18} />} label="Let go of them all" onClick={onNone} />
    </div>
  );
}

/** Messages sit above this bar and not on it. The bar slides in, and rides up with the end of the page, so where it is gets looked up each time. */
function keepClear(bar: HTMLElement | null) {
  if (!bar) return;
  const root = document.documentElement.style;
  let was = 0;
  const look = () => { const now = Math.round(innerHeight - bar.getBoundingClientRect().top); if (now !== was) root.setProperty('--dock', `${was = now}px`); };
  const sized = new ResizeObserver(look);
  sized.observe(bar);
  bar.addEventListener('animationend', look);
  addEventListener('scroll', look, { passive: true });
  addEventListener('resize', look);
  return () => { sized.disconnect(); removeEventListener('scroll', look); removeEventListener('resize', look); root.removeProperty('--dock'); };
}

/** The most the server takes in one change, and one change is what makes one undo. */
const MOST = 5000;
/** Makes one change out of several, so one undo puts it all back. `nothing` is said when they were all like that already. */
export function useBulk(done: () => void): (b: Bulk, nothing: string) => void {
  const store = useSiteStore();
  return ({ ops, said }, nothing) => {
    if (!ops.length) { say(nothing); return; }
    if (ops.length > MOST) { say(`Farend can change ${MOST.toLocaleString('en-AU')} things at once, and that is ${ops.length.toLocaleString('en-AU')}. Choose fewer and do it in turns.`, { tone: 'bad' }); return; }
    void store.getState().change(ops, said).then((ok) => { if (ok) done(); });
  };
}
