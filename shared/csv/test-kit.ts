// What the spreadsheet tests share.
import { expect } from 'vitest';
import { planCsv, type PlanOptions } from '../csv.ts';
import { describeEnd } from '../lookup.ts';
import { makeSite } from '../make.ts';
import { applyOps } from '../ops.ts';
import { Ops, Site as SiteShape, type Site } from '../schema.ts';

export const empty = makeSite({ name: 'New place' });
/** Plans a sheet, checks the plan is one the server would take, and makes the changes. */
export function load(s: Site, text: string, options?: PlanOptions): { site: Site; plan: ReturnType<typeof planCsv> } {
  const plan = planCsv(s, text, options);
  if (plan.ops.length) expect(Ops.parse(plan.ops)).toEqual(plan.ops);
  const done = plan.ops.length ? applyOps(s, plan.ops).site : s;
  expect(SiteShape.parse(done)).toEqual(done);
  return { site: done, plan };
}
/** Every cable as 'device port to device port', which is what has to survive a trip through a spreadsheet. */
export const wired = (s: Site): string[] => s.cables.map((c) => [c.a, c.b].map((e) => `${describeEnd(s, e)}${e.type === 'port' && e.side === 'back' ? ' back' : ''}`).join(' to ')).sort();
export const plainCables = (s: Site) => s.cables.map(({ id: _id, origin: _origin, ...c }) => c);
export const named = (s: Site, name: string) => s.devices.find((d) => d.name === name)!;
export const lines = (...rows: string[]): string => rows.join('\n');
