// How a cable looks in the list: as columns on a big screen, and on a phone as the lead itself, drawn between its two ends.
import { CircleCheck, Flag } from 'lucide-react';
import { CABLE_KINDS, STATUS_WORDS, leadWords, speedText } from '../../../shared/words.ts';
import { leadStyle } from '../../draw/lead.ts';
import { PortLight, RecordStatus, Swatch, Tape } from '../../ui/index.ts';
import type { CableRow } from './cables.ts';
import { EndText } from './EndText.tsx';
import s from './list.module.css';
import type { Col } from './ListTable.tsx';

/** 'Blue Cat 6', or as much of that as anybody has written down. */
const typeText = (r: CableRow): string => (r.c.kind === 'unknown' && !r.c.color ? '' : leadWords(r.c.kind, r.c.color));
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
const flagText = (r: CableRow): string => (r.c.status === 'flagged' ? r.c.flag || 'Flagged for a look' : '');
const Why = ({ r }: { r: CableRow }) => (r.c.status === 'flagged' ? <span className={s.why} data-tone="bad"><i><Flag size={14} aria-hidden="true" /></i><span className="clip">{flagText(r)}</span></span> : null);
const PRESSING = { flagged: 0, 'to-confirm': 1, confirmed: 2 } as const;

/** `why` makes room for the reason each one was flagged. */
export function cableCols(why: boolean): Col<CableRow>[] {
  const col = {
    label: { key: 'label', title: 'Label', width: 'minmax(108px, 1.25fr)', text: (r) => r.c.label || 'No label', cell: (r) => <><Label r={r} />{!r.c.label && <span className="only-read-aloud">, from {r.from} to {r.to}</span>}</>, sort: (r) => r.c.label },
    from: { key: 'from', title: 'From', width: 'minmax(0, 2.5fr)', text: (r) => r.from, cell: (r) => <EndText text={r.from} /> },
    to: { key: 'to', title: 'To', width: 'minmax(0, 2.5fr)', text: (r) => r.to, cell: (r) => <EndText text={r.to} /> },
    why: { key: 'why', title: 'Why', width: 'minmax(0, 3.4fr)', from: 640, text: flagText, cell: (r) => <Why r={r} /> },
    type: { key: 'type', title: 'Type', width: 'minmax(0, 2.3fr)', from: 760, text: typeText, cell: (r) => <><Swatch color={r.c.color} /><span className={`clip ${s.beside}`}>{typeText(r) || <span className="quiet">{CABLE_KINDS.unknown}</span>}</span></>, sort: (r) => (r.c.kind === 'unknown' ? '' : `${CABLE_KINDS[r.c.kind]} ${r.colour}`) },
    length: { key: 'length', title: 'Length', width: '96px', from: 900, number: true, text: lengthText, sort: (r) => r.c.meters },
    speed: { key: 'speed', title: 'Speed', width: '108px', from: 560, text: speedWords, cell: (r) => <Speed r={r} />, sort: (r) => r.now?.mbps ?? (r.now ? 0 : r.c.speed) },
    record: { key: 'record', title: 'Record', width: '118px', from: 880, text: (r) => STATUS_WORDS[r.c.status], cell: (r) => <RecordCell r={r} />, sort: (r) => PRESSING[r.c.status] },
  } satisfies Record<string, Col<CableRow>>;
  return why ? [col.label, col.why, col.from, col.to, col.type] : [col.label, col.from, col.to, col.type, col.length, col.speed, col.record];
}

export const cableBlock = (why: boolean) => (r: CableRow) => (
  <span className={s.lines}>
    <span className={s.lineTop}><Label r={r} /><span className={s.lineEnd}>{r.c.status !== 'confirmed' && !why ? <RecordCell r={r} /> : <Speed r={r} />}</span></span>
    <span className={s.lead}>
      <i style={leadStyle(r.c.color)} aria-hidden="true" />
      <EndText text={r.from} />
      <span className={s.line}><span className="only-read-aloud">to </span><EndText text={r.to} />{why && r.c.status === 'flagged' ? null : <span className={`${s.lineEnd} quiet`}>{[r.c.kind !== 'unknown' && CABLE_KINDS[r.c.kind], lengthText(r)].filter(Boolean).join(', ')}</span>}</span>
    </span>
    {why && <Why r={r} />}
  </span>
);
