// One yellow cable runs down the whole page. Its plug keeps pace with the reader and goes into the jack at the end.
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { useReducedMotion } from '../../app/theme.ts';
import { atDepth, cablePath, type CablePath } from './cable-path.ts';
import s from './cable.module.css';
import { between, smooth, useOnScroll } from './scroll.ts';

const PRINT = 520; // px between one lot of printing and the next, called a metre

/** Runs through every `[data-cable]` element inside `within`, in order. */
export function CableLine({ within, onPlugged }: { within: RefObject<HTMLElement | null>; onPlugged: (yes: boolean) => void }) {
  const [path, setPath] = useState<CablePath>(() => cablePath([]));
  const [size, setSize] = useState({ w: 0, h: 0 });
  const still = useReducedMotion();
  const jacket = useRef<SVGPathElement>(null);
  const edge = useRef<SVGPathElement>(null);
  const plug = useRef<SVGGElement>(null);
  const shown = useRef<SVGRectElement>(null);
  const goal = useRef(0);
  const now = useRef(0);
  const frame = useRef(0);
  const told = useRef(false);
  const id = useId();

  // Not a layout effect: the page around this isn't attached yet when those run.
  useEffect(() => {
    const el = within.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const points = [...el.querySelectorAll('[data-cable]')].map((x) => { const b = x.getBoundingClientRect(); return { x: b.left + b.width / 2 - box.left, y: b.top + b.height / 2 - box.top }; });
      setSize({ w: box.width, h: box.height });
      setPath(cablePath(points));
    };
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, [within]);

  const draw = () => {
    const p = atDepth(path, now.current);
    const off = String(path.length - p.at);
    jacket.current?.setAttribute('stroke-dashoffset', off);
    edge.current?.setAttribute('stroke-dashoffset', off);
    shown.current?.setAttribute('height', String(Math.max(0, p.y)));
    plug.current?.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${p.angle - 90})`);
    const inside = path.length > 0 && p.at >= path.length - 1;
    if (inside !== told.current) { told.current = inside; onPlugged(inside); }
  };
  const glide = () => {
    const gap = goal.current - now.current;
    const near = Math.abs(gap) < 0.6 || still;
    now.current = near ? goal.current : now.current + gap * 0.16;
    draw();
    frame.current = near ? 0 : requestAnimationFrame(glide);
  };
  useOnScroll(within, (box, viewport) => {
    const seen = viewport - box.top;
    // The plug rides a little below the middle of the screen, then catches up so it is home by the bottom of the page.
    goal.current = still ? box.height : seen - viewport * 0.38 * (1 - smooth(between(seen, box.height - viewport * 0.55, box.height - 40)));
    frame.current ||= requestAnimationFrame(glide);
  });
  useEffect(() => { draw(); }, [path]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const prints = Math.floor(path.length / PRINT);
  return (
    <svg className={s.cable} width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden="true">
      <defs>
        <path id={`${id}path`} d={path.d} />
        <clipPath id={`${id}shown`}><rect ref={shown} x={0} y={0} width={size.w} height={0} /></clipPath>
      </defs>
      <path ref={edge} d={path.d} className={s.edge} strokeDasharray={`${path.length} ${path.length}`} strokeDashoffset={path.length} />
      <path ref={jacket} d={path.d} className={s.jacket} strokeDasharray={`${path.length} ${path.length}`} strokeDashoffset={path.length} />
      <g clipPath={`url(#${id}shown)`}>
        {Array.from({ length: prints }, (_, i) => (
          <text key={i} className={s.print} dy={3}><textPath href={`#${id}path`} startOffset={i * PRINT + 70}>FAREND CAT 6 U/UTP 23 AWG {String(i + 1).padStart(3, '0')} m</textPath></text>
        ))}
      </g>
      <g ref={plug}>
        <g className={s.head}>
          <path d="M-6.500 -2h13v11h-13z" className={s.boot} />
          <path d="M-11 8h22v24a2 2 0 0 1-2 2h-18a2 2 0 0 1-2-2z" className={s.plug} />
          <path d="M-4.500 6h9V24h-9z" className={s.clip} />
          {Array.from({ length: 8 }, (_, i) => <path key={i} d={`M${-7.700 + i * 2.200} 26.500v6`} className={s.contact} />)}
        </g>
      </g>
    </svg>
  );
}
