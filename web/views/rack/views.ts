// Where the camera should go to show something.
import type { Target } from '../../../shared/live.ts';
import { lookup } from '../../../shared/lookup.ts';
import type { Site } from '../../../shared/schema.ts';
import { wholeRun } from '../../../shared/trace.ts';
import type { Jack3D, View3D } from '../../three/types.ts';

type Jack = { deviceId: string; portId: string };
/** Where the camera goes, and the rack that has to be showing for it. */
export type Going = { view: View3D; rackId: string };

/** The first jack along a run that is in a rack. A till in the taproom can't be shown, but the port that feeds it can. */
function jackInRack(site: Site, run: ReturnType<typeof wholeRun>): Jack | null {
  const l = lookup(site);
  const jacks = run.steps.flatMap((s) => (s.type === 'port' && l.device.get(s.deviceId)?.place.type === 'rack' ? [s] : []));
  return jacks.find((j) => l.device.get(j.deviceId)?.kind !== 'patch-panel') ?? jacks[0] ?? null;
}

/** `close` goes right up to one port. Otherwise the lead in it shows from end to end. */
export function viewOf(site: Site, t: Target, close = false): Going | null {
  const l = lookup(site);
  const rackOf = (deviceId: string): string | null => { const d = l.device.get(deviceId); return d?.place.type === 'rack' ? d.place.rackId : null; };
  const at = (j: Jack | null) => j && { view: { type: close ? 'port' as const : 'lead' as const, deviceId: j.deviceId, portId: j.portId }, rackId: rackOf(j.deviceId) ?? '' };
  switch (t.type) {
    case 'rack': return l.rack.has(t.id) ? { view: { type: 'rack', rackId: t.id }, rackId: t.id } : null;
    case 'device': {
      const rackId = rackOf(t.id);
      if (rackId) return { view: { type: 'device', deviceId: t.id }, rackId };
      for (const c of l.cablesOf.get(t.id) ?? []) {
        const j = jackInRack(site, wholeRun(site, { cableId: c.id }));
        if (j) return at(j);
      }
      return null;
    }
    case 'port': return at(rackOf(t.deviceId) ? t : jackInRack(site, wholeRun(site, t)));
    case 'cable': {
      // The jacks this very cable is plugged into come first. One that leaves by the back of a panel shows as whatever feeds it.
      const c = l.cable.get(t.id);
      const own = c ? [c.a, c.b].flatMap((e) => (e.type === 'port' && e.side === 'front' && rackOf(e.deviceId) ? [e] : [])) : [];
      return at(own.find((e) => l.device.get(e.deviceId)?.kind !== 'patch-panel') ?? own[0] ?? jackInRack(site, wholeRun(site, { cableId: t.id })));
    }
  }
  return null;
}

/** The jack to look at when what was picked is a port, a cable, or something out in the building. null for a whole rack or something in one. */
export function jackFor(site: Site, t: Target): (Jack & { rackId: string }) | null {
  const to = viewOf(site, t, true);
  return to?.view.type === 'port' ? { deviceId: to.view.deviceId, portId: to.view.portId, rackId: to.rackId } : null;
}

/** The gear this jack is on, near enough for its ports to be easy to hit. null when it isn't in a rack. */
export function jackView(site: Site, { deviceId, portId, side }: Jack3D): Going | null {
  const place = lookup(site).device.get(deviceId)?.place;
  return place?.type === 'rack' ? { view: { type: 'jacks', deviceId, near: { portId, side } }, rackId: place.rackId } : null;
}
/** For plugging things together: the gear that was picked, as near as that. */
export function gearView(site: Site, t: Target | null): Going | null {
  const to = t && viewOf(site, t, true);
  if (to?.view.type === 'port') return jackView(site, { ...to.view, side: 'front' });
  return to?.view.type === 'device' ? { ...to, view: { type: 'jacks', deviceId: to.view.deviceId } } : to;
}
