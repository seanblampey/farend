// How a device looks in the list: as columns on a big screen, and as three short lines on a phone.
import { CircleAlert, CircleCheck, CircleDashed, Flag } from 'lucide-react';
import type { ReactNode } from 'react';
import { DEVICE_KINDS, STATUS_WORDS } from '../../../shared/words.ts';
import { ago } from '../../app/time.ts';
import { CableIcon, DeviceIcon, PortLight, RecordStatus, State } from '../../ui/index.ts';
import type { DeviceRow, Look } from './devices.ts';
import { EndText } from './EndText.tsx';
import s from './list.module.css';
import type { Col } from './ListTable.tsx';

const NOW = { up: 'On the network', quiet: 'Gone quiet', unknown: 'Not seen' } as const;
/** The same colours as the side panel: going quiet only matters for things that are on watch. */
const nowTone = (r: DeviceRow): 'good' | 'bad' | 'plain' => (r.now === 'up' ? 'good' : r.now === 'quiet' && r.d.watch ? 'bad' : 'plain');
const nowText = (r: DeviceRow): string => (r.now ? NOW[r.now] : '');
const NowCell = ({ r }: { r: DeviceRow }) => r.now && <State tone={nowTone(r)}>{NOW[r.now]}</State>;

const PRESSING = { flagged: 0, quiet: 1, finding: 3, unchecked: 4 } as const;
const pressing = (l: Look | null): number => (!l ? 9 : l.why === 'finding' && l.fault ? 2 : PRESSING[l.why]);
export function whyText(l: Look | null, now: number): string {
  if (!l) return '';
  return l.why === 'flagged' ? l.text || 'Flagged for a look' : l.why === 'quiet' ? `Gone quiet, last answered ${ago(l.since, now)}` : l.why === 'finding' ? l.text : 'Nobody has checked this one yet';
}
/** The shape changes as well as the colour, so it can be told apart without seeing red from orange. */
function WhyCell({ look, now }: { look: Look | null; now: number }) {
  if (!look) return null;
  const mark: ReactNode = look.why === 'flagged' ? <Flag size={14} aria-hidden="true" /> : look.why === 'unchecked' ? <CircleDashed size={14} aria-hidden="true" /> : <PortLight state={look.why === 'quiet' || look.fault ? 'bad' : 'slow'} />;
  return <span className={s.why} data-tone={pressing(look) < 3 ? 'bad' : 'slow'}><i>{mark}</i><span className="clip">{whyText(look, now)}</span></span>;
}

const recordText = (r: DeviceRow): string => (r.look?.why === 'finding' ? 'Worth a look' : STATUS_WORDS[r.d.status]);
/** Most of a good record is confirmed, so that only gets a tick, and the few that aren't stand out. */
const RecordCell = ({ r }: { r: DeviceRow }) => (r.look?.why === 'finding' ? <span className={s.worth}><CircleAlert size={14} aria-hidden="true" />Worth a look</span>
  : r.d.status === 'confirmed' ? <span className={s.fine}><CircleCheck size={15} aria-hidden="true" /><span className="only-read-aloud">{STATUS_WORDS.confirmed}</span></span>
    : <RecordStatus status={r.d.status} />);
/** Beside the name where there is no room for the Record column, so a flag is never out of sight. */
const Mark = ({ r }: { r: DeviceRow }) => {
  const text = recordText(r);
  if (text === STATUS_WORDS.confirmed) return null;
  const Icon = r.look?.why === 'finding' ? CircleAlert : r.d.status === 'flagged' ? Flag : CircleDashed;
  return <span className={s.mark} data-tone={r.d.status === 'flagged' ? 'bad' : 'slow'}><Icon size={14} aria-hidden="true" /><span className="only-read-aloud">, {text.toLowerCase()}</span></span>;
};
const intoText = (r: DeviceRow): string => [r.into.main, r.into.more].filter(Boolean).join(', ');
const Address = ({ r }: { r: DeviceRow }) => (r.ip ? <span className={`num clip ${r.ipSeen ? 'quiet' : ''}`}>{r.ip}{r.ipSeen && <span className="only-read-aloud">, seen on the network but not written down</span>}</span> : null);

/** `why` makes room for why each one needs a look, by leaving out what the reason already says and what can wait for the side panel. */
export function deviceCols({ scanned, why, now }: { scanned: boolean; why: boolean; now: number }): Col<DeviceRow>[] {
  const col = {
    name: { key: 'name', title: 'Name', width: 'minmax(min(220px, 37cqi), 2.55fr)', text: (r) => r.d.name, cell: (r) => <><DeviceIcon kind={r.d.kind} size={18} /><span className="clip">{r.d.name}</span>{!why && <Mark r={r} />}</> },
    now: { key: 'now', title: 'Right now', width: '138px', text: nowText, cell: (r) => <NowCell r={r} />, sort: (r) => (r.now ? { quiet: 0, unknown: 1, up: 2 }[r.now] : null) },
    why: { key: 'why', title: 'Why', width: 'minmax(0, 4.6fr)', text: (r) => whyText(r.look, now), cell: (r) => <WhyCell look={r.look} now={now} />, sort: (r) => pressing(r.look) },
    kind: { key: 'kind', title: 'Kind', width: 'minmax(0, 1.6fr)', from: 1080, text: (r) => DEVICE_KINDS[r.d.kind].one },
    where: { key: 'where', title: 'Where', width: 'minmax(0, 2.7fr)', text: (r) => r.where },
    ip: { key: 'ip', title: 'Address', width: '134px', from: 700, text: (r) => r.ip, cell: (r) => <Address r={r} /> },
    // The patch panel on the way is in the tip, on paper and in the side panel. Here it would only be cut off in every row.
    into: { key: 'into', title: 'Plugged into', width: 'minmax(0, 2.05fr)', from: 940, text: intoText, cell: (r) => <EndText text={r.into.main} /> },
    record: { key: 'record', title: 'Record', width: '124px', from: 1040, text: recordText, cell: (r) => <RecordCell r={r} />, sort: (r) => pressing(r.look) },
  } satisfies Record<string, Col<DeviceRow>>;
  return why ? [col.name, col.why, { ...col.where, from: 620 }, col.ip] : [col.name, ...(scanned ? [col.now] : []), col.kind, col.where, col.ip, col.into, col.record];
}

/** On a phone: what it is and whether it is there, where to find it, and why it needs a look or what it is plugged into. */
export function deviceBlock({ scanned, why, now }: { scanned: boolean; why: boolean; now: number }) {
  const last = (r: DeviceRow): ReactNode => {
    if (r.look?.why === 'quiet' && scanned && r.now) return <span className={s.line}>Last answered {ago(r.look.since, now)}</span>; // the top line has said it is quiet
    if (r.look && (why || r.look.why !== 'unchecked')) return <WhyCell look={r.look} now={now} />;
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
