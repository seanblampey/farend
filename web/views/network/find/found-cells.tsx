// How something found looks in the list: as columns on a big screen, and as a few short lines on a phone.
import { DEVICE_KINDS } from '../../../../shared/words.ts';
import { DeviceIcon, State } from '../../../ui/index.ts';
import type { Col } from '../../lists/ListTable.tsx';
import s from './found.module.css';
import { seenWords, type FoundRow } from './hosts.ts';

const nowText = (r: FoundRow): string => (r.host.online ? 'On the network' : 'Gone quiet');
/** Going quiet only matters for things that are on watch. */
const NowCell = ({ r }: { r: FoundRow }) => <State tone={r.host.online ? 'good' : r.device?.watch ? 'bad' : 'plain'}>{nowText(r)}</State>;

const kindText = (r: FoundRow): string => (r.host.kind === 'other' ? 'Not sure' : DEVICE_KINDS[r.host.kind].one);
/** Nobody is asked to write down a visitor's phone, so there a plain no will do. */
const isWaiting = (r: FoundRow): boolean => !r.device && !r.passing && !r.hidden;
const recordText = (r: FoundRow): string => r.device?.name ?? (isWaiting(r) ? 'Not yet' : 'No');

/** What each heading sorts by. Things with nothing to go by come last. */
export const FOUND_SORTS: Record<string, (r: FoundRow) => string | number | null> = {
  name: (r) => r.name,
  now: (r) => (r.host.online ? 1 : r.device?.watch ? -1 : 0),
  kind: (r) => (r.host.kind === 'other' ? null : kindText(r)),
  maker: (r) => r.host.maker,
  address: (r) => r.order,
  record: (r) => r.device?.name ?? null,
  seen: (r) => -Date.parse(r.seen),
};

/** How wide each column must be to show its words in full, in pixels for letters of the usual size. They join in this order as the list gets wider, so none is squeezed in at the others' cost. */
const ROOM = { name: 254, now: 148, address: 134, record: 196, kind: 156, maker: 162, seen: 194 };
type Key = keyof typeof ROOM;

export function foundCols(now: number, isAnyRecorded: boolean): Col<FoundRow>[] {
  // When nothing is written down yet, a column saying so on every row is only noise.
  const order = (Object.keys(ROOM) as Key[]).filter((k) => isAnyRecorded || k !== 'record');
  const from = (key: Key): number => order.slice(0, order.indexOf(key) + 1).reduce((sum, k) => sum + ROOM[k], 0);
  /** Names can be any length, so those three share what is left over. */
  const share = (key: Key): string => `minmax(0, ${ROOM[key]}fr)`;
  const fixed = (key: Key): string => `${ROOM[key] / 16}rem`;
  const cols: (Col<FoundRow> & { key: Key })[] = [
    { key: 'name', title: 'Name', width: share('name'), text: (r) => r.name, cell: (r) => <><DeviceIcon kind={r.host.kind} size={18} /><span className="clip">{r.name}</span></> },
    { key: 'now', title: 'Right now', width: fixed('now'), text: nowText, cell: (r) => <NowCell r={r} /> },
    { key: 'kind', title: 'Kind', width: fixed('kind'), from: from('kind'), text: kindText, cell: (r) => <span className={r.host.kind === 'other' ? 'quiet clip' : 'clip'}>{kindText(r)}</span> },
    { key: 'maker', title: 'Maker', width: share('maker'), from: from('maker'), text: (r) => r.host.maker },
    { key: 'address', title: 'IP address', width: fixed('address'), text: (r) => r.address, cell: (r) => <span className="num clip">{r.address}</span> },
    { key: 'record', title: 'In the record', width: share('record'), from: from('record'), text: recordText, cell: (r) => (r.device ? <span className="clip">{r.device.name}</span> : isWaiting(r) ? <State tone="slow">Not yet</State> : <span className="quiet">No</span>) },
    { key: 'seen', title: 'Last seen', width: fixed('seen'), from: from('seen'), text: (r) => seenWords(r.seen, now), cell: (r) => <span className={r.host.online ? 'quiet clip' : 'clip'}>{seenWords(r.seen, now)}</span> },
  ];
  return cols.filter((c) => order.includes(c.key));
}

/** On a phone: what it is called and whether it is there, what it is and its address, and whether it is written down. */
export const foundBlock = (now: number, isAnyRecorded: boolean) => (r: FoundRow) => {
  const kind = [kindText(r), r.host.maker].filter(Boolean).join(', ');
  const record = r.device ? `In the record as ${r.device.name}` : isAnyRecorded && isWaiting(r) ? 'Not in the record yet' : r.host.model;
  return (
    <span className={s.lines}>
      <span className={s.top}><DeviceIcon kind={r.host.kind} size={18} /><span className="clip">{r.name}</span><span className={s.end}><NowCell r={r} /></span></span>
      <span className={s.line}><span className="clip">{kind}</span><span className={`${s.end} num`}>{r.address}</span></span>
      {(record || !r.host.online) && <span className={s.line}><span className="clip quiet">{record}</span>{!r.host.online && <span className={s.end}>{seenWords(r.seen, now)}</span>}</span>}
    </span>
  );
};
