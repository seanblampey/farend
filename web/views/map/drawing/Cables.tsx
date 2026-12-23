// The leads, in the colours of their real jackets.
import { memo, useMemo, type CSSProperties } from 'react';
import type { Box, Plan } from '../plan/flat.ts';
import type { Lead, Wiring } from '../plan/wiring.ts';
import { isDashed } from '../tell.ts';
import { touches } from '../move/view.ts';
import { glowOf, isDarkJacket } from './colour.ts';
import s from './drawing.module.css';
import { dashesAt, evenDashes, leadPath, shapesOf } from './lines.ts';

/** Further out than this many on screen, leads of one colour are drawn in one go. */
const MANY = 260;

type CablesProps = {
  plan: Plan;
  w: Wiring;
  /** The part of the map worth drawing. */
  seen: Box;
  /** How many times its natural size the map is. */
  k: number;
  corner: number;
  /** Leads with nothing left to carry. */
  dead: Set<string> | null;
  /** With the lights off a lead glows in its own colour. */
  dark: boolean;
  /** Too far out for a lead to have an edge. */
  plain: boolean;
};

export const Cables = memo(function Cables({ plan, w, seen, k, corner, dead, dark, plain }: CablesProps) {
  const edged = !dark && !plain;
  const { reach } = shapesOf(plan, w);
  const shown = useMemo(() => [...plan.leads.values()].filter((x) => touches(seen, reach.get(x.id) as Box)).map(({ id, points }) => ({ lead: w.leads.get(id) as Lead, points, d: leadPath(points, corner) })), [plan, w, seen, reach, corner]);
  const coloured = (color: string): CSSProperties => ({ '--color': dark ? glowOf(color) : color } as CSSProperties);
  if (shown.length <= MANY) {
    return shown.map(({ lead, points, d }) => {
      const off = dead?.has(lead.id) || undefined;
      const dashed = isDashed(lead.role) || undefined;
      const long = dashed && evenDashes(points, dashesAt(plan, k));
      return (
        <g key={lead.id} className={s.lead} data-off={off} data-dashed={dashed}>
          {edged && <path className={s.edge} d={d} pathLength={long} />}
          <path className={s.jacket} data-dark={isDarkJacket(lead.color) || undefined} d={d} pathLength={long} style={off ? undefined : coloured(lead.color)} />
        </g>
      );
    });
  }
  const bundles = new Map<string, { color: string; off: boolean; dashed: boolean; d: string }>();
  for (const { lead, d } of shown) {
    const off = !!dead?.has(lead.id);
    const dashed = isDashed(lead.role);
    const key = `${off ? '' : lead.color}${dashed}`;
    const b = bundles.get(key);
    if (b) b.d += d; else bundles.set(key, { color: lead.color, off, dashed, d });
  }
  const list = [...bundles];
  return (
    <>
      {edged && list.map(([key, b]) => <g key={key} className={s.lead} data-dashed={b.dashed || undefined}><path className={s.edge} d={b.d} /></g>)}
      {list.map(([key, b]) => <g key={key} className={s.lead} data-off={b.off || undefined} data-dashed={b.dashed || undefined}><path className={s.jacket} data-dark={isDarkJacket(b.color) || undefined} d={b.d} style={b.off ? undefined : coloured(b.color)} /></g>)}
    </>
  );
});

type FollowedProps = Pick<CablesProps, 'plan' | 'w' | 'k' | 'corner'> & { leads: string[] };
/** Leads being followed, in tester yellow, on top of the rest. */
export const Followed = memo(function Followed({ plan, w, leads, k, corner }: FollowedProps) {
  return leads.map((id) => {
    const at = plan.leads.get(id);
    if (!at) return null;
    const d = leadPath(at.points, corner);
    const dashed = isDashed((w.leads.get(id) as Lead).role) || undefined;
    return <g key={id} className={s.followed} data-dashed={dashed}><path className={s.edge} d={d} /><path className={s.jacket} d={d} pathLength={dashed && evenDashes(at.points, dashesAt(plan, k))} /></g>;
  });
});
