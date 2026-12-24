// How a cable looks in the list: as columns on a big screen, and on a phone as the lead itself, drawn between its two ends.
import { CircleCheck } from 'lucide-react';
import { CABLE_KINDS, STATUS_WORDS, leadSaid, speedText } from '../../../shared/words.ts';
import { leadStyle } from '../../draw/lead.ts';
import { PortLight, RecordStatus, Swatch, Tape } from '../../ui/index.ts';
import { CABLE_TODO, type CableFilter, type CableRow } from './cables.ts';
import { EndText } from './EndText.tsx';
import s from './list.module.css';
import type { Col } from './ListTable.tsx';
import { reason } from './todo.ts';
import { Why } from './Why.tsx';

/** 'Blue Cat 6', or as much of that as anybody has written down. */
const typeText = (r: CableRow): string => leadSaid(r.c.kind, r.c.color);
const lengthText = (r: CableRow): string => (r.c.meters == null ? '' : `${r.c.meters} m`);
/** What the switch says now, or else what somebody wrote down. */
const speedWords = (r: CableRow): string => r.now?.short ?? speedText(r.c.speed);
/** Every cable on a run can carry the same label, so the ends are said as well. */
export const cableName = (r: CableRow): string => `${r.c.label ? `cable ${r.c.label},` : 'the cable'} from ${r.from} to ${r.to}`;

const Label = ({ r }: { r: CableRow }) => (r.c.label ? <Tape look={r.c.status === 'flagged'}>{r.c.label}</Tape> : <span className={s.bare}>No label</span>);
const Speed = ({ r }: { r: CableRow }) => (r.now
  ? <span className={s.speed} data-tone={r.now.light} title={r.now.words}><PortLight state={r.now.light} /><span className="num">{r.now.short}</span>{r.now.light === 'slow' && <span className="only-read-aloud">, slower than it should be</span>}</span>
  : r.c.speed ? <span className="num quiet">{speedText(r.c.speed)}<span className="only-read-aloud">, written down</span></span> : null);
const RecordCell = ({ r }: { r: CableRow }) => (r.c.status === 'confirmed'
  ? <span className={s.fine}><CircleCheck size={15} aria-hidden="true" /><span className="only-read-aloud">{STATUS_WORDS.confirmed}</span></span> : <RecordStatus status={r.c.status} />);
const WhyCell = ({ r, want }: { r: CableRow; want: CableFilter['todo'] }) => { const todo = reason(r.todo, want); return todo && <Why why={todo.why}>{todo.text}</Why>; };
const PRESSING = { flagged: 0, 'to-confirm': 1, confirmed: 2 } as const;
const REASONS = Object.keys(CABLE_TODO);
/** Only what somebody wrote on a flag is different for each cable. For the other reasons everything else about them is more use. */
const givesWhy = (want: CableFilter['todo']): boolean => want === 'any' || want === 'flagged';

export function cableCols(want: CableFilter['todo']): Col<CableRow>[] {
  const col = {
    label: { key: 'label', title: 'Label', width: 'minmax(6.75rem, 1.25fr)', text: (r) => r.c.label || 'No label', cell: (r) => <><Label r={r} />{!r.c.label && <span className="only-read-aloud">, from {r.from} to {r.to}</span>}</>, sort: (r) => r.c.label },
    from: { key: 'from', title: 'From', width: 'minmax(0, 2.5fr)', text: (r) => r.from, cell: (r) => <EndText text={r.from} /> },
    to: { key: 'to', title: 'To', width: 'minmax(0, 2.5fr)', text: (r) => r.to, cell: (r) => <EndText text={r.to} /> },
    why: { key: 'why', title: 'Why', width: 'minmax(0, 3.4fr)', from: 640, text: (r) => reason(r.todo, want)?.text ?? '', cell: (r) => <WhyCell r={r} want={want} />, sort: (r) => REASONS.indexOf(reason(r.todo, want)?.why ?? '') },
    type: { key: 'type', title: 'Type', width: 'minmax(0, 2.3fr)', from: 760, text: typeText, cell: (r) => <><Swatch color={r.c.color} /><span className={`clip ${s.beside}`}>{typeText(r) || <span className="quiet">{CABLE_KINDS.unknown}</span>}</span></>, sort: (r) => (r.c.kind === 'unknown' ? '' : `${CABLE_KINDS[r.c.kind]} ${r.colour}`) },
    length: { key: 'length', title: 'Length', width: '6rem', from: 900, number: true, text: lengthText, sort: (r) => r.c.meters },
    speed: { key: 'speed', title: 'Speed', width: '6.75rem', from: 560, text: speedWords, cell: (r) => <Speed r={r} />, sort: (r) => r.now?.mbps ?? (r.now ? 0 : r.c.speed) },
    record: { key: 'record', title: 'Record', width: '7.375rem', from: 880, text: (r) => STATUS_WORDS[r.c.status], cell: (r) => <RecordCell r={r} />, sort: (r) => PRESSING[r.c.status] },
  } satisfies Record<string, Col<CableRow>>;
  return givesWhy(want) ? [col.label, col.why, col.from, col.to, col.type] : [col.label, col.from, col.to, col.type, col.length, col.speed, col.record];
}

/** What the lead is stands beside its label, so the names of both ends have the whole width to themselves. */
export const cableBlock = (want: CableFilter['todo']) => (r: CableRow) => (
  <span className={s.lines}>
    <span className={s.lineTop}>
      <Label r={r} />
      <span className={s.about}>{[typeText(r), lengthText(r)].filter(Boolean).join(', ')}</span>
      <span className={s.lineEnd}>{r.c.status !== 'confirmed' && !givesWhy(want) ? <RecordCell r={r} /> : <Speed r={r} />}</span>
    </span>
    <span className={s.lead}>
      <i style={leadStyle(r.c.color)} aria-hidden="true" />
      <EndText text={r.from} />
      <span className={s.line}><span className="only-read-aloud">to </span><EndText text={r.to} /></span>
    </span>
    {givesWhy(want) && <WhyCell r={r} want={want} />}
  </span>
);
