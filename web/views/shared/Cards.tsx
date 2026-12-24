// The side panel for a visitor. What has a short answer gets it in big words; everything else gets the same card as in the rest of Farend.
import { useEffect, useRef, useState } from 'react';
import type { Target } from '../../../shared/live.ts';
import { useSite } from '../../app/site.tsx';
import { sameTarget } from '../../app/where.ts';
import { FrameContext } from '../inspect/Card.tsx';
import { DeviceCard } from '../inspect/DeviceCard.tsx';
import { HostCard } from '../inspect/HostCard.tsx';
import { targetName } from '../inspect/Inspector.tsx';
import type { SheetSize } from '../inspect/SidePanel.tsx';
import { answerOf } from './answer.ts';
import { AnswerCard } from './AnswerCard.tsx';
import s from './shared.module.css';

/** What a card can be about. Being at a rack, or nowhere in particular, is what the starting panel is for. */
export type Shown = Exclude<Target, { type: 'rack' | 'site' }>;
type CardsProps = { open: Shown; close: () => void; size: SheetSize; onSize: (s: SheetSize) => void; zoomTo?: (t: Target) => void };
export function Cards({ open, close, size, onSize, zoomTo }: CardsProps) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const select = useSite((x) => x.select);
  const [trail, setTrail] = useState<Target[]>([]);
  const [full, setFull] = useState<string | null>(null);
  const before = useRef(open);
  const returning = useRef(false);
  useEffect(() => {
    const was = before.current;
    if (sameTarget(was, open)) return;
    before.current = open;
    setTrail(returning.current ? (t) => t.slice(0, -1) : (t) => [...t.slice(-19), was]);
    returning.current = false;
  }, [open]);
  const last = trail.at(-1);
  const wantsAll = open.type === 'device' && full === open.id;
  const short = open.type !== 'host' && !wantsAll && answerOf(site, live, open) ? open : null;
  const back = wantsAll ? { label: 'where it plugs in', go: () => setFull(null) }
    : last ? { label: targetName(site, live, last), go: () => { returning.current = true; select(last); } } : null;
  return (
    <FrameContext value={{ section: 'rack', size, onSize, zoomTo, back, close }}>
      <div className={s.cards}>
        {short ? <AnswerCard of={short} onMore={() => setFull(short.type === 'device' ? short.id : null)} />
          : open.type === 'device' ? <DeviceCard key={open.id} id={open.id} />
            : open.type === 'host' ? <HostCard key={open.key} hostKey={open.key} /> : null}
      </div>
    </FrameContext>
  );
}
