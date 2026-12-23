// Many new things at once, sorted by kind, each with a tick. This is how an empty record gets filled in.
import { ChevronDown } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Suggestion } from '../../../../shared/live.ts';
import { count, listOf } from '../../../../shared/words.ts';
import { useCanEdit, useSite } from '../../../app/site.tsx';
import { Button, CableIcon, DeviceIcon } from '../../../ui/index.ts';
import { byKind, type KindGroup } from './worth.ts';
import s from './worth.module.css';

const PAGE = 100;

/** What will be written down for it. */
const written = (it: Suggestion): { name: string; ip: string } => {
  const add = it.ops.find((o) => o.op === 'device.add');
  return add ? { name: add.device.name, ip: add.device.ip } : { name: it.title, ip: '' };
};

export function NewThings({ items, skip, onSkip }: { items: Suggestion[]; skip: ReadonlySet<string>; onSkip: (ids: string[], skip: boolean) => void }) {
  const groups = useMemo(() => byKind(items), [items]);
  return <ul className={s.kinds}>{groups.map((g) => <KindRow key={g.name} group={g} skip={skip} onSkip={onSkip} />)}</ul>;
}

function KindRow({ group: { kind, name, items }, skip, onSkip }: { group: KindGroup; skip: ReadonlySet<string>; onSkip: (ids: string[], skip: boolean) => void }) {
  const canEdit = useCanEdit();
  const select = useSite((x) => x.select);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const list = useRef<HTMLUListElement>(null);
  const showMore = (): void => {
    flushSync(() => setShown((n) => n + PAGE));
    list.current?.children[shown]?.querySelector('button')?.focus({ preventScroll: true }); // on to the first of the new ones
  };
  const on = items.filter((x) => !skip.has(x.id)).length;
  return (
    <li className={s.kind}>
      <div className={s.kindHead}>
        {canEdit && (
          <label className={s.tick}>
            <input type="checkbox" checked={on === items.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < items.length; }} aria-label={`${name}, ${on === items.length ? 'all' : on} of ${items.length}`}
              onChange={() => onSkip(items.map((x) => x.id), on === items.length)} />
          </label>
        )}
        <button type="button" className={s.unfold} aria-expanded={open} onClick={() => setOpen(!open)}>
          {kind ? <DeviceIcon kind={kind} /> : <CableIcon size={18} strokeWidth={1.8} />}
          <b>{name}</b><span>{items.length}</span>
          <span className={s.some}>{!open && listOf(items.slice(0, 40).map((x) => written(x).name), 2 + Number(items.length === 3))}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      </div>
      {open && (
        <ul ref={list} className={s.each}>
          {items.slice(0, shown).map((x) => {
            const { name: called, ip } = written(x);
            return (
              <li key={x.id}>
                {canEdit && <label className={s.tick}><input type="checkbox" checked={!skip.has(x.id)} aria-label={`Add ${called}`} onChange={(e) => onSkip([x.id], !e.target.checked)} /></label>}
                <button type="button" onClick={() => select(x.about)}>{called}</button>
                <span className="num">{ip}</span>
              </li>
            );
          })}
          {items.length > shown && <li><Button size="small" look="plain" onClick={showMore}>Show {count(Math.min(PAGE, items.length - shown), 'more', 'more')}</Button></li>}
        </ul>
      )}
    </li>
  );
}
