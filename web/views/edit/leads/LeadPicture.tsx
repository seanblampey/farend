// The cable in this window, drawn as what it is: a jack at each end and the lead between them. Choosing an end plugs it in.
import { CircleAlert, Globe } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { drawnAs, type KnownKind } from '../../../../shared/joins.ts';
import { isPanel, lookup, portName, templateOf, whereIs } from '../../../../shared/lookup.ts';
import type { CableEnd, CableKind, Site } from '../../../../shared/schema.ts';
import { leadWords } from '../../../../shared/words.ts';
import { FINISH } from '../../../draw/finish.ts';
import { leadStyle } from '../../../draw/lead.ts';
import { Button, Tape } from '../../../ui/index.ts';
import s from './picture.module.css';
import { bringIntoView } from './useArrive.ts';

export type Which = 'a' | 'b';
type Ends = Record<Which, CableEnd | null>;

type Props = {
  site: Site;
  ends: Ends;
  /** The end being chosen or moved. Its plug is out. */
  active: Which | null;
  color: string | null;
  kind: CableKind;
  label: string;
  meters: number | null;
  /** What is wrong with an end, if anything. */
  trouble?: Partial<Record<Which, string>>;
  onChange: (which: Which) => void;
  /** Leaves an end where it was. */
  onKeep: () => void;
};

export function LeadPicture({ site, ends, active, color, kind, label, meters, trouble = {}, onChange, onKeep }: Props) {
  const box = useRef<HTMLElement>(null);
  // Plugging an end in is the point of the picture, so it is on show when that happens.
  useEffect(() => { if (box.current) bringIntoView(box.current, 'nearest'); }, [active]);
  const words = [leadWords(kind, color), meters !== null && `${meters} m`].filter(Boolean).join(', ');
  const plug = drawnAs(site, { kind, ...ends });
  const end = (which: Which): ReactNode => {
    const e = ends[which];
    const on = active === which;
    const name = which === 'a' ? 'The near end' : 'The far end';
    return (
      <>
        <Socket site={site} end={e} plug={plug} which={which} inside={!!e && !on} />
        <div className={s.end} data-which={which} data-on={on || undefined}>
          <div className={s.what}>
            <EndWords site={site} end={e} name={name} on={on} />
            {e && <Button size="small" onClick={() => (on ? onKeep() : onChange(which))}>{on ? 'Put it back' : 'Change'}<span className="only-read-aloud"> {name.toLowerCase()}</span></Button>}
          </div>
          {trouble[which] && <p className={s.trouble} role="alert"><CircleAlert size={15} aria-hidden="true" /><span><span className="only-read-aloud">{name}: </span>{trouble[which]}</span></p>}
        </div>
      </>
    );
  };
  return (
    <section ref={box} className={s.picture} style={leadStyle(color)} aria-label="The cable">
      <svg className={s.across} viewBox="0 0 100 104" preserveAspectRatio="none" aria-hidden="true">
        {(['edge', 'jacket', ...(color === null ? ['rings'] as const : [])] as const).map((x) => <path key={x} className={s[x]} d="M0 40H9C27 40 32 88 50 88S73 40 91 40H100" vectorEffect="non-scaling-stroke" />)}
      </svg>
      <span className={s.down} aria-hidden="true" />
      {end('a')}
      <p className={s.facts}><span>{words}</span>{label && <Tape>{label}</Tape>}</p>
      {end('b')}
    </section>
  );
}

function EndWords({ site, end, name, on }: { site: Site; end: CableEnd | null; /** 'The near end' */ name: string; on: boolean }) {
  const d = end?.type === 'port' ? lookup(site).device.get(end.deviceId) : undefined;
  const id = useId();
  const [title, detail] = !end ? [name, on ? 'Choose it below' : 'Not chosen yet']
    : end.type === 'internet' ? [end.text, end.text === 'Internet' ? '' : 'The internet']
      : end.type === 'place' ? [end.text, 'In words, not in the record']
        : d ? [<><span>{d.name}</span><Tape>{portName(site, d.id, end.portId)}</Tape></>, `${isPanel(d) ? `${end.side === 'back' ? 'The back' : 'The front'}, ` : ''}${whereIs(site, d)}`] : ['Something that has gone', ''];
  return (
    <div className={s.words} role="group" aria-labelledby={id} data-empty={!end || undefined}>
      {end && <span id={id} className="only-read-aloud">{name}</span>}
      <p id={end ? undefined : id} className={s.name}>{title}</p>
      {detail && <p className={s.detail}>{detail}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ jacks and plugs */

const WALL = FINISH.white;

/** A piece of whatever the lead goes into, with the plug in its jack or hanging just out of it. */
function Socket({ site, end, plug, which, inside }: { site: Site; end: CableEnd | null; plug: KnownKind; which: Which; inside: boolean }) {
  const d = end?.type === 'port' ? lookup(site).device.get(end.deviceId) : undefined;
  const paint = !end ? null : d ? FINISH[templateOf(site, d).finish] : WALL;
  const street = end?.type === 'internet';
  return (
    <svg className={s.socket} viewBox="-40 -40 80 80" data-which={which} data-empty={!end || undefined} aria-hidden="true">
      <rect x={-39.4} y={-39.4} width={78.8} height={78.8} rx={7} className={s.plate} style={paint ? { fill: paint.body, stroke: paint.edge } : undefined} />
      {end?.type === 'place' && [-30, 30].map((y) => <circle key={y} cx={-30} cy={y} r={2.4} fill={paint?.edge} />)}
      <g className={s.turn}>
        {!street && <rect x={-23} y={-21} width={46} height={42} rx={3} className={s.hole} />}
        <g className={s.plug} data-in={inside || undefined}>
          {[s.stubEdge, s.stub].map((x) => <path key={x} d={`M0 -46V${street ? -22 : -18}`} className={x} />)}
          {!street && PLUGS[plug]}
        </g>
      </g>
      {street && <g className={s.globe} transform="translate(-14 -14)" style={{ color: WALL.quiet }}><Globe size={28} strokeWidth={1.7} /></g>}
    </svg>
  );
}

const boot = <path d="M-8.5 -30h17v17h-17z" className={s.boot} />;
const NETWORK = (
  <>
    {boot}
    <path d="M-15 -16h30v33a2.6 2.6 0 0 1-2.6 2.6h-24.8a2.6 2.6 0 0 1-2.6-2.6z" className={s.clear} />
    <path d="M-6 -19H6V6H-6z" className={s.clip} />
    {Array.from({ length: 8 }, (_, i) => <path key={i} d={`M${-10.5 + i * 3} 9.2v8`} className={s.contact} />)}
  </>
);
const fibre = (color: string) => (
  <>
    <path d="M-10 -30h20v12h-20z" className={s.boot} />
    {[-7.5, 7.5].map((x) => (
      <g key={x} transform={`translate(${x} 0)`}>
        <path d="M-5.8 -19h11.6V10H-5.8z" style={{ fill: color }} className={s.body} />
        <path d="M-2.6 10h5.2v9h-5.2z" className={s.tip} />
        <path d="M-2.4 -13h4.8V2h-4.8z" className={s.lever} />
      </g>
    ))}
  </>
);
const METAL = (
  <>
    <path d="M-9 -31h18v14H-9z" className={s.boot} />
    <path d="M-15 -18h30V20h-30z" className={s.metal} />
    <path d="M-15 -8h30M-9.5 -2v16M0 -2v16M9.5 -2v16" className={s.press} />
  </>
);
const ROUND = (
  <>
    <path d="M-7 -30H7v14H-7z" className={s.boot} />
    <path d="M-12.5 -17h25V7h-25z" className={s.metal} />
    <path d="M-12.5 -11h25M-12.5 -5h25M-12.5 1h25M-6 -17V7M6 -17V7" className={s.press} />
    <path d="M0 7v12" className={s.pin} />
  </>
);
const POWER = (
  <>
    <path d="M-7.5 -31h15v14h-15zM-7.5 -26.5h15M-7.5 -22h15" className={s.rubber} />
    <path d="M-12 -18h24l5 6V19h-34V-12z" className={s.rubber} />
    {[-9, 0, 9].map((x) => <path key={x} d={`M${x} 8v11`} className={s.slot} />)}
  </>
);
/** One plug on its own, 40 by 50 with the tip pointing down. Takes the lead's colour from --c and --edge. */
export const Plug = ({ kind }: { kind: KnownKind }) => PLUGS[kind];
// Single-mode connectors are blue and multi-mode ones are beige, whatever colour the lead is.
const PLUGS: Record<KnownKind, ReactNode> = {
  cat5e: NETWORK, cat6: NETWORK, cat6a: NETWORK, cat7: NETWORK, cat8: NETWORK, phone: NETWORK, console: NETWORK, other: NETWORK,
  'fiber-single': fibre('#2563c9'), 'fiber-multi': fibre('#d9d2c0'), dac: METAL, coax: ROUND, power: POWER,
};
