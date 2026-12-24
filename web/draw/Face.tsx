// A flat picture of one piece of equipment, drawn in millimetres from the same port positions and the same layout the 3D rack uses.
import { memo, useMemo } from 'react';
import { faceplate, type PortBox } from '../../shared/faceplate.ts';
import type { Light } from '../../shared/light.ts';
import type { DeviceKind, Template } from '../../shared/schema.ts';
import { readAloud } from './aloud.ts';
import s from './draw.module.css';
import { hasLight, tall, wide, type Face as Laid, type Rect } from './faces.ts';
import { FINISH } from './finish.ts';
import { boxesOf, layFlat, type Side } from './flat.ts';
import { measure, nameBox } from './print.ts';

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
  side?: Side;
  jack?: (portId: string) => Jack;
  /** On label tape, wherever on the front it can be largest. */
  name?: string;
  /** What it is used as, when that isn't what it was made for. */
  kind?: DeviceKind;
  /** The small lamp that says it is up. */
  lamp?: Light;
  onPort?: (portId: string) => void;
};

/** For use inside a larger drawing. `DeviceFace` below is the stand-alone picture. */
export const Face = memo(function Face({ template: t, side = 'front', jack = () => EMPTY, name = '', kind = t.kind, lamp = 'off', onPort }: FaceProps) {
  const { ear } = faceplate(t);
  const paint = FINISH[t.finish];
  const boxes = boxesOf(t, side);
  const { width: w, height: h } = t;
  const tidy = t.kind === 'cable-manager';
  const laid = useMemo(() => layFlat(t, side, { name, kind }), [t, side, name, kind]);
  return (
    <g>
      {t.kind === 'shelf'
        ? <path d={`M0.400 0.400h${ear}v${h - 5}h${w - 2 * ear - 0.8}v${5 - h}h${ear}v${h - 0.8}H0.400z`} fill={paint.body} stroke={paint.edge} strokeWidth={0.8} />
        : <rect x={0.4} y={0.4} width={w - 0.8} height={h - 0.8} rx={t.form === 'rack' ? 1.2 : Math.min(6, h * 0.14)} fill={paint.body} stroke={paint.edge} strokeWidth={0.8} />}
      {ear > 0 && t.kind !== 'shelf' && [ear, w - ear].map((x) => <path key={x} d={`M${x} 1v${h - 2}`} stroke={paint.edge} strokeWidth={0.5} />)}
      {ear > 0 && [ear / 2, w - ear / 2].flatMap((x) => (h > 60 ? [9, h - 9] : [h / 2]).map((y) => <rect key={`${x}/${y}`} x={x - 3} y={y - 1.8} width={6} height={3.6} rx={1.8} fill={paint.edge} />))}
      {tidy && Array.from({ length: 5 }, (_, i) => <rect key={i} x={w * (0.14 + i * 0.18) - 7} y={h * 0.16} width={14} height={h * 0.68} rx={4} fill="none" stroke={paint.quiet} strokeWidth={1.6} />)}
      {laid && <Fittings laid={laid} t={t} lamp={lamp} />}
      {boxes.map((b) => <JackBox key={b.id} b={b} j={jack(b.id)} ink={paint.quiet} onPort={onPort} />)}
    </g>
  );
});

/** What is on a face besides its sockets: its name, the maker's name, drive trays, a screen and vents. */
function Fittings({ laid, t, lamp }: { laid: Laid; t: Template; lamp: Light }) {
  const paint = FINISH[t.finish];
  /** From the middle of the bottom edge with y going up, to the top-left corner with y going down. */
  const at = (r: Rect) => ({ x: r.x0 + t.width / 2, y: t.height - r.y1, width: wide(r), height: tall(r) });
  return (
    <>
      {laid.vents.map(({ rect, pattern }, i) => <path key={i} {...holes(at(rect), pattern)} stroke={paint.edge} strokeLinecap="round" fill="none" />)}
      {laid.bays.map((b, i) => <Tray key={i} {...at(b)} paint={paint} />)}
      {laid.screen && <rect {...at(laid.screen)} rx={1.6} className={s.screen} />}
      {laid.words.map(({ text, style, size, x, y }) => (
        <text key={style} x={x + t.width / 2} y={t.height - y + size * 0.36} className={style === 'maker' ? s.maker : s.model} fill={style === 'maker' ? paint.ink : paint.quiet} fontSize={size} textLength={measure(text, style) * size} lengthAdjust="spacingAndGlyphs">{text}</text>
      ))}
      {laid.tape && <Tape {...at(laid.tape.rect)} lines={laid.tape.lines} size={laid.tape.size} />}
      {laid.lamp && <rect x={laid.lamp.x + t.width / 2 - 1.2} y={t.height - laid.lamp.y - 1.2} width={2.4} height={2.4} rx={0.6} className={s.led} data-light={lamp} />}
    </>
  );
}

type Box = { x: number; y: number; width: number; height: number };

/** Rows of slots or round holes, in one line each. */
function holes({ x, y, width, height }: Box, pattern: Laid['vents'][number]['pattern']) {
  const slots = pattern === 'slots';
  const [across, down, long] = slots ? [34, 5.4, 25] : [4, 3.5, 0];
  const [cols, rows] = [Math.floor(width / across), Math.floor(height / down)];
  const [left, top] = [x + (width - cols * across) / 2, y + (height - rows * down) / 2];
  const from = (i: number): number => left + (across - long) / 2 + (slots || i % 2 ? 0 : -across / 4);
  return {
    d: Array.from({ length: rows }, (_, i) => `M${from(i).toFixed(2)} ${(top + (i + 0.5) * down).toFixed(2)}h${(cols * across - (across - long)).toFixed(2)}`).join(''),
    strokeWidth: slots ? 1.9 : 2, strokeDasharray: `${long} ${across - long}`,
  };
}

/** One drive tray: the latch it is pulled out by, and holes for air. */
function Tray({ x, y, width, height, paint }: Box & { paint: (typeof FINISH)['black'] }) {
  const upright = height > width;
  const latch = upright ? { x: x + 4, y: y + height - 13, width: width - 8, height: 8 } : { x: x + 3.4, y: y + 3.4, width: 7, height: height - 6.8 };
  const grille = upright ? { x: x + 3, y: y + 4, width: width - 6, height: height - 21 } : { x: x + 13, y: y + 2.4, width: width - 14.6, height: height - 4.8 };
  return (
    <g>
      <rect {...{ x, y, width, height }} rx={1.2} fill={paint.quiet} fillOpacity={0.1} stroke={paint.quiet} strokeOpacity={0.55} strokeWidth={0.6} />
      <path {...holes(grille, 'mesh')} stroke={paint.edge} strokeLinecap="round" fill="none" />
      <rect {...latch} rx={0.8} fill={paint.quiet} fillOpacity={0.5} />
    </g>
  );
}

/** A strip of label tape. */
function Tape({ x, y, width, height, lines, size }: Box & { lines: string[]; size: number }) {
  return (
    <g>
      <rect {...{ x, y, width, height }} rx={0.8} className={s.tape} />
      {lines.map((text, i) => <text key={i} x={x + width / 2} y={y + height / 2 + (i - (lines.length - 1) / 2) * size * 1.12 + size * 0.36} className={s.tapeText} fontSize={size} textLength={measure(text, 'tape') * size} lengthAdjust="spacingAndGlyphs">{text}</text>)}
    </g>
  );
}

const JackBox = memo(function JackBox({ b, j, ink, onPort }: { b: PortBox; j: Jack; ink: string; onPort?: (id: string) => void }) {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const above = b.labelAt === 'above';
  const name = nameBox(b);
  /** Its name is part of what can be pressed, but never the socket next to it. */
  const reach = Math.min(6.8, b.room);
  const copper = b.kind === 'rj45' || b.kind === 'console' || b.kind === 'rj11';
  const power = b.kind === 'outlet' || b.kind === 'inlet';
  const round = b.kind === 'coax' || b.kind === 'dc';
  const light = hasLight(b.kind) ? j.light : null;
  return (
    <g className={s.jack} data-state={j.state ?? undefined}>
      {round ? <circle cx={cx} cy={cy} r={b.h / 2} className={s.hole} /> : <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={power ? 3 : 0.9} className={s.hole} />}
      {copper && <rect x={cx - b.w * 0.17} y={b.flip ? b.y - 0.1 : b.y + b.h - 1.5} width={b.w * 0.34} height={1.6} className={s.notch} />}
      {b.kind === 'dc' && !j.plug && <circle cx={cx} cy={cy} r={b.h * 0.13} className={s.notch} />}
      {b.kind === 'fiber' && !j.plug && [-1, 1].map((d) => <circle key={d} cx={cx + d * b.w * 0.22} cy={cy} r={1.5} className={s.notch} />)}
      {power && !j.plug && [-1, 1].map((d) => <path key={d} d={`M${cx + d * 4.6} ${cy - 3.6}v5.400M${cx} ${cy + 3}v3.800`} className={s.slot} />)}
      {j.plug && (round ? <circle cx={cx} cy={cy} r={b.h * 0.34} fill={j.plug} className={s.plug} /> : <rect x={b.x + b.w * 0.13} y={b.y + b.h * 0.15} width={b.w * 0.74} height={b.h * 0.7} rx={1} fill={j.plug} className={s.plug} />)}
      {light && <rect x={b.x + b.w - 3.4} y={above ? b.y - 2.2 : b.y + b.h + 0.7} width={3.4} height={1.5} rx={0.4} className={s.led} data-light={light} />}
      {name && (
        <text x={light && b.label.length < 4 ? b.x + (b.w - 3.4) / 2 : cx} y={name.base} className={s.number} fontSize={name.size} fill={ink} textLength={name.length} lengthAdjust="spacingAndGlyphs">{b.label}</text>
      )}
      <rect x={b.x - 0.45} y={b.y - (above ? reach : 0.8)} width={b.w + 0.9} height={b.h + reach + 0.8} rx={1.4} className={s.hit} data-port={b.id} onClick={onPort && ((e) => { e.stopPropagation(); onPort(b.id); })} data-click={onPort ? true : undefined} />
    </g>
  );
});

/** One piece of equipment on its own, as in the library or at the top of the side panel. */
export function DeviceFace({ label, className, ...face }: FaceProps & { /** Read aloud. Empty where the words beside it say the same. */ label: string; className?: string }) {
  const { width, height } = face.template;
  return <svg viewBox={`-1 -1 ${width + 2} ${height + 2}`} className={className} {...readAloud(label)}><Face {...face} /></svg>;
}
