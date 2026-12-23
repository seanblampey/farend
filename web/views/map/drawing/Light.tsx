// With the lights off, light runs along the cables from where the internet comes in, the way it does in the racks.
import { useEffect, useRef } from 'react';
import type { Light } from '../../../../shared/light.ts';
import type { Mover } from '../move/mover.ts';
import type { Size } from '../move/view.ts';
import type { Plan } from '../plan/flat.ts';
import { wayOut, type Lead, type Wiring } from '../plan/wiring.ts';
import { glowOf, towardsWhite } from './colour.ts';
import { leadPath, thickness } from './lines.ts';
import s from './drawing.module.css';

const RUN = { speed: 170, apart: 380, tail: 88 };
/** From the end of the tail to the head: how much of the tail is left, and how much brighter each step makes it. */
const STEPS: [length: number, alpha: number][] = [[1, 0.16], [0.72, 0.2], [0.46, 0.28], [0.24, 0.4], [0.09, 0.9]];

type Batch = { path: Path2D; color: string; start: number; strong: boolean };

/** Leads from the same place in the same colour are drawn in one go: their light leaves in step anyway. */
function batches(plan: Plan, w: Wiring, light: (id: string) => Light, corner: number, only: Set<string> | null, dead: Set<string> | null, yellow: string): Batch[] {
  const all = new Map<string, Batch>();
  const alive = carrying(w, light);
  for (const k of plan.leads.values()) {
    const lead = w.leads.get(k.id) as Lead;
    if (lead.role !== 'feed' || dead?.has(k.id) || (only && !only.has(k.id))) continue;
    if (light(lead.to.thing) === 'bad' || !carries(w, lead)) continue;
    const strong = alive.has(lead.to.thing);
    const color = only ? yellow : lead.color;
    const key = `${color} ${Math.round(k.start)} ${strong}`;
    const b = all.get(key) ?? { path: new Path2D(), color: towardsWhite(only ? yellow : glowOf(color), only ? 0.35 : 0.5), start: k.start, strong };
    b.path.addPath(new Path2D(leadPath(k.points, corner)));
    all.set(key, b);
  }
  return [...all.values()];
}
/** Everything with a light on, and everything between that and the internet: a box that tells us nothing still has to be passing it on. */
function carrying(w: Wiring, light: (id: string) => Light): Set<string> {
  const alive = new Set<string>();
  for (const t of w.things.values()) {
    const now = light(t.id);
    if (now !== 'good' && now !== 'slow') continue;
    for (let id: string | undefined = t.id; id && !alive.has(id); id = wayOut(w, id)?.from.thing) alive.add(id);
  }
  return alive;
}
/** Only what comes from the internet is lit: an island with no way out stays dark. */
function carries(w: Wiring, lead: Lead): boolean {
  let id: string | null = lead.from.thing;
  for (let i = 0; id && i < 400; i++) { const t = w.things.get(id); if (!t) return false; if (t.kind === 'internet' || (!t.up && w.roots.includes(id))) return true; id = t.up?.id ?? null; }
  return false;
}

type RunningLightProps = {
  plan: Plan;
  w: Wiring;
  light: (id: string) => Light;
  corner: number;
  size: Size;
  mover: () => Mover | null;
  /** Leads being followed. The light only runs along these while there are any. */
  only: Set<string> | null;
  dead: Set<string> | null;
  /** One picture, without moving. */
  still: boolean;
  /** Told about every frame the map moves, so a still picture can keep up. */
  onMove: (fn: () => void) => () => void;
};
export function RunningLight({ plan, w, light, corner, size, mover, only, dead, still, onMove }: RunningLightProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext('2d');
    if (!el || !pen) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    el.width = Math.round(size.w * dpr);
    el.height = Math.round(size.h * dpr);
    const yellow = getComputedStyle(el).getPropertyValue('--jacket').trim();
    const list = batches(plan, w, light, corner, only, dead, yellow);
    const draw = (now: number): void => {
      const v = mover()?.view();
      if (!v) return;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, el.width, el.height);
      pen.setTransform(v.k * dpr, 0, 0, v.k * dpr, v.x * dpr, v.y * dpr);
      pen.lineJoin = 'round';
      const wide = Math.max(thickness(plan) * 0.95, 1.5 / v.k);
      const out = (now / 1000) * RUN.speed;
      for (const [part, alpha] of STEPS) {
        const long = RUN.tail * part;
        pen.setLineDash([long, RUN.apart - long]);
        pen.lineCap = part < 0.1 ? 'round' : 'butt';
        for (const b of list) {
          // The dash ends where the head is, however long it is.
          pen.lineDashOffset = b.start - out + long;
          pen.globalAlpha = alpha * (b.strong ? 1 : 0.35);
          pen.strokeStyle = b.color;
          pen.lineWidth = wide;
          pen.stroke(b.path);
        }
      }
      pen.globalAlpha = 1;
    };
    // One picture that shows a streak on the way down every lead, short ones too.
    if (still) { const once = () => draw(1100); once(); return onMove(once); }
    let frame = requestAnimationFrame(function tick(now) { draw(now); frame = requestAnimationFrame(tick); });
    return () => cancelAnimationFrame(frame);
  }, [plan, w, light, corner, size, mover, only, dead, still, onMove]);
  return <canvas ref={canvas} className={s.running} aria-hidden="true" />;
}
