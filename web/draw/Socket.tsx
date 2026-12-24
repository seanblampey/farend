// One socket seen from the front, small enough to go beside its name: what kind it is, what is plugged in, and its light.
import type { Light } from '../../shared/light.ts';
import type { PortKind } from '../../shared/schema.ts';
import { hasLight } from './faces.ts';
import s from './socket.module.css';

/** Easy to tell apart at this size, rather than exactly in proportion. */
const SIZE: Record<PortKind, [w: number, h: number]> = {
  rj45: [20, 14.5], console: [20, 14.5], rj11: [15, 13.5], sfp: [18, 11.5], qsfp: [20, 9], fiber: [20, 12],
  coax: [14.5, 14.5], dc: [11, 11], usb: [18, 7.5], outlet: [20, 14.5], inlet: [20, 14.5],
};
const X = 11;
const Y = 8.25;

type SocketProps = {
  kind: PortKind;
  /** The colour of what is plugged in, or null when it is empty. */
  plug?: string | null;
  /** null keeps the space under it, so it lines up with others that have a light. Some kinds never have one. */
  light?: Light | null;
};

export function Socket({ kind, plug = null, light }: SocketProps) {
  const [w, h] = SIZE[kind];
  const [x, y] = [X - w / 2, Y - h / 2];
  const round = kind === 'coax' || kind === 'dc';
  const high = light === undefined ? 16.5 : 20;
  return (
    <svg viewBox={`0 0 22 ${high}`} width={22} height={high} className={s.socket} data-socket={kind} aria-hidden="true">
      {round ? <circle cx={X} cy={Y} r={w / 2} className={s.hole} /> : kind === 'inlet' ? <path d={`M${x} ${y + 5}l4.500-5h${w - 9}l4.500 5v${h - 7}a2 2 0 0 1-2 2h${4 - w}a2 2 0 0 1-2-2z`} className={s.hole} /> : <rect {...{ x, y, width: w, height: h }} rx={kind === 'outlet' ? 3.5 : 2} className={s.hole} />}
      {plug ? <Plug kind={kind} color={plug} w={w} h={h} /> : <Inside kind={kind} w={w} h={h} />}
      {(kind === 'rj45' || kind === 'console' || kind === 'rj11') && <path d={`M${X - w * 0.175} ${y + 0.5}h${w * 0.35}v2h${-w * 0.35}z`} className={s.notch} />}
      {light && hasLight(kind) && <rect x={15} y={17} width={6} height={3} rx={0.8} className={s.led} data-light={light} />}
    </svg>
  );
}

type Part = { kind: PortKind; w: number; h: number };

function Plug({ kind, color, w, h }: Part & { color: string }) {
  if (kind === 'coax' || kind === 'dc') return <circle cx={X} cy={Y} r={w * 0.32} fill={color} className={s.plug} />;
  if (kind === 'fiber') return <>{[-1, 1].map((d) => <circle key={d} cx={X + d * 4.6} cy={Y} r={3.2} fill={color} className={s.plug} />)}</>;
  const low = kind === 'rj45' || kind === 'console' || kind === 'rj11' ? 0.5 : 0; // clear of the notch
  return <rect x={X - w * 0.35} y={Y - h * 0.31 + low} width={w * 0.7} height={h * 0.62} rx={1.2} fill={color} className={s.plug} />;
}

/** What tells an empty one from the others. */
function Inside({ kind, w, h }: Part) {
  if (kind === 'coax' || kind === 'dc') return <circle cx={X} cy={Y} r={kind === 'dc' ? 1.6 : 1.8} className={s.inside} />;
  if (kind === 'fiber') return <>{[-1, 1].map((d) => <circle key={d} cx={X + d * 4.6} cy={Y} r={2.3} className={s.inside} />)}</>;
  if (kind === 'outlet' || kind === 'inlet') return <path d={`M${X - 4} ${Y - 2.4}v3.600M${X + 4} ${Y - 2.4}v3.600M${X} ${Y + 1.6}v3`} className={s.line} />;
  if (kind === 'usb') return <path d={`M${X - w / 2 + 3} ${Y}h${w - 6}`} className={s.line} />;
  if (kind === 'sfp' || kind === 'qsfp') return <path d={`M${X - w / 2 + 2.8} ${Y + h / 2 - 2.6}h${w - 5.6}`} className={s.line} />;
  return null;
}
