// How a device looks in the list: as columns on a big screen, and as three short lines on a phone.
import { CircleAlert, CircleCheck, CircleDashed, Flag } from 'lucide-react';
import type { ReactNode } from 'react';
import { DEVICE_KINDS, STATUS_WORDS } from '../../../shared/words.ts';
import { ago } from '../../app/time.ts';
import { CableIcon, DeviceIcon, RecordStatus, State } from '../../ui/index.ts';
import { DEVICE_TODO, type DeviceFilter, type DeviceRow, type DeviceTodo } from './devices.ts';
import { EndText } from './EndText.tsx';
import s from './list.module.css';
import type { Col } from './ListTable.tsx';
import { reason } from './todo.ts';
import { Why } from './Why.tsx';

const NOW = { up: 'On the network', quiet: 'Gone quiet', unknown: 'Not seen' } as const;
/** The same colours as the side panel: going quiet only matters for things that are on watch. */
const nowTone = (r: DeviceRow): 'good' | 'bad' | 'plain' => (r.now === 'up' ? 'good' : r.now === 'quiet' && r.d.watch ? 'bad' : 'plain');
const nowText = (r: DeviceRow): string => (r.now ? NOW[r.now] : '');
const NowCell = ({ r }: { r: DeviceRow }) => r.now && <State tone={nowTone(r)}>{NOW[r.now]}</State>;

const PRESSING = { flagged: 0, quiet: 1, finding: 3, confirm: 4 } as const;
const isFault = (t: DeviceTodo): boolean => t.why === 'finding' && t.fault;
const pressing = (t: DeviceTodo | null): number => (!t ? 9 : isFault(t) ? 2 : PRESSING[t.why]);
export function whyText(t: DeviceTodo | null, now: number): string {
  if (!t) return '';
  return t.why === 'flagged' ? t.text || 'Flagged for a look' : t.why === 'quiet' ? `Gone quiet, last answered ${ago(t.since, now)}` : t.why === 'finding' ? t.text : 'Not confirmed yet';
}
const WhyCell = ({ todo, now }: { todo: DeviceTodo | null; now: number }) => todo && <Why why={todo.why} bad={isFault(todo) || undefined}>{whyText(todo, now)}</Why>;

const isFinding = (r: DeviceRow): boolean => r.todo[0]?.why === 'finding';
const recordText = (r: DeviceRow): string => (isFinding(r) ? DEVICE_TODO.finding : STATUS_WORDS[r.d.status]);
/** Most of a good record is confirmed, so that only gets a tick, and the few that aren't stand out. */
const RecordCell = ({ r }: { r: DeviceRow }) => (isFinding(r) ? <span className={s.worth}><CircleAlert size={14} aria-hidden="true" />{DEVICE_TODO.finding}</span>
  : r.d.status === 'confirmed' ? <span className={s.fine}><CircleCheck size={15} aria-hidden="true" /><span className="only-read-aloud">{STATUS_WORDS.confirmed}</span></span>
    : <RecordStatus status={r.d.status} />);
/** Beside the name where there is no room for the Record column, so a flag is never out of sight. */
const Mark = ({ r }: { r: DeviceRow }) => {
  const text = recordText(r);
  if (text === STATUS_WORDS.confirmed) return null;
  const Icon = isFinding(r) ? CircleAlert : r.d.status === 'flagged' ? Flag : CircleDashed;
  return <span className={s.mark} data-tone={r.d.status === 'flagged' ? 'bad' : 'slow'}><Icon size={14} aria-hidden="true" /><span className="only-read-aloud">, {text.toLowerCase()}</span></span>;
};
const intoText = (r: DeviceRow): string => [r.into.main, r.into.more].filter(Boolean).join(', ');
const Address = ({ r }: { r: DeviceRow }) => (r.ip ? <span className={`num clip ${r.ipSeen ? 'quiet' : ''}`}>{r.ip}{r.ipSeen && <span className="only-read-aloud">, seen on the network but not written down</span>}</span> : null);

type Shown = { scanned: boolean; want: DeviceFilter['todo']; now: number };
/** Making sure of a device takes all there is to know about it, and the reason would be the same on every line. */
const givesWhy = (want: DeviceFilter['todo']): boolean => want !== null && want !== 'confirm';

/** Where each one has a reason of its own there is room for it, by leaving out what the reason already says and what can wait for the side panel. */
export function deviceCols({ scanned, want, now }: Shown): Col<DeviceRow>[] {
  const why = givesWhy(want);
  const col = {
    name: { key: 'name', title: 'Name', width: 'minmax(min(13.75rem, 37cqi), 2.55fr)', text: (r) => r.d.name, cell: (r) => <><DeviceIcon kind={r.d.kind} size={18} /><span className="clip">{r.d.name}</span>{!why && <Mark r={r} />}</> },
    now: { key: 'now', title: 'Right now', width: '8.625rem', text: nowText, cell: (r) => <NowCell r={r} />, sort: (r) => (r.now ? { quiet: 0, unknown: 1, up: 2 }[r.now] : null) },
    why: { key: 'why', title: 'Why', width: 'minmax(0, 4.6fr)', text: (r) => whyText(reason(r.todo, want), now), cell: (r) => <WhyCell todo={reason(r.todo, want)} now={now} />, sort: (r) => pressing(reason(r.todo, want)) },
    kind: { key: 'kind', title: 'Kind', width: 'minmax(0, 1.6fr)', from: 1080, text: (r) => DEVICE_KINDS[r.d.kind].one },
    where: { key: 'where', title: 'Where', width: 'minmax(0, 2.7fr)', text: (r) => r.where },
    ip: { key: 'ip', title: 'IP address', width: '8.375rem', from: 700, text: (r) => r.ip, cell: (r) => <Address r={r} /> },
    // The patch panel on the way is in the tip, on paper and in the side panel. Here it would only be cut off in every row.
    into: { key: 'into', title: 'Plugged into', width: 'minmax(0, 2.05fr)', from: 940, text: intoText, cell: (r) => <EndText text={r.into.main} /> },
    record: { key: 'record', title: 'Record', width: '7.75rem', from: 1040, text: recordText, cell: (r) => <RecordCell r={r} />, sort: (r) => pressing(r.todo[0] ?? null) },
  } satisfies Record<string, Col<DeviceRow>>;
  return why ? [col.name, col.why, { ...col.where, from: 620 }, col.ip] : [col.name, ...(scanned ? [col.now] : []), col.kind, col.where, col.ip, col.into, col.record];
}

/** On a phone: what it is and whether it is there, where to find it, and what there is to do about it or what it is plugged into. */
export function deviceBlock({ scanned, want, now }: Shown) {
  const last = (r: DeviceRow): ReactNode => {
    const todo = reason(r.todo, want);
    if (todo?.why === 'quiet' && scanned && r.now) return <span className={s.line}>Last answered {ago(todo.since, now)}</span>; // the top line has said it is quiet
    if (todo && (want === 'any' || todo.why !== 'confirm')) return <WhyCell todo={todo} now={now} />;
    return (
      <span className={s.line}>
        <span className={`${s.into} quiet`}>{r.into.main ? <><CableIcon size={14} /><span className="only-read-aloud">Plugged into </span><span className="clip">{intoText(r)}</span></> : DEVICE_KINDS[r.d.kind].one}</span>
        {r.d.status !== 'confirmed' && <span className={s.lineEnd}><RecordCell r={r} /></span>}
      </span>
    );
  };
  return (r: DeviceRow) => (
    <span className={s.lines}>
      <span className={s.lineTop}><DeviceIcon kind={r.d.kind} size={18} /><span className="clip">{r.d.name}</span>{scanned && r.now && <span className={s.lineEnd}><NowCell r={r} /></span>}</span>
      <span className={s.line}><span className="clip">{r.where}</span>{r.ip && <span className={s.lineEnd}><Address r={r} /></span>}</span>
      {last(r)}
    </span>
  );
}
