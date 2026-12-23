// A scan drawn as a cable tester's wire map: eight steps, eight wires, a light at each end.
import type { Stage } from '../../shared/schema.ts';
import { WIRES } from '../../shared/words.ts';
import { STAGE_WORDS, sortStages } from '../app/stages.ts';
import { PortLight } from '../ui/index.ts';
import s from './wires.module.css';

/** How much of the wire is through. A little shows the moment a step starts, so it never looks stuck. */
const through = (x: Stage): number => (x.state === 'done' ? 1 : x.state === 'running' ? 0.04 + x.progress * 0.92 : x.state === 'failed' ? 0.46 : 0);
const LIGHT = { waiting: 'off', running: 'slow', done: 'good', skipped: 'off', failed: 'bad' } as const;

export function WireMap({ stages, label }: { stages: Stage[]; label: string }) {
  return (
    <ol className={s.map} aria-label={label}>
      {sortStages(stages).map((x, i) => {
        const words = STAGE_WORDS[x.id];
        const said = x.state === 'running' ? x.note || words.doing : x.state === 'skipped' ? x.note || 'Not needed' : x.state === 'failed' ? x.note || 'Did not finish' : x.note;
        return (
          <li key={x.id} className={s.row} data-state={x.state}>
            <span className={s.near} aria-hidden="true">{i + 1}<PortLight state={x.state === 'waiting' ? 'off' : LIGHT[x.state] === 'bad' ? 'bad' : x.state === 'skipped' ? 'off' : 'good'} /></span>
            <span className={s.lane}>
              <span className={s.words}><b>{words.name}</b><span className={s.note}>{said}</span></span>
              <span className={s.groove} aria-hidden="true">
                <i className={s.wire} data-striped={WIRES[i].striped || undefined} style={{ '--wire': WIRES[i].solid, '--through': through(x) } as React.CSSProperties} />
              </span>
            </span>
            <span className={s.far} aria-hidden="true"><PortLight state={LIGHT[x.state]} />{i + 1}</span>
          </li>
        );
      })}
    </ol>
  );
}
