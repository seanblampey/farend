// The drawing worked out from the record, again whenever the record changes, with as little moved about as possible.
import { useMemo, useRef } from 'react';
import type { Site } from '../../../shared/schema.ts';
import type { By } from './Controls.tsx';
import type { Arrangement } from './plan/parts.ts';
import { planMap, type Plan } from './plan/plan.ts';
import type { Shape } from './plan/sizes.ts';

/** null if it could not be worked out. There is still the list. */
export function usePlan(site: Site, by: By, shape: Shape): Plan | null {
  const kept = useRef(new Map<string, Arrangement>());
  return useMemo(() => {
    const key = `${site.id} ${by} ${shape}`;
    try {
      const plan = planMap(site, { by, shape, keep: kept.current.get(key) });
      kept.current.set(key, plan.arrangement);
      return plan;
    } catch (e) {
      console.error('The map could not be laid out', e);
      return null;
    }
  }, [site, by, shape]);
}

export const NO_PLAN: Plan = { w: 1, h: 1, shape: 'wide', pitch: 8, things: new Map(), leads: new Map(), tapes: [], headings: [], areas: [], rules: [], arrangement: {} };
