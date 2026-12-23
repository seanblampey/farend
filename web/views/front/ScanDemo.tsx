import { useEffect, useRef, useState } from 'react';
import { playScan } from '../../../shared/demo/scan.ts';
import type { Stage } from '../../../shared/schema.ts';
import { count } from '../../../shared/words.ts';
import { useReducedMotion } from '../../app/theme.ts';
import { WireMap } from '../../draw/WireMap.tsx';
import { Button } from '../../ui/index.ts';
import s from './front.module.css';
import { useSeen } from './scroll.ts';

/** The same scan screen as the real thing, run on the sample network when it scrolls into view. */
export function ScanDemo() {
  const box = useRef<HTMLDivElement>(null);
  const [stages, setStages] = useState<Stage[]>([]);
  const [found, setFound] = useState<{ total: number; names: string[] }>({ total: 0, names: [] });
  const [state, setState] = useState<'waiting' | 'running' | 'done'>('waiting');
  const stop = useRef<AbortController>(null);
  const still = useReducedMotion();
  useEffect(() => () => stop.current?.abort(), []);
  const run = async () => {
    stop.current?.abort();
    const mine = new AbortController();
    stop.current = mine;
    setState('running');
    setFound({ total: 0, names: [] });
    try {
      await playScan({ pace: still ? 0 : 0.85, signal: mine.signal, onStages: setStages, onFound: (f) => setFound((now) => ({ total: f.total, names: [f.label, ...now.names].slice(0, 9) })) });
      if (!mine.signal.aborted) setState('done');
    } catch { /* stopped because it was run again or the page closed */ }
  };
  useSeen(box, () => void run(), 0.35);
  return (
    <div ref={box} className={s.scan}>
      <WireMap stages={stages} label="Steps of the scan" />
      <div className={s.found}>
        <p className={s.foundCount}><span className="num">{found.total}</span>{found.total === 1 ? 'device found' : 'devices found'}</p>
        <ul aria-label="Latest found">{found.names.map((n) => <li key={n}>{n}</li>)}</ul>
        <div className={s.scanFoot}>
          <Button look="solid" busy={state === 'running'} onClick={() => void run()}>{state === 'running' ? 'Scanning the sample' : 'Run it again'}</Button>
          <p role="status">{state === 'done' ? `Finished with ${count(found.total, 'device')}. Nothing goes in the record until you say so.` : ''}</p>
        </div>
      </div>
    </div>
  );
}
