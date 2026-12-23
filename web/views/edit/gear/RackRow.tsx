// The racks standing side by side, to choose where this one goes.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import type { Rack } from '../../../../shared/schema.ts';
import { IconButton } from '../../../ui/index.ts';
import { rowWith } from './rack.ts';
import s from './rack.module.css';

export function RackRow({ racks, rack, at, onChange }: { racks: Rack[]; rack: Rack; at: number; onChange: (at: number) => void }) {
  const [line, here] = [useRef<HTMLOListElement>(null), useRef<HTMLLIElement>(null)];
  const row = rowWith(racks, rack, at);
  const tallest = Math.max(...row.map((r) => r.units));
  // Sideways only. scrollIntoView would take the whole window along with it.
  useEffect(() => {
    const [box, one] = [line.current, here.current];
    if (box && one) box.scrollLeft += one.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - one.offsetWidth) / 2;
  }, [at]);
  return (
    <div className={s.order} role="group" aria-label="Its place in the row">
      <span className={s.label}>Its place in the row</span>
      <div className={s.rowBox}>
        <IconButton icon={<ChevronLeft size={19} />} label="Move left" look="line" disabled={at === 0} onClick={() => onChange(at - 1)} />
        <ol ref={line} className={s.row}>
          {row.map((r) => (
            <li key={r.id} ref={r.id === rack.id ? here : undefined} data-here={r.id === rack.id || undefined} data-kind={r.kind} style={{ '--tall': r.units / tallest, '--wide': r.inches === 10 ? 14 : 26 } as CSSProperties}>
              <i aria-hidden="true" /><div><span>{r.name.trim() || 'This one'}</span></div>
            </li>
          ))}
        </ol>
        <IconButton icon={<ChevronRight size={19} />} label="Move right" look="line" disabled={at === row.length - 1} onClick={() => onChange(at + 1)} />
      </div>
      <p className="only-read-aloud" role="status">Number {at + 1} of {row.length} from the left</p>
    </div>
  );
}
