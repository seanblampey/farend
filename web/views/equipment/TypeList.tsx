// The wall as a list, for comparing: which has the most PoE, which is short enough for a shallow cabinet.
import { useMemo, type MouseEvent } from 'react';
import type { Template } from '../../../shared/schema.ts';
import { DEVICE_KINDS, count, speedText } from '../../../shared/words.ts';
import { forLetters } from '../../app/wide.ts';
import { Table, type Column } from '../../ui/index.ts';
import type { COLUMNS } from './address.ts';
import { fastest, portCount, powered, slots } from './glance.ts';
import { useRoom } from './useRoom.ts';
import s from './wall.module.css';

const some = (n: number): number | null => n || null; // nothing at all sorts last, and leaves its cell empty
const mm = (n: number): string => `${Math.round(n).toLocaleString('en-AU')}\u00a0mm`;
const madeBy = (t: Template): string => (t.custom ? [t.maker, 'made here'].filter(Boolean).join(', ') : t.maker || 'Any maker');

/** Who made it and what it is have a column of their own where there is room. Otherwise they go under the name. */
type Own = { maker: boolean; kind: boolean };
const columns = (own: Own, oneKind: boolean): (Column<Template> & { key: (typeof COLUMNS)[number] })[] => [
  { key: 'name', title: 'Name', sort: (t) => t.model, cell: (t) => <Name t={t} under={[!own.maker && t.maker && madeBy(t), !own.kind && !oneKind && DEVICE_KINDS[t.kind].one].filter(Boolean).join(', ')} /> },
  ...(own.maker ? [{ key: 'maker' as const, title: 'Maker', sort: madeBy, cell: (t: Template) => (t.maker || t.custom ? madeBy(t) : <span className="quiet">{madeBy(t)}</span>) }] : []),
  ...(own.kind && !oneKind ? [{ key: 'kind' as const, title: 'What it is', sort: (t: Template) => DEVICE_KINDS[t.kind].one, cell: (t: Template) => DEVICE_KINDS[t.kind].one }] : []),
  { key: 'ports', title: 'Ports', number: true, sort: (t) => some(portCount(t)), cell: (t) => some(portCount(t)) },
  { key: 'poe', title: 'With PoE', number: true, sort: (t) => some(powered(t)), cell: (t) => some(powered(t)) },
  { key: 'slots', title: 'SFP', number: true, sort: (t) => some(slots(t)), cell: (t) => some(slots(t)) },
  { key: 'fastest', title: 'Fastest', number: true, sort: (t) => some(fastest(t)), cell: (t) => speedText(some(fastest(t))).replace(' ', '\u00a0') },
  { key: 'height', title: 'Height', number: true, sort: (t) => t.height, cell: (t) => (t.form === 'rack' ? count(t.units, 'unit').replace(' ', '\u00a0') : mm(t.height)) },
  { key: 'depth', title: 'Depth', number: true, sort: (t) => t.depth, cell: (t) => mm(t.depth) },
];

const Name = ({ t, under }: { t: Template; under: string }) => <span data-type={t.id}>{t.model}{under && <span className={s.under}>{under}</span>}</span>;

type TypeListProps = { types: Template[]; /** Only one kind is showing, so there is no need to say it on every row. */ oneKind: boolean; /** '-poe' for most PoE first. */ by: string; onBy: (by: string) => void; onOpen: (t: Template) => void };

export function TypeList({ types, oneKind, by, onBy, onOpen }: TypeListProps) {
  const [ref, width] = useRoom<HTMLDivElement>();
  const room = width && forLetters(width);
  const [maker, kind] = [room > 940, room > 660];
  const cols = useMemo(() => columns({ maker, kind }, oneKind), [maker, kind, oneKind]);
  // The table sorts itself and tells nobody, so its choice is read back off its headings. In the address, it is still there after looking at one type.
  const noteSort = (e: MouseEvent<HTMLDivElement>) => {
    if (!(e.target as Element).closest('thead button')) return;
    const heads = [...(e.currentTarget.querySelector('thead tr')?.children ?? [])];
    requestAnimationFrame(() => {
      const i = heads.findIndex((th) => th.hasAttribute('aria-sort'));
      const col = cols[i];
      if (col) onBy(`${heads[i]?.getAttribute('aria-sort') === 'descending' ? '-' : ''}${col.key}`);
    });
  };
  return (
    <div ref={ref} className={s.list} onClick={noteSort}>
      {width > 0 && <Table label="Equipment" rows={types} columns={cols} rowKey={(t) => t.id} onRow={onOpen} sortBy={by ? { key: by.replace('-', ''), down: by.startsWith('-') } : undefined} />}
    </div>
  );
}
