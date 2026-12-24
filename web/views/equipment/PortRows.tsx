// The groups of ports on each side, one simple row each. The one in hand is open, with everything about it underneath.
import { ChevronDown, Plus, TriangleAlert } from 'lucide-react';
import { useId } from 'react';
import { PortKind } from '../../../shared/schema.ts';
import { PORT_KINDS } from '../../../shared/words.ts';
import type { Side } from '../../draw/flat.ts';
import { Socket } from '../../draw/Socket.tsx';
import { Button, Menu, MenuItem, Tape } from '../../ui/index.ts';
import type { Problem } from './checks.ts';
import { addGroup, groupOf, placedByHand, spaceOut } from './draft.ts';
import { groupAbout, namesOf, portWords } from './glance.ts';
import { GroupFields } from './GroupFields.tsx';
import type { Bench } from './useBench.ts';
import s from './workshop.module.css';

type RowsProps = { bench: Bench; /** Opens a group, brings it into view and puts the keyboard on it. */ onOpen: (id: string, byKey: boolean) => void; onFix: (p: Problem) => void };
const SIDES: { side: Side; title: string; none: string }[] = [{ side: 'front', title: 'On the front', none: 'Nothing plugs into the front.' }, { side: 'rear', title: 'On the back', none: 'Nothing plugs into the back.' }];

export function PortRows({ bench, onOpen, onFix }: RowsProps) {
  const { t, change } = bench;
  const full = t.groups.length >= 24;
  return (
    <section className={s.rows} aria-labelledby="bench-ports">
      <h2 id="bench-ports">Ports</h2>
      {SIDES.map(({ side, title, none }) => {
        const groups = t.groups.filter((g) => g.face === side);
        const add = (kind: PortKind) => { const next = addGroup(t, kind, side); change(() => next.t); onOpen(next.id, true); };
        return (
          <div key={side} className={s.side}>
            <div className={s.sideHead}>
              <h3>{title}</h3>
              {placedByHand(t, side) && <Button size="small" look="plain" className={s.spaceOut} onClick={() => change((now) => spaceOut(now, side))}>Space them out for me</Button>}
              <Menu label={`Kind of socket to add ${title.toLowerCase()}`} align="end" button={<Button size="small" icon={<Plus size={15} />} disabled={full} data-add={side}>Add ports</Button>}>
                {PortKind.options.map((k) => <MenuItem key={k} icon={<span className={s.icon}><Socket kind={k} /></span>} onSelect={() => add(k)}>{PORT_KINDS[k]}</MenuItem>)}
              </Menu>
            </div>
            {groups.length > 0 ? <ul>{groups.map((g) => <Row key={g.id} bench={bench} id={g.id} onOpen={onOpen} onFix={onFix} />)}</ul> : <p className={s.none}>{side === 'rear' && t.kind === 'patch-panel' && t.groups.length ? 'The same jacks, where the cables from the walls come in.' : none}</p>}
          </div>
        );
      })}
      {full && <p className={s.none}>That is as many groups as one piece of equipment can have.</p>}
    </section>
  );
}

function Row({ bench, id, onOpen, onFix }: RowsProps & { id: string }) {
  const panel = useId();
  const g = groupOf(bench.shown, id);
  if (!g) return null;
  const open = bench.picked === id;
  const about = groupAbout(bench.shown, g);
  const wrong = bench.problems.filter((p) => p.group === id && !p.stops);
  return (
    <li className={s.row} data-group={id} data-open={open || undefined}>
      <button type="button" className={s.rowHead} aria-expanded={open} aria-controls={open ? panel : undefined} onClick={() => bench.pick(open ? null : id)}>
        <span className={s.icon}><Socket kind={g.kind} /></span>
        <span className={s.names}>{namesOf(g).map((n, i) => <Tape key={`${i} ${n}`}>{n}</Tape>)}</span>
        <span className={s.rowText}><span>{portWords(g.count, g.kind, g.speed)}</span>{about && <span className="quiet">{about}</span>}</span>
        <ChevronDown size={18} aria-hidden="true" className={s.chevron} />
      </button>
      {wrong.length > 0 && (
        <ul className={s.wrong}>
          {wrong.map((p) => <li key={p.words}><span><TriangleAlert size={15} aria-hidden="true" /><span>{p.words}</span></span>{p.fix && <Button size="small" onClick={() => onFix(p)}>{p.fix.words}</Button>}</li>)}
        </ul>
      )}
      {open && <div id={panel} className={s.opened}><GroupFields bench={bench} id={id} onOpen={onOpen} /></div>}
    </li>
  );
}
