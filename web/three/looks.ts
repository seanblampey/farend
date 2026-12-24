// How each thing looks at this moment: followed, greyed, hovered or selected. It only changes the table in objects.ts and
// the outline boxes, so nothing is rebuilt.
import { cableName, deviceName, rackName, type Built } from './build.ts';
import { walkRun, type Walk } from './follow.ts';
import { unitBox, type PortSpot } from './layout.ts';
import type { Mark, Marked } from './marks.ts';
import { jackSize } from './pick.ts';
import type { Pick3D } from './types.ts';
import { box } from './vec.ts';

/** How bright things stay with the lights off while something else is being followed. */
const DIM = { cable: 0.13, device: 0.3, rack: 0.4 };
/** The followed run is drawn in this much further than its last plug, so the plug is included. */
const PAST = 40;
/** Far enough to count as all of it. */
const ALL = 1e6;

/** Greys out everything except these cables and the gear they reach. null brings everything back. */
export function follow(b: Built, ids: string[] | null, instant: boolean): Walk | null {
  const { objects, site, routes, layout } = b;
  const wanted = new Set(ids ?? []);
  const run = ids?.length ? walkRun(ids.flatMap((id) => site.cables.filter((c) => c.id === id)), (id) => routes.byId.get(id)?.length ?? 260) : null;
  for (const r of routes.list) {
    const n = objects.id(cableName(r.cable.id));
    const s = run?.cables.get(r.cable.id);
    const on = wanted.has(r.cable.id) && !!s;
    objects.set(n, 'start', s?.start ?? 0); objects.set(n, 'way', s?.way ?? 0);
    // A followed cable starts grey and colours in as the run reaches it, so it switches over at once.
    objects.set(n, 'lamp', on ? 1 : 0, instant || on);
    objects.set(n, 'quiet', run && !on ? 1 : 0, instant);
    objects.set(n, 'night', run && !on ? DIM.cable : 1, instant);
  }
  for (const id of layout.rack.keys()) {
    const n = objects.id(rackName(id));
    objects.set(n, 'quiet', run ? 1 : 0, instant); objects.set(n, 'night', run ? DIM.rack : 1, instant);
  }
  reached(b, run, run ? 0 : ALL, instant);
  return run;
}
/** Clears the grey from each device as the run gets to it. */
export function reached(b: Built, run: Walk | null, reach: number, instant: boolean): void {
  for (const id of b.layout.devices.keys()) {
    const n = b.objects.id(deviceName(id));
    const at = run?.devices.get(id);
    const clear = !run || (at !== undefined && at <= reach);
    b.objects.set(n, 'quiet', clear ? 0 : 1, instant);
    b.objects.set(n, 'night', clear ? 1 : DIM.device, instant);
  }
}
/** How far along the run a share of it is. */
export const reachOf = (run: Walk | null, share: number): number => (!run || share >= 1 ? ALL : share * (run.total + PAST));

const boxOfPort = (p: PortSpot) => {
  const [w, h] = jackSize(p).map((v) => v / 2 + 1);
  return box([p.at[0] - w, p.at[1] - h, p.at[2] - 0.5], [p.at[0] + w, p.at[1] + h, p.at[2] + 0.5]);
};

/** Keeps track of which things are outlined. */
export class Outlines {
  private on = new Map<string, Mark>();

  /** Outlines these things. Returns the boxes to draw for the ones with no shape of their own. */
  show(b: Built, list: { pick: Pick3D | null; mark: Mark }[]): Marked[] {
    const boxes: Marked[] = [];
    const now = new Map<string, Mark>();
    for (const { pick: p, mark } of list) {
      if (!p) continue;
      const { layout: l } = b;
      if (p.type === 'device') now.set(deviceName(p.deviceId), mark);
      else if (p.type === 'cable') now.set(cableName(p.cableId), mark);
      else if (p.type === 'port') { const spot = l.ports.get(`${p.deviceId}/${p.portId}/${p.side}`); if (spot) boxes.push({ box: boxOfPort(spot), mark }); }
      else if (p.type === 'rack') { const r = l.rack.get(p.rackId); if (r) boxes.push({ box: r.box, mark }); }
      else { const r = l.rack.get(p.rackId); if (r) { const u = unitBox(r, p.u); boxes.push({ box: box([u.min[0], u.min[1], r.z - 1], [u.max[0], u.max[1], r.z + 1]), mark }); } }
    }
    for (const name of new Set([...this.on.keys(), ...now.keys()])) {
      const n = b.objects.find(name);
      if (n !== undefined) b.objects.set(n, 'mark', now.get(name) ?? 0);
    }
    this.on = now;
    return boxes;
  }
  get any(): boolean { return this.on.size > 0; }
}
