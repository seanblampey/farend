// A flat picture of one piece of equipment, drawn in millimetres from the same port positions the 3D rack uses.
import { memo } from 'react';
import { faceplate, type PortBox } from '../../shared/faceplate.ts';
import type { Light } from '../../shared/light.ts';
import type { Template } from '../../shared/schema.ts';
import s from './draw.module.css';
import { FINISH } from './finish.ts';
import { nameSize } from './print.ts';

/** What to show in one jack. */
export type Jack = {
  /** The jacket colour of what is plugged in, or null when it is empty. */
  plug: string | null;
  /** null draws no light at all, as on a patch panel. */
  light: Light | null;
  state?: 'followed' | 'selected' | 'dim' | null;
};
const EMPTY: Jack = { plug: null, light: null };

type FaceProps = {
  template: Template;
  side?: 'front' | 'rear';
  jack?: (portId: string) => Jack;
  /** Printed on a label on the front when there is room. */
  name?: string;
  onPort?: (portId: string) => void;
};

/** The ports on one side. A patch panel seen from behind shows the same jacks the other way round. */
export function boxesOf(t: Template, side: 'front' | 'rear'): PortBox[] {
  const f = faceplate(t);
  if (side === 'front') return f.front;
  return t.kind === 'patch-panel' && !f.rear.length ? f.front.map((b) => ({ ...b, x: t.width - b.x - b.w })) : f.rear;
}

/** For use inside a larger drawing. `DeviceFace` below is the stand-alone picture. */
export const Face = memo(function Face({ template: t, side = 'front', jack = () => EMPTY, name, onPort }: FaceProps) {
  const f = faceplate(t);
  const paint = FINISH[t.finish];
  const boxes = boxesOf(t, side);
  const { width: w, height: h } = t;
  const tidy = t.kind === 'cable-manager';
  const plate = side === 'front' && f.plate.w > 34 && !tidy && t.kind !== 'shelf' && t.kind !== 'blank' ? f.plate : null;
  return (
    <g>
      {t.kind === 'shelf'
        ? <path d={`M0.400 0.400h${f.ear}v${h - 5}h${w - 2 * f.ear - 0.8}v${5 - h}h${f.ear}v${h - 0.8}H0.400z`} fill={paint.body} stroke={paint.edge} strokeWidth={0.8} />
        : <rect x={0.4} y={0.4} width={w - 0.8} height={h - 0.8} rx={t.form === 'rack' ? 1.2 : Math.min(6, h * 0.14)} fill={paint.body} stroke={paint.edge} strokeWidth={0.8} />}
      {f.ear > 0 && t.kind !== 'shelf' && [f.ear, w - f.ear].map((x) => <path key={x} d={`M${x} 1v${h - 2}`} stroke={paint.edge} strokeWidth={0.5} />)}
      {f.ear > 0 && [f.ear / 2, w - f.ear / 2].flatMap((x) => (h > 60 ? [9, h - 9] : [h / 2]).map((y) => <rect key={`${x}/${y}`} x={x - 3} y={y - 1.8} width={6} height={3.6} rx={1.8} fill={paint.edge} />))}
      {tidy && Array.from({ length: 5 }, (_, i) => <rect key={i} x={w * (0.14 + i * 0.18) - 7} y={h * 0.16} width={14} height={h * 0.68} rx={4} fill="none" stroke={paint.quiet} strokeWidth={1.6} />)}
      {side === 'front' && (t.kind === 'storage' || t.kind === 'server') && !f.front.length && <Bays w={w} h={h} ear={f.ear} paint={paint} wide={t.kind === 'storage'} />}
      {plate && (
        <g>
          {name && <Label x={plate.x} y={h / 2 - 6.4} max={plate.w} text={name} />}
          <text x={plate.x + 0.6} y={h / 2 + (name ? 8.6 : 1.6)} className={s.model} fill={paint.quiet} textLength={fit(t.model, 4.6, plate.w)} lengthAdjust="spacingAndGlyphs">{t.model}</text>
        </g>
      )}
      {boxes.map((b) => <JackBox key={b.id} b={b} j={jack(b.id)} ink={paint.quiet} onPort={onPort} />)}
    </g>
  );
});

const fit = (text: string, size: number, room: number): number | undefined => (text.length * size * 0.48 > room ? room : undefined);

/** A strip of label tape. */
export function Label({ x, y, max, text, size = 6 }: { x: number; y: number; max: number; text: string; size?: number }) {
  const w = Math.min(max, text.length * size * 0.5 + 5);
  return (
    <g>
      <rect x={x} y={y - size * 0.2} width={w} height={size * 1.6} rx={0.8} className={s.tape} />
      <text x={x + 2.4} y={y + size * 0.96} className={s.tapeText} fontSize={size} textLength={text.length * size * 0.5 > max - 5 ? max - 5 : undefined} lengthAdjust="spacingAndGlyphs">{text}</text>
    </g>
  );
}

function Bays({ w, h, ear, paint, wide }: { w: number; h: number; ear: number; paint: (typeof FINISH)['black']; wide: boolean }) {
  const cols = wide ? 4 : 8;
  const rows = Math.max(1, Math.round(h / 44));
  const left = ear + 78;
  const cw = (w - ear - 8 - left) / cols;
  const rh = (h - 8) / rows;
  return <>{Array.from({ length: cols * rows }, (_, i) => <rect key={i} x={left + (i % cols) * cw + 1.2} y={4 + Math.floor(i / cols) * rh + 1.2} width={cw - 2.4} height={rh - 2.4} rx={1} fill="none" stroke={paint.quiet} strokeOpacity={0.5} strokeWidth={0.7} />)}</>;
}

const JackBox = memo(function JackBox({ b, j, ink, onPort }: { b: PortBox; j: Jack; ink: string; onPort?: (id: string) => void }) {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const above = b.labelAt === 'above';
  const size = nameSize(b);
  /** Its name is part of what can be pressed, but never the socket next to it. */
  const reach = Math.min(6.8, b.room);
  const copper = b.kind === 'rj45' || b.kind === 'console' || b.kind === 'rj11';
  const power = b.kind === 'outlet' || b.kind === 'inlet';
  const round = b.kind === 'coax' || b.kind === 'dc';
  return (
    <g className={s.jack} data-state={j.state ?? undefined}>
      {round ? <circle cx={cx} cy={cy} r={b.h / 2} className={s.hole} /> : <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={power ? 3 : 0.9} className={s.hole} />}
      {copper && <rect x={cx - b.w * 0.17} y={b.flip ? b.y - 0.1 : b.y + b.h - 1.5} width={b.w * 0.34} height={1.6} className={s.notch} />}
      {b.kind === 'dc' && !j.plug && <circle cx={cx} cy={cy} r={b.h * 0.13} className={s.notch} />}
      {b.kind === 'fiber' && !j.plug && [-1, 1].map((d) => <circle key={d} cx={cx + d * b.w * 0.22} cy={cy} r={1.5} className={s.notch} />)}
      {power && !j.plug && [-1, 1].map((d) => <path key={d} d={`M${cx + d * 4.6} ${cy - 3.6}v5.400M${cx} ${cy + 3}v3.800`} className={s.slot} />)}
      {j.plug && (round ? <circle cx={cx} cy={cy} r={b.h * 0.34} fill={j.plug} className={s.plug} /> : <rect x={b.x + b.w * 0.13} y={b.y + b.h * 0.15} width={b.w * 0.74} height={b.h * 0.7} rx={1} fill={j.plug} className={s.plug} />)}
      {j.light && <rect x={b.x + b.w - 3.4} y={above ? b.y - 2.2 : b.y + b.h + 0.7} width={3.4} height={1.5} rx={0.4} className={s.led} data-light={j.light} />}
      {size > 0 && (
        <text x={j.light && b.label.length < 4 ? b.x + (b.w - 3.4) / 2 : cx} y={above ? b.y - 2.6 : b.y + b.h + size + 1.4} className={s.number} fontSize={size} fill={ink} textLength={b.label.length > 3 ? Math.min(b.w - 0.6, b.label.length * size * 0.5) : undefined} lengthAdjust="spacingAndGlyphs">{b.label}</text>
      )}
      <rect x={b.x - 0.45} y={b.y - (above ? reach : 0.8)} width={b.w + 0.9} height={b.h + reach + 0.8} rx={1.4} className={s.hit} data-port={b.id} onClick={onPort && ((e) => { e.stopPropagation(); onPort(b.id); })} data-click={onPort ? true : undefined} />
    </g>
  );
});

/** One piece of equipment on its own, as in the library or at the top of the side panel. */
export function DeviceFace({ label, className, ...face }: FaceProps & { /** Read aloud. */ label: string; className?: string }) {
  const { width, height } = face.template;
  return <svg viewBox={`-1 -1 ${width + 2} ${height + 2}`} className={className} role="img" aria-label={label}><Face {...face} /></svg>;
}
