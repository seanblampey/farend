// Where the camera should go to show something.
import type { Target } from '../../../shared/live.ts';
import { lookup } from '../../../shared/lookup.ts';
import type { Site } from '../../../shared/schema.ts';
import { wholeRun } from '../../../shared/trace.ts';
import type { View3D } from '../../three/types.ts';

/** The first jack along a run that is in a rack. A till in the taproom can't be shown, but the port that feeds it can. */
function jackInRack(site: Site, run: ReturnType<typeof wholeRun>): { deviceId: string; portId: string } | null {
  const l = lookup(site);
  const jacks = run.steps.flatMap((s) => (s.type === 'port' && l.device.get(s.deviceId)?.place.type === 'rack' ? [s] : []));
  return jacks.find((j) => l.device.get(j.deviceId)?.kind !== 'patch-panel') ?? jacks[0] ?? null;
}

export function viewOf(site: Site, t: Target): { view: View3D; rackId: string } | null {
  const l = lookup(site);
  const rackOf = (deviceId: string) => { const d = l.device.get(deviceId); return d?.place.type === 'rack' ? d.place.rackId : null; };
  if (t.type === 'rack') return l.rack.has(t.id) ? { view: { type: 'rack', rackId: t.id }, rackId: t.id } : null;
  if (t.type === 'device') {
    const rackId = rackOf(t.id);
    if (rackId) return { view: { type: 'device', deviceId: t.id }, rackId };
    for (const c of l.cablesOf.get(t.id) ?? []) {
      const j = jackInRack(site, wholeRun(site, { cableId: c.id }));
      if (j) return { view: { type: 'port', ...jack(j) }, rackId: rackOf(j.deviceId) ?? '' };
    }
    return null;
  }
  if (t.type === 'port') {
    const rackId = rackOf(t.deviceId);
    if (rackId) return { view: { type: 'port', deviceId: t.deviceId, portId: t.portId }, rackId };
  }
  if (t.type === 'port' || t.type === 'cable') {
    const j = jackInRack(site, t.type === 'cable' ? wholeRun(site, { cableId: t.id }) : wholeRun(site, t));
    return j ? { view: { type: 'port', ...jack(j) }, rackId: rackOf(j.deviceId) ?? '' } : null;
  }
  return null;
}
const jack = (j: { deviceId: string; portId: string }) => ({ deviceId: j.deviceId, portId: j.portId });

/** The jack to look at when what was picked is a port, a cable, or something out in the building. null for a whole rack or something in one. */
export function jackFor(site: Site, t: Target): { deviceId: string; portId: string; rackId: string } | null {
  const to = viewOf(site, t);
  return to?.view.type === 'port' ? { ...jack(to.view), rackId: to.rackId } : null;
}

/** For plugging things together: the gear that was picked, near enough for its ports to be easy to hit. */
export function gearView(site: Site, t: Target | null): View3D | null {
  const to = t && viewOf(site, t);
  if (!to) return null;
  return to.view.type === 'port' ? { type: 'device', deviceId: to.view.deviceId } : to.view;
}
