// One page about a rack: the rack itself, a name beside everything in it, and where each of its ports goes.
import { lookup, templateOf, unitAt, unitsHigh } from '../../../../shared/lookup.ts';
import type { Rack, Site } from '../../../../shared/schema.ts';
import { capital, count } from '../../../../shared/words.ts';
import { QrCode } from '../../../draw/QrCode.tsx';
import { FRAME, RackDrawing } from '../../../draw/RackDrawing.tsx';
import { spreadOut } from '../../../draw/spread.ts';
import { titleSize, widthOf } from '../labels/fit.ts';
import type { Piece } from '../print/flow.ts';
import { Lines } from '../print/Lines.tsx';
import { AFTER_PATCH, LEADING, PATCH, SMALL } from '../print/lines.ts';
import type { GearList, PortRow } from './gear.ts';
import { besideName, FOOT_ROW, FOOT_TYPE, footLines, layRows, rowsTall, titleOf, typeFor, type Laid } from './layout.ts';
import s from './racks.module.css';
import { besideLists, middleOf, NAME, namedIn, type Box, type Columns, type RackPlan } from './plan.ts';

/** As much of the heading as the name may use. The date and the small code are to the right of it. */
const TITLE = 200;

type SheetProps = {
  site: Site; rack: Rack; plan: RackPlan; gear: GearList[];
  row: number; columns: Piece[][];
  page: number; pages: number;
  printed: string;
  /** The address in the small code, or '' for none. */
  url: string;
};
export function RackSheet({ site, rack, plan, gear, row, columns, page, pages, printed, url }: SheetProps) {
  const room = rack.roomId ? lookup(site).room.get(rack.roomId)?.name : '';
  const first = page === 0;
  const area = first ? plan.first : plan.later;
  const spare = first ? plan.spare : page === pages - 1 ? besideLists(area, columns.length) : null;
  return (
    <>
      <header className={s.head} data-later={!first || undefined}>
        <h2 style={first ? { fontSize: `${titleSize(rack.name, TITLE, 8.4)}mm` } : undefined}>{rack.name}{!first && <small> continued</small>}</h2>
        {first && <p>{[site.name, room, count(rack.units, 'unit')].filter(Boolean).join(', ')}</p>}
        <div className={s.when}><p>Printed {printed}</p>{first && url && <p>Scan to see it as it is now</p>}</div>
        {first && url && <QrCode text={url} label="" className={s.qr} />}
      </header>
      {first && <Standing site={site} rack={rack} plan={plan} />}
      {first && !gear.length && <p className={s.none} style={at({ x: area.x, y: area.y })}>{lookup(site).inRack.get(rack.id)?.length ? 'Nothing in this rack has any ports.' : 'There is nothing in this rack yet.'}</p>}
      {columns.map((pieces, i) => <Lists key={i} pieces={pieces} gear={gear} area={area} narrow={Math.min(plan.first.width, plan.later.width)} column={i} row={row} />)}
      {spare && <ByHand box={spare} />}
      {pages > 1 && <p className={s.page}>Page {page + 1} of {pages}</p>}
    </>
  );
}
const at = ({ x, y, width, height }: Partial<Box>) => ({ left: `${x}mm`, top: `${y}mm`, width: width == null ? undefined : `${width}mm`, height: height == null ? undefined : `${height}mm` });

/** The rack, with a name beside each thing in it. The drawing's own names would be too small to read on paper. */
function Standing({ site, rack, plan }: { site: Site; rack: Rack; plan: RackPlan }) {
  const { drawing, names } = plan;
  const gear = namedIn(site, rack.id).flatMap((d) => (d.place.type === 'rack' ? [{ d, u: d.place.u, at: middleOf(rack, d.place.u, unitsHigh(templateOf(site, d))) * drawing.scale }] : []));
  const spread = spreadOut(gear, 6.4, 2.6, names.height - 2.6);
  const tight = spread.some((x, i) => i > 0 && x.y - spread[i - 1].y < 6.3);
  const edge = FRAME.side * drawing.scale;
  const labels = spread.map((x) => {
    const unit = tight ? unitAt(site, x.d).slice(5) : capital(unitAt(site, x.d));
    const room = names.width - NAME.from - (tight ? widthOf(unit) * NAME.type + 1.5 : 0);
    // A long name gets smaller before it is cut short.
    return { ...x, unit, size: Math.max(NAME.least, Math.min(NAME.type, room / (widthOf(x.d.name) * NAME.stretch))) };
  });
  return (
    <>
      <div className={s.drawing} style={at(drawing)}><RackDrawing site={site} rackId={rack.id} /></div>
      <svg className={s.pointers} style={at({ x: names.x - edge, y: names.y, width: edge + 6, height: names.height })} viewBox={`0 0 ${edge + 6} ${names.height}`} aria-hidden="true">
        {spread.map((x) => <path key={x.d.id} d={`M0.6 ${x.at}H${edge + 1.5}L${edge + 4.6} ${x.y}h0.8`} />)}
      </svg>
      <ul className={s.names} style={at({ x: names.x + NAME.from, y: names.y, width: names.width - NAME.from })} data-tight={tight || undefined}>
        {labels.map((x) => <li key={x.d.id} style={{ top: `${x.y}mm` }}><b style={{ fontSize: `${x.size}mm` }}>{x.d.name}</b> <span>{x.unit}</span></li>)}
      </ul>
    </>
  );
}

function Lists({ pieces, gear, area, narrow, column, row }: { pieces: Piece[]; gear: GearList[]; area: Columns; /** The narrower of the columns on the first page and the later ones. */ narrow: number; column: number; row: number }) {
  const type = typeFor(row);
  const sizes = { '--row': `${row}mm`, '--type': `${type}mm`, '--leading': LEADING, '--small': `${SMALL}em`, '--patch': `${PATCH}em`, '--after': `${AFTER_PATCH}mm`, '--foot': `${FOOT_TYPE}em`, '--foot-row': `${FOOT_ROW * row}mm` };
  return (
    <div className={s.column} style={{ ...at({ x: area.x + column * (area.width + area.gap), y: area.y, width: area.width, height: area.height }), ...sizes } as React.CSSProperties}>
      {pieces.map((p) => {
        const g = gear.find((x) => x.id === p.key);
        if (!g) return null;
        const laid = layRows(g.rows, type, area.width);
        const { port, label, colour, far } = laid.columns;
        const title = titleOf(g, row, narrow);
        const foot = p.foot ? footLines(g, row, narrow) : [];
        return (
          <section key={`${p.key}/${p.from}`} className={s.list}>
            <h3 style={{ height: `${title.tall * row}mm` }}><span><Lines of={title.lines} /></span><small>{besideName(g, p.continued)}</small></h3>
            {p.to > p.from && (
              <table>
                <colgroup>{[port, label, colour, far].filter(Boolean).map((x, i) => <col key={i} style={{ width: `${x}mm` }} />)}</colgroup>
                <thead className="only-read-aloud"><tr><th>Port</th>{label > 0 && <th>Label</th>}{colour > 0 && <th>Colour</th>}<th>Goes to</th></tr></thead>
                <tbody>{g.rows.slice(p.from, p.to).map((r, i) => <Row key={r.key} r={r} laid={laid} i={p.from + i} row={row} />)}</tbody>
              </table>
            )}
            {foot.length > 0 && <p className={s.free}><Lines of={foot} /></p>}
          </section>
        );
      })}
    </div>
  );
}

const Row = ({ r, laid, i, row }: { r: PortRow; laid: Laid; i: number; row: number }) => {
  const { port, label, far } = laid.rows[i];
  return (
    <tr style={{ height: `${rowsTall(laid, i, row) * row}mm` }}>
      <th scope="row"><Lines of={port} /></th>
      {laid.columns.label > 0 && <td><b><Lines of={label} /></b></td>}
      {laid.columns.colour > 0 && <td>{r.color && <><i style={{ background: r.color }} /><small>{r.colour}</small></>}</td>}
      <td><Lines of={far} /></td>
    </tr>
  );
};

/** People write on the sheet when they move a lead, so there is a place for it. */
function ByHand({ box }: { box: Box }) {
  const lines = Math.floor((box.height - 9) / 8);
  return (
    <div className={s.hand} style={at(box)}>
      <h3>Moved something? Write it here, then put it in Farend</h3>
      {Array.from({ length: lines }, (_, i) => <i key={i} />)}
    </div>
  );
}
