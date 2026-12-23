// The things on the map: gear on a plate in its own paint, everything else as a line of text at the end of its lead.
import { Globe, MapPin } from 'lucide-react';
import { memo, type CSSProperties } from 'react';
import type { Light } from '../../../../shared/light.ts';
import type { DeviceKind, Template } from '../../../../shared/schema.ts';
import { FINISH } from '../../../draw/finish.ts';
import { DeviceIcon } from '../../../ui/index.ts';
import type { Box, PlacedHeading, PlacedTape, PlacedThing } from '../plan/flat.ts';
import { NAME_IN, PLATE_NAME, tapeText } from '../plan/sizes.ts';
import type { ThingKind } from '../plan/wiring.ts';
import s from './drawing.module.css';
import type { Jack } from './jacks.ts';
import { shorten, widthOf } from './words.ts';

export const KindIcon = ({ kind, size }: { kind: ThingKind; size: number }) => (kind === 'internet' ? <Globe size={size} strokeWidth={1.8} aria-hidden="true" /> : kind === 'place' ? <MapPin size={size} strokeWidth={1.8} aria-hidden="true" /> : <DeviceIcon kind={kind as DeviceKind} size={size} />);

const Led = ({ x, y, light }: { x: number; y: number; light: Light }) => <rect className={s.led} data-light={light} x={x} y={y - 3.5} width={11} height={7} rx={1.5} />;

/** What every thing needs to be drawn. `type` is how much bigger words are than usual, to stay readable a little further out. */
type Common = {
  at: PlacedThing;
  name: string;
  kind: ThingKind;
  /** null on paper, where a light would soon be wrong. */
  light: Light | null;
  type: number;
  /** It has lost the internet. */
  stopped?: boolean;
};

export const Row = memo(function Row({ at, name, kind, light, type, stopped, mid }: Common & { mid: number }) {
  return (
    <g transform={`translate(${light ? at.x : at.x - 17} ${at.y})`} className={s.row} data-stopped={stopped || undefined}>
      {light && <Led x={0} y={mid} light={stopped ? 'off' : light} />}
      <g className={s.icon} transform={`translate(17.5 ${mid - 8})`}><KindIcon kind={kind} size={16} /></g>
      <text className={s.name} x={NAME_IN} y={mid} dy="0.35em">{shorten(name, 520, 13.5 * type, at.w - NAME_IN + 6)}</text>
    </g>
  );
});

type RowWords = { at: PlacedThing; /** The row with its tape. */ box: Box; name: string; type: number };
/** The space round a row's tape, light and name. Only as wide as its words, not the whole list. */
export const roundRow = ({ at, box, name, type }: RowWords): Box => ({ x: box.x - 5, y: box.y + 1, w: at.x - box.x + NAME_IN + Math.min(at.w - NAME_IN + 6, widthOf(name, 520, 13.5 * type)) + 14, h: box.h - 2 });
/** The same for a globe and the words beside it. */
export const roundMarker = (at: PlacedThing, name: string, type: number): Box => ({ ...at, x: at.x - 2, w: 30 + Math.min(at.w - 28, Math.max(widthOf('Internet', 660, 13.5 * type), widthOf(name, 440, 12.5 * type))) });
/** Goes behind a row that is picked out. */
export const Behind = memo(function Behind({ look, ...row }: RowWords & { look?: 'lost' }) {
  const b = roundRow(row);
  return <rect className={s.behind} data-look={look} x={b.x} y={b.y} width={b.w} height={b.h} rx={5} />;
});

export type Paint = { finish: Template['finish']; rack: boolean };
type PlateProps = Common & Paint & { below: string; jacks: Jack[] };
export const Plate = memo(function Plate({ at, name, kind, light, type, stopped, finish, rack, below, jacks }: PlateProps) {
  const f = FINISH[finish];
  const { left, right, size, grows } = PLATE_NAME;
  return (
    <g transform={`translate(${at.x} ${at.y})`} className={s.plate} data-stopped={stopped || undefined} style={{ '--body': f.body, '--edge': f.edge, '--print': f.ink, '--soft': f.quiet } as CSSProperties}>
      <PlateBody w={at.w} h={at.h} rack={rack} />
      <Jacks jacks={jacks} />
      <g className={s.printed} transform="translate(14 10)"><KindIcon kind={kind} size={17} /></g>
      <text className={s.title} x={left} y={19} dy="0.35em" style={{ fontSize: size * Math.min(type, grows) }}>{shorten(name, 660, size * Math.min(type, grows), at.w - left - right)}</text>
      {below && <text className={s.below} x={left} y={37.5} dy="0.35em">{shorten(below, 480, 12.5 * type, at.w - left - 12)}</text>}
      {light && <Led x={at.w - 25} y={19} light={stopped ? 'off' : light} />}
    </g>
  );
});

/** Rack gear has square corners and a slot at each end for the screws. Everything else is rounder. */
export const PlateBody = ({ w, h, rack }: { w: number; h: number; rack: boolean }) => (
  <>
    <rect className={s.body} x={0.5} y={0.5} width={w - 1} height={h - 1} rx={rack ? 2.5 : 8} />
    {rack && <path className={s.ears} d={`M4.5 9v3M4.5 ${h - 12}v3M${w - 4.5} 9v3M${w - 4.5} ${h - 12}v3`} />}
  </>
);

function Jacks({ jacks }: { jacks: Jack[] }) {
  if (!jacks.length) return null;
  const hole = (j: Jack): string => { const n = j.size; return j.side === 'bottom' ? `M${j.x - n} ${j.y}v-5h${2 * n}v5z` : j.side === 'top' ? `M${j.x - n} ${j.y}v5h${2 * n}v-5z` : j.side === 'left' ? `M${j.x} ${j.y - n}h5v${2 * n}h-5z` : `M${j.x} ${j.y - n}h-5v${2 * n}h5z`; };
  return (
    <>
      <path className={s.holes} d={jacks.map(hole).join('')} />
      {jacks.map((j) => { const n = j.size - 1.1; const [x, y, w, h] = j.side === 'bottom' ? [j.x - n, j.y - 3.8, 2 * n, 3.8] : j.side === 'top' ? [j.x - n, j.y, 2 * n, 3.8] : j.side === 'left' ? [j.x, j.y - n, 3.8, 2 * n] : [j.x - 3.8, j.y - n, 3.8, 2 * n]; return <rect key={`${j.lead}${j.side}`} className={s.plug} x={x} y={y} width={w} height={h} fill={j.color} />; })}
    </>
  );
}

/** Where a cable comes in from the street, or goes to a socket on some wall. */
export const Marker = memo(function Marker({ at, name, type, stopped }: Common) {
  const tall = at.h < 50;
  const line = tall ? 20 : 27;
  const room = at.w - 28;
  return (
    <g transform={`translate(${at.x} ${at.y})`} className={s.marker} data-stopped={stopped || undefined}>
      <circle className={s.socket} cx={10} cy={line} r={12} />
      <g className={s.icon} transform={`translate(2 ${line - 8})`}><KindIcon kind="internet" size={16} /></g>
      <text className={s.markerTitle} x={28} y={tall ? 11.5 : 12} dy="0.35em">Internet</text>
      <text className={s.markerName} x={28} y={tall ? 29 : 43} dy="0.35em">{shorten(name, 440, 12.5 * type, room)}</text>
    </g>
  );
});

export const TapeLabel = memo(function TapeLabel({ tape, look, type }: { tape: PlacedTape; look: boolean; type: number }) {
  const room = tape.w - 6;
  const by = Math.min(type, Math.max(0.88, room / tapeText(tape.text)));
  let text = tape.text;
  while (text.length > 2 && tapeText(text) * by > room + 0.5) text = `${text.replace('…', '').slice(0, -1).trimEnd()}…`;
  return (
    <g transform={`translate(${tape.x} ${tape.y})`} className={s.tape} data-look={look || undefined}>
      <rect width={tape.w} height={tape.h} rx={2} />
      <text x={tape.w / 2} y={tape.h / 2} dy="0.35em" style={{ fontSize: 12 * by }}>{text}</text>
    </g>
  );
});

const HEADING = { 1: { cls: s.section, size: 20, weight: 640, y: 14 }, 2: { cls: s.roomName, size: 16, weight: 640, y: 17 }, 3: { cls: s.list, size: 13.5, weight: 660, y: 16 } } as const;
export const Heading = memo(function Heading({ at, type }: { at: PlacedHeading; type: number }) {
  const h = HEADING[at.level];
  const text = shorten(at.text, h.weight, h.size * type, at.w + (at.level === 3 ? 18 : 0));
  return (
    <g transform={`translate(${at.x} ${at.y})`}>
      <text className={h.cls} y={h.y} dy="0.35em">{text}</text>
      {at.detail && <text className={s.listMore} x={widthOf(text, h.weight, h.size * type) + 8} y={h.y} dy="0.35em">{at.detail}</text>}
    </g>
  );
});
