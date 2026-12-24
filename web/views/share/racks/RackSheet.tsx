// One page about a rack: the rack itself, a name beside everything in it, and where each of its ports goes.
import { lookup, templateOf, unitAt, unitsHigh } from '../../../../shared/lookup.ts';
import type { Rack, Site } from '../../../../shared/schema.ts';
import { capital, count, isRackBit } from '../../../../shared/words.ts';
import { QrCode } from '../../../draw/QrCode.tsx';
import { FRAME, RackDrawing } from '../../../draw/RackDrawing.tsx';
import { spreadOut } from '../../../draw/spread.ts';
import { titleSize, widthOf } from '../labels/fit.ts';
import type { Block, Piece } from '../print/flow.ts';
import type { GearList, PortRow } from './gear.ts';
import s from './racks.module.css';
import { besideLists, middleOf, type Box, type Columns, type RackPlan } from './plan.ts';

const HEAD_ROWS = 1.35;
/** As much of the heading as the name may use. The date and the small code are to the right of it. */
const TITLE = 200;
const typeFor = (row: number): number => Math.min(2.9, row * 0.66);
const footText = (g: GearList): string => (!g.rows.length ? 'Nothing written down yet' : [g.free && `Free: ${g.free}`, g.unsaid && `Outlets not written down: ${g.unsaid}`].filter(Boolean).join('. '));
const footLines = (g: GearList, row: number, width: number): number => (footText(g) ? Math.min(3, Math.ceil((widthOf(footText(g)) * typeFor(row) * 0.92 + 1) / width)) : 0);
/** Columns only as wide as what is in them, so the far end gets the rest. */
const colFor = (texts: string[], row: number, least: number, most: number): string => `${Math.min(most, Math.max(least, Math.ceil(Math.max(0, ...texts.map(widthOf)) * typeFor(row) + 1.5)))}mm`;
/** How long each list is at one row height, for working out which column it goes in. */
export const blocksOf = (gear: GearList[], width: number) => (row: number): Block[] => gear.map((g) => ({ key: g.id, head: HEAD_ROWS, rows: g.rows.length, foot: footLines(g, row, width) * 0.86 }));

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
      {columns.map((pieces, i) => <Lists key={i} pieces={pieces} gear={gear} area={area} column={i} row={row} />)}
      {spare && <ByHand box={spare} />}
      {pages > 1 && <p className={s.page}>Page {page + 1} of {pages}</p>}
    </>
  );
}
const at = ({ x, y, width, height }: Partial<Box>) => ({ left: `${x}mm`, top: `${y}mm`, width: width == null ? undefined : `${width}mm`, height: height == null ? undefined : `${height}mm` });

/** The rack, with a name beside each thing in it. The drawing's own names would be too small to read on paper. */
function Standing({ site, rack, plan }: { site: Site; rack: Rack; plan: RackPlan }) {
  const { drawing, names } = plan;
  const gear = (lookup(site).inRack.get(rack.id) ?? []).filter((d) => !isRackBit(d.kind)).flatMap((d) => (d.place.type === 'rack' ? [{ d, u: d.place.u, at: middleOf(rack, d.place.u, unitsHigh(templateOf(site, d))) * drawing.scale }] : []));
  const spread = spreadOut(gear, 6.4, 2.6, names.height - 2.6);
  const tight = spread.some((x, i) => i > 0 && x.y - spread[i - 1].y < 6.3);
  const edge = FRAME.side * drawing.scale;
  return (
    <>
      <div className={s.drawing} style={at(drawing)}><RackDrawing site={site} rackId={rack.id} /></div>
      <svg className={s.pointers} style={at({ x: names.x - edge, y: names.y, width: edge + 6, height: names.height })} viewBox={`0 0 ${edge + 6} ${names.height}`} aria-hidden="true">
        {spread.map((x) => <path key={x.d.id} d={`M0.6 ${x.at}H${edge + 1.5}L${edge + 4.6} ${x.y}h0.8`} />)}
      </svg>
      <ul className={s.names} style={at({ x: names.x + 6.4, y: names.y, width: names.width - 6.4 })} data-tight={tight || undefined}>
        {spread.map((x) => <li key={x.d.id} style={{ top: `${x.y}mm` }}><b>{x.d.name}</b> <span>{tight ? unitAt(site, x.d).slice(5) : capital(unitAt(site, x.d))}</span></li>)}
      </ul>
    </>
  );
}

function Lists({ pieces, gear, area, column, row }: { pieces: Piece[]; gear: GearList[]; area: Columns; column: number; row: number }) {
  return (
    <div className={s.column} style={{ ...at({ x: area.x + column * (area.width + area.gap), y: area.y, width: area.width, height: area.height }), '--row': `${row}mm`, '--type': `${typeFor(row)}mm` } as React.CSSProperties}>
      {pieces.map((p) => {
        const g = gear.find((x) => x.id === p.key);
        if (!g) return null;
        const rows = g.rows.slice(p.from, p.to);
        return (
          <section key={`${p.key}/${p.from}`} className={s.list}>
            <h3 style={{ height: `${HEAD_ROWS * row}mm` }}><span>{g.name}{p.continued && <small> continued</small>}</span><small>{[g.where, g.ip].filter(Boolean).join(', ')}</small></h3>
            {rows.length > 0 && (
              <table>
                <colgroup><col style={{ width: colFor(rows.map((r) => r.port), row, 7, 20) }} /><col style={{ width: colFor(rows.map((r) => `${r.label}WW`), row, 13, 28) }} /><col /></colgroup>
                <thead className="only-read-aloud"><tr><th>Port</th><th>Cable</th><th>Goes to</th></tr></thead>
                <tbody>{rows.map((r) => <Line key={r.key} r={r} />)}</tbody>
              </table>
            )}
            {p.foot && footText(g) && <p className={s.free}>{footText(g)}</p>}
          </section>
        );
      })}
    </div>
  );
}

const Line = ({ r }: { r: PortRow }) => (
  <tr><th scope="row">{r.port}</th><td>{r.color && <i style={{ background: r.color }} />}<b>{r.label}</b></td><td><p className={s.far}><span>{r.far}</span> {r.via && <small><span>{r.via}</span> {r.viaPort}</small>}</p></td></tr>
);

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
