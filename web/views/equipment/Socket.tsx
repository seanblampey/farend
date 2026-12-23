// What each kind of socket looks like from the front, drawn small to go beside its name.
import { PORT_SIZE } from '../../../shared/faceplate.ts';
import type { PortKind } from '../../../shared/schema.ts';
import s from './big.module.css';

export function Socket({ kind }: { kind: PortKind }) {
  const { w, h } = PORT_SIZE[kind];
  const [cx, cy] = [w / 2, h / 2];
  const power = kind === 'outlet' || kind === 'inlet';
  const wide = power ? 24 : kind === 'dc' ? 15 : 21;
  return (
    <svg width={wide} height={(wide * (h + 1)) / (w + 1)} viewBox={`-0.5 -0.5 ${w + 1} ${h + 1}`} className={s.socket} aria-hidden="true">
      {kind === 'coax' || kind === 'dc' ? <circle cx={cx} cy={cy} r={h / 2} /> : <rect width={w} height={h} rx={power ? 3 : 1} />}
      {(kind === 'rj45' || kind === 'console' || kind === 'rj11') && <path d={`M${cx - w * 0.17} ${h}v-1.8h${w * 0.34}v1.8z`} data-inside />}
      {(kind === 'sfp' || kind === 'qsfp') && <path d={`M1.8 ${h - 2.4}h${w - 3.6}`} data-line />}
      {kind === 'usb' && <path d={`M2 ${cy}h${w - 4}`} data-line />}
      {kind === 'fiber' && [-1, 1].map((d) => <circle key={d} cx={cx + d * w * 0.22} cy={cy} r={1.7} data-inside />)}
      {(kind === 'coax' || kind === 'dc') && <circle cx={cx} cy={cy} r={1.4} data-inside />}
      {power && <path d={`M${cx - 4.6} ${cy - 3.6}v5M${cx + 4.6} ${cy - 3.6}v5M${cx} ${cy + 2.6}v4`} data-line />}
    </svg>
  );
}
