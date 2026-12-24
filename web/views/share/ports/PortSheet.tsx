// One switch or panel on a page: a picture of it, then every port with where it goes and room to write.
import { lookup, templateOf, unitAt, whereIs } from '../../../../shared/lookup.ts';
import type { Site } from '../../../../shared/schema.ts';
import { DeviceFace } from '../../../draw/Face.tsx';
import { socketSide } from '../../../draw/flat.ts';
import { plugOf } from '../../../draw/lead.ts';
import { PLAIN, clipTo, titleSize, widthOf } from '../labels/fit.ts';
import type { Piece } from '../print/flow.ts';
import { Lines } from '../print/Lines.tsx';
import { AFTER_PATCH, GUTTER, LEADING, PATCH, SMALL } from '../print/lines.ts';
import type { Size } from '../print/paper.ts';
import { HEAD, HEAD_TYPE, MARGIN, areas, faceOf, typeFor, type Laid, type LaidRow } from './layout.ts';
import type { PortList } from './lists.ts';
import s from './ports.module.css';

/** The widest that the name of the site gets, to the right of the title, and how wide the date under it is. */
const WHOSE = 62;
const WHEN = 40;

type SheetProps = { site: Site; list: PortList; laid: Laid; paper: Size; row: number; piece: Piece; page: number; pages: number; printed: string };
export function PortSheet({ site, list, laid, paper, row, piece, page, pages, printed }: SheetProps) {
  const { device: d } = list;
  const t = templateOf(site, d);
  const face = faceOf(t, paper);
  const { first, later } = areas(t, paper);
  const side = socketSide(t);
  const plugs = new Map(list.rows.map((r) => [r.key, plugOf(r.front ?? r.back)]));
  // The unit and the address are what someone needs at the rack, so on a line that is too long the name of the rack gives way to them.
  const rack = d.place.type === 'rack' ? lookup(site).rack.get(d.place.rackId) : undefined;
  const what = [t.model.toLowerCase() === d.name.toLowerCase() ? '' : [t.maker, t.model].filter(Boolean).join(' '), rack ? rack.name : whereIs(site, d)].filter(Boolean).join(', ');
  const kept = [rack && unitAt(site, d), d.ip].filter(Boolean).map((x) => `, ${x}`).join('');
  const across = paper.width - 2 * MARGIN - 5;
  const small = titleSize(what + kept, across - WHEN, 3.2, 2.6);
  const plain = (text: string, size: number) => widthOf(text) * size * PLAIN;
  const sizes = { '--row': `${row}mm`, '--type': `${typeFor(row)}mm`, '--leading': LEADING, '--small': `${SMALL}em`, '--patch': `${PATCH}em`, '--after': `${AFTER_PATCH}mm`, '--gutter': `${GUTTER}mm`, '--head': `${HEAD_TYPE}mm` };
  return (
    <>
      {page === 0
        ? (
          <header className={s.head}>
            <div><h2 style={{ fontSize: `${titleSize(d.name, across - Math.min(WHOSE, plain(site.name, 2.9)), 7.4)}mm` }}>{d.name}</h2><p style={{ maxWidth: `${WHOSE}mm` }}>{clipTo(site.name, 2.9 * PLAIN, WHOSE)}</p></div>
            <div><p style={{ fontSize: `${small}mm` }}>{clipTo(what, small * PLAIN, across - WHEN - plain(kept, small))}{kept}</p><p>Printed {printed}</p></div>
          </header>
        )
        : <header className={s.head} data-later><div><h2>{d.name}<small> continued</small></h2><p>Printed {printed}</p></div></header>}
      {page === 0 && <div className={s.face} style={{ top: `${MARGIN + HEAD + 4}mm`, width: `${face.width}mm`, height: `${face.height}mm` }}><DeviceFace template={t} side={side} name={d.name} label="" jack={(id) => ({ plug: plugs.get(id) ?? null, light: null })} />{side === 'rear' && <p>Seen from the back</p>}</div>}
      <table className={s.ports} style={{ top: `${(page === 0 ? first : later).top}mm`, ...sizes } as React.CSSProperties}>
        <colgroup>{laid.columns.map((c, k) => <col key={k} style={{ width: `${c.width}mm` }} />)}</colgroup>
        <thead><tr>{laid.columns.map((c, k) => c.head && <th key={k} scope="col" colSpan={laid.columns[k + 1]?.head === '' ? 2 : undefined}>{c.head}</th>)}</tr></thead>
        <tbody>{laid.rows.slice(piece.from, piece.to).map((r) => <Row key={r.key} r={r} columns={laid.columns} row={row} />)}</tbody>
      </table>
      {pages > 1 && <p className={s.page}>Page {page + 1} of {pages}</p>}
    </>
  );
}

function Row({ r, columns, row }: { r: LaidRow; columns: Laid['columns']; row: number }) {
  const height = r.tall * row;
  return (
    <tr style={{ height: `${height}mm`, '--over': `${(height - r.lines * LEADING * typeFor(row)) / 2}mm` } as React.CSSProperties}>
      {columns.map(({ look, patch }, k) => {
        const { lines, color } = r.cells[k];
        const words = <Lines of={lines} />;
        if (look === 'port') return <th key={k} scope="row">{words}</th>;
        return <td key={k} data-patch={patch || undefined}>{color && <i style={{ background: color }} />}{look === 'label' ? <b>{words}</b> : words}</td>;
      })}
    </tr>
  );
}
