// The drawing on the bench. It is the editor: groups of ports are picked up and pulled along it, by mouse, finger or arrow keys.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { DEVICE_KINDS } from '../../../shared/words.ts';
import { boxesOf, type Jack } from '../../draw/Face.tsx';
import s from './bench.module.css';
import { BigFace } from './BigFace.tsx';
import { callIt } from './checks.ts';
import { leftToRight, place } from './draft.ts';
import { drawn, type Drawn, type Strip } from './folds.ts';
import { mm } from './glance.ts';
import { reach, settleAt, spans, type Snapped, type Span } from './layout.ts';
import { Ruler } from './Ruler.tsx';
import type { Bench } from './useBench.ts';
import { useRoom } from './useRoom.ts';

const HEAD = 24; // the ruler, in pixels
const PLAIN: Jack = { plug: null, light: null };
const upper = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** `onOpen` is a press on a group rather than a pull: show its settings. `byKey` when it came from the keyboard, which then belongs there. */
export function Board({ bench, onOpen }: { bench: Bench; onOpen: (id: string, byKey: boolean) => void }) {
  const { shown: t, side, picked } = bench;
  const [ref, width] = useRoom<HTMLDivElement>();
  const tall = useTall();
  const [snap, setSnap] = useState<Snapped | null>(null);
  const all = useMemo(() => spans(t, side), [t, side]);
  const upright = width > 700;
  const room = width - (upright ? 72 : 0);
  // It stays on screen on anything bigger than a phone, so there it is kept whole and low, even when that makes the names small.
  // Where it folds on a phone depends on where the ports are, so the folds hold still while a group is being pulled.
  const still = useRef<Drawn | null>(null);
  const how = still.current ?? (width ? drawn(t, boxesOf(t, side), room, upright ? { tallest: tall, least: 0 } : {}) : null);
  const held = all.find((x) => x.g.id === picked) ?? null;
  const wrong = new Set(bench.problems.filter((p) => p.group && !p.stops).map((p) => p.group));

  const onKey = (e: KeyboardEvent, { g, from }: Span) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bench.pick(g.id); onOpen(g.id, true); return; }
    const { least, most } = reach(t, g);
    const by = e.shiftKey ? 10 : 1;
    const to = { ArrowLeft: Math.round(from) - by, ArrowDown: Math.round(from) - by, ArrowRight: Math.round(from) + by, ArrowUp: Math.round(from) + by, Home: least, End: most }[e.key];
    if (to === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    bench.pick(g.id);
    bench.change((now) => leftToRight(place(now, g.id, Math.min(Math.max(to, least), most)), side), `nudge ${g.id}`);
    // On a folded face a group can carry on into the next strip, where it has another handle.
    requestAnimationFrame(() => { if (!document.activeElement?.matches(`[data-handle="${g.id}"]`)) ref.current?.querySelector<SVGElement>(`[data-handle="${g.id}"][tabindex="0"]`)?.focus({ preventScroll: true }); });
  };
  return (
    <div ref={ref} className={s.board}>
      {how && (
        <BigFace t={t} side={side} how={how} head={HEAD} jack={() => PLAIN}
          label={`${side === 'front' ? 'Front' : 'Back'} of the ${DEVICE_KINDS[t.kind].one.toLowerCase()} on the bench. ${all.length ? 'Move a group of ports with the arrow keys. Enter opens its settings.' : 'No ports on this side.'}`}
          over={(strip) => {
            const y = strip.top - 0.6;
            return (
              <>
                <Ruler from={strip.from} to={strip.to} y={y} scale={how.scale} mark={held} />
                {held && <Drops strip={strip} held={held} y={y} height={t.height} scale={how.scale} middle={snap?.by === 'middle'} />}
                {upright && how.strips.length === 1 && <Tall x={t.width + 18 / how.scale} height={t.height} scale={how.scale} />}
                {all.map((x) => <Handle key={x.g.id} span={x} strip={strip} height={t.height} scale={how.scale} reach={reach(t, x.g)} on={picked === x.g.id} wrong={wrong.has(x.g.id)}
                  onPick={() => bench.pick(x.g.id)} onOpen={() => onOpen(x.g.id, false)} onKey={(e) => onKey(e, x)}
                  onPull={(to, what) => { still.current ??= how; const at = settleAt(t, x.g, to); setSnap(at); bench.change((now) => place(now, x.g.id, at.x), what); }}
                  onDrop={(what) => { still.current = null; setSnap(null); bench.change((now) => leftToRight(now, side), what); }} />)}
              </>
            );
          }} />
      )}
    </div>
  );
}

/** Two hairlines from the rule down to the edges of the group in hand, and one through the middle of the case when it has found it. */
function Drops({ strip, held, y, height, scale, middle }: { strip: Strip; held: Span; y: number; height: number; scale: number; middle: boolean }) {
  const centre = (held.from + held.to) / 2;
  return (
    <g className={s.drops} strokeWidth={1 / scale} aria-hidden="true">
      {[held.from, held.to].filter((x) => x >= strip.from && x <= strip.to).map((x) => <path key={x} d={`M${x} ${y}V0`} />)}
      {middle && <path d={`M${centre} ${y}V${height}`} strokeDasharray={`${4 / scale} ${3 / scale}`} />}
    </g>
  );
}

/** How high it is, written beside it the way it is on a drawing. */
function Tall({ x, height, scale }: { x: number; height: number; scale: number }) {
  const px = 1 / scale;
  const gap = 10 * px;
  const middle = height / 2;
  const lines = height > 3.4 * gap ? `M${x} 0V${middle - gap}M${x} ${middle + gap}V${height}` : '';
  return (
    <g className={s.ruler} aria-hidden="true">
      <path d={`M${x - 4.5 * px} 0h${9 * px}M${x - 4.5 * px} ${height}h${9 * px}${lines}`} strokeWidth={px} />
      <text x={x - 4.5 * px} y={middle + 4 * px} fontSize={13 * px}>{mm(height)} mm</text>
    </g>
  );
}

type HandleProps = {
  span: Span; strip: Strip; height: number; scale: number; reach: { least: number; most: number }; on: boolean; wrong: boolean;
  onPick: () => void; onOpen: () => void; onKey: (e: KeyboardEvent) => void; onPull: (x: number, what: string) => void; onDrop: (what: string) => void;
};
let pulls = 0;
/** What a group is picked up by: the whole of it. */
function Handle({ span: { g, from, to }, strip, height, scale, reach: { least, most }, on, wrong, onPick, onOpen, onKey, onPull, onDrop }: HandleProps) {
  const pull = useRef<{ pointer: number; px: number; from: number; what: string; moving: boolean } | null>(null);
  if (to < strip.from || from > strip.to) return null;
  const first = from >= strip.from - 0.01;
  const start = (e: PointerEvent<SVGGElement>) => {
    if (e.button !== 0 || pull.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pull.current = { pointer: e.pointerId, px: e.clientX, from, what: `pull ${++pulls}`, moving: false };
    if (e.pointerType === 'mouse') onPick(); // a finger may only be scrolling past
  };
  const move = (e: PointerEvent) => {
    const p = pull.current;
    if (!p || p.pointer !== e.pointerId) return;
    const by = e.clientX - p.px;
    if (!p.moving) { if (Math.abs(by) < 4) return; p.moving = true; onPick(); }
    onPull(p.from + by / scale, p.what);
  };
  const stop = (e: PointerEvent, letGo: boolean) => {
    const p = pull.current;
    if (!p || p.pointer !== e.pointerId) return;
    pull.current = null;
    if (p.moving) onDrop(p.what); else if (letGo) { onPick(); onOpen(); }
  };
  // A single small socket is thinner than a fingertip, so what can be caught reaches a little past what is outlined.
  const spare = Math.min(Math.max(20 / scale - (to - from) / 2, 1.6), 5.5);
  return (
    <g className={s.handle} data-handle={g.id} data-on={on || undefined} data-wrong={wrong || undefined} onPointerDown={start} onPointerMove={move} onPointerUp={(e) => stop(e, true)} onPointerCancel={(e) => stop(e, false)}
      {...(first ? { role: 'slider', tabIndex: 0, 'aria-label': upper(callIt(g)), 'aria-valuemin': least, 'aria-valuemax': most, 'aria-valuenow': Math.round(from), 'aria-valuetext': `${Math.round(from)} mm from the left edge`, onKeyDown: onKey } : { 'aria-hidden': true })}>
      <rect x={from - spare} y={0} width={to - from + 2 * spare} height={height} />
      {/* A dark line under the bright one, so it shows on pale paint as well as on black. */}
      {[4, 2].map((px) => <rect key={px} x={from - 1.6} y={0.8} width={to - from + 3.2} height={height - 1.6} rx={1.8} strokeWidth={px / scale} data-line={px === 2 ? 'bright' : 'dark'} />)}
    </g>
  );
}

/** How tall the drawing may be and still leave room to work under it, since it stays on screen. */
function useTall(): number {
  const read = () => Math.round(Math.min(Math.max(innerHeight * 0.27, 120), 260));
  const [tall, setTall] = useState(read);
  useEffect(() => { const again = () => setTall(read()); addEventListener('resize', again); return () => removeEventListener('resize', again); }, []);
  return tall;
}
