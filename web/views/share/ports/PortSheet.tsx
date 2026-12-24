// One switch or panel on a page: a picture of it, then every port with where it goes and room to write.
import { lookup, templateOf, unitAt, whereIs } from '../../../../shared/lookup.ts';
import type { Site, Template } from '../../../../shared/schema.ts';
import { RACK_WIDTH } from '../../../../shared/make.ts';
import { DeviceFace, boxesOf } from '../../../draw/Face.tsx';
import { PLAIN, clipTo, titleSize, widthOf } from '../labels/fit.ts';
import type { Area, Piece } from '../print/flow.ts';
import type { Size } from '../print/paper.ts';
import type { ListRow, Plug, PortList } from './lists.ts';
import s from './ports.module.css';

const MARGIN = 10;
const HEAD = 18;
const FOOT = 5;
const LATER_HEAD = 9;
/** The widest that the name of the site gets, to the right of the title, and how wide the date under it is. */
const WHOSE = 62;
const WHEN = 40;
/** Rack gear is drawn as wide as the page, and smaller things to the same scale. The drawing has a millimetre of its own to spare on every side. */
function faceOf(t: Template, paper: Size): Size {
  const scale = Math.min((paper.width - 2 * MARGIN) / (RACK_WIDTH[19] + 2), 60 / (t.height + 2));
  return { width: (t.width + 2) * scale, height: (t.height + 2) * scale };
}

/** The side with most of the ports on it. A server has its network ports on the back. */
const sideOf = (t: Template): 'front' | 'rear' => (boxesOf(t, 'rear').length > boxesOf(t, 'front').length ? 'rear' : 'front');

/** Where the lists go on the first page and the ones after it. */
export function areas(t: Template, paper: Size): { first: Area & { top: number }; later: Area & { top: number } } {
  const top = MARGIN + HEAD + 4 + faceOf(t, paper).height + (sideOf(t) === 'rear' ? 7.5 : 4);
  const under = MARGIN + LATER_HEAD + 3;
  return { first: { top, height: paper.height - top - MARGIN - FOOT, columns: 1 }, later: { top: under, height: paper.height - under - MARGIN - FOOT, columns: 1 } };
}

type SheetProps = { site: Site; list: PortList; rows: ListRow[]; paper: Size; row: number; piece: Piece; page: number; pages: number; printed: string };
export function PortSheet({ site, list, rows, paper, row, piece, page, pages, printed }: SheetProps) {
  const { device: d, panel } = list;
  const t = templateOf(site, d);
  const face = faceOf(t, paper);
  const { first, later } = areas(t, paper);
  const side = sideOf(t);
  const colors = new Map(list.rows.map((r) => [r.key, (r.front ?? r.back)?.color ?? null]));
  // The unit and the address are what someone needs at the rack, so on a line that is too long the name of the rack gives way to them.
  const rack = d.place.type === 'rack' ? lookup(site).rack.get(d.place.rackId) : undefined;
  const what = [t.model.toLowerCase() === d.name.toLowerCase() ? '' : [t.maker, t.model].filter(Boolean).join(' '), rack ? rack.name : whereIs(site, d)].filter(Boolean).join(', ');
  const kept = [rack && unitAt(site, d), d.ip].filter(Boolean).map((x) => `, ${x}`).join('');
  const across = paper.width - 2 * MARGIN - 5;
  const small = titleSize(what + kept, across - WHEN, 3.2, 2.6);
  const plain = (text: string, size: number) => widthOf(text) * size * PLAIN;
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
      {page === 0 && <div className={s.face} style={{ top: `${MARGIN + HEAD + 4}mm`, width: `${face.width}mm`, height: `${face.height}mm` }}><DeviceFace template={t} side={side} name={d.name} label="" jack={(id) => ({ plug: colors.get(id) ?? null, light: null })} />{side === 'rear' && <p>Seen from the back</p>}</div>}
      <table className={s.ports} data-panel={panel || undefined} style={{ top: `${(page === 0 ? first : later).top}mm`, '--row': `${row}mm`, '--type': `${Math.min(3.3, row * 0.62)}mm` } as React.CSSProperties}>
        {panel
          ? <colgroup><col style={{ width: '10mm' }} /><col style={{ width: '20mm' }} /><col style={{ width: '43mm' }} /><col style={{ width: '20mm' }} /><col style={{ width: '49mm' }} /><col /></colgroup>
          : <colgroup><col style={{ width: '13mm' }} /><col style={{ width: '26mm' }} /><col style={{ width: '31mm' }} /><col style={{ width: '42mm' }} /><col style={{ width: '36mm' }} />{list.vlans && <col style={{ width: '14mm' }} />}<col /></colgroup>}
        <thead>
          <tr>{(panel ? ['Port', 'Front lead', 'Goes to', 'Cable behind', 'Goes to', 'Notes'] : ['Port', 'Label', 'Cable', 'Goes to', 'Through', ...(list.vlans ? ['VLAN'] : []), 'Notes']).map((x, i) => <th key={i} scope="col">{x}</th>)}</tr>
        </thead>
        <tbody>
          {rows.slice(piece.from, piece.to).map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.port}</th>
              {panel
                ? <><Label plug={r.front} /><td>{r.front?.far}</td><Label plug={r.back} /><td>{r.back?.far}{r.back?.through && <small> via {r.back.through}</small>}</td></>
                : <><Label plug={r.front} /><td>{r.front?.cable}</td><td>{r.front?.far ?? (r.off && <small>Turned off on purpose</small>)}</td><td>{r.front?.through}</td>{list.vlans && <td>{r.vlan}</td>}</>}
              <td>{r.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pages > 1 && <p className={s.page}>Page {page + 1} of {pages}</p>}
    </>
  );
}

const Label = ({ plug }: { plug: Plug | null }) => <td>{plug && <><i style={{ background: plug.color }} /><b>{plug.label}</b></>}</td>;
