// Works out everything there is to draw for one version of the site: where things stand, how the cables run, and their shapes.
import { networkMap } from '../../shared/trace.ts';
import type { Site } from '../../shared/schema.ts';
import { angles } from './angle.ts';
import { fromInternet } from './follow.ts';
import { leads, type Angle, type LeadAt } from './frame.ts';
import { addCables, type Cables } from './geo/cables.ts';
import { addDevice } from './geo/device.ts';
import { Parts } from './geo/parts.ts';
import { addRack } from './geo/rack.ts';
import { standIns } from './geo/stand-ins.ts';
import { isCovered, layoutSite, type Layout, type PortSpot } from './layout.ts';
import { Objects, type Look } from './objects.ts';
import { Ink, SheetFull, type Print } from './print.ts';
import type { Shade } from './room.ts';
import { routeAll, type Routes } from './route.ts';

export type Built = {
  site: Site; layout: Layout; routes: Routes; parts: Parts; cables: Cables | null; objects: Objects;
  /** Simple shapes that throw the shadows on the wall and floor. */
  shade: Shade[];
  /** True when light has somewhere to run. */
  flows: boolean;
  /** Which way to look at a jack to see the most of it. */
  angle: (p: PortSpot) => Angle;
  lead: LeadAt;
};

export const rackName = (id: string): string => `rack:${id}`;
export const deviceName = (id: string): string => `device:${id}`;
export const cableName = (id: string): string => `cable:${id}`;
/** The cable being pulled out by hand. */
export const LOOSE = 'loose';

/** How things look carries over to the new version, so nothing flickers when the record changes. */
const KEPT: Look[] = ['quiet', 'night', 'lamp', 'mark'];
function numbered(names: string[], was: Objects | null): Objects {
  const now = new Objects();
  for (const name of names) {
    const n = now.id(name);
    const old = was?.find(name);
    if (was && old !== undefined) for (const k of KEPT) now.set(n, k, was.get(old, k), true);
  }
  return now;
}

function shapes(layout: Layout, routes: Routes, objects: Objects, print: Print, sides: number): Pick<Built, 'parts' | 'cables' | 'shade'> {
  const parts = new Parts(new Ink(print));
  // Gear hides most of the frame it is bolted into, and whatever is hidden costs less when it is drawn afterwards.
  for (const d of layout.devices.values()) addDevice(parts, d, objects.id(deviceName(d.device.id)), print.measure);
  for (const r of layout.racks) addRack(parts, r, layout.boards, objects.id(rackName(r.rack.id)), print.measure);
  const cables = addCables(parts, routes, (id) => objects.id(cableName(id)), sides);
  const shade: Shade[] = [{ geometry: standIns(layout, (id) => objects.id(deviceName(id))), kind: 'merged' }];
  if (cables) shade.push({ geometry: cables.shade, kind: 'cable' });
  return { parts, cables, shade };
}

/** `sides` is how round the cables are. */
export function buildSite(site: Site, rackIds: string[] | undefined, print: Print, was: Objects | null, sides: number): Built {
  const layout = layoutSite(site, rackIds);
  const routes = routeAll(site, layout);
  const objects = numbered([LOOSE, ...[...layout.rack.keys()].map(rackName), ...[...layout.devices.keys()].map(deviceName), ...routes.list.map((r) => cableName(r.cable.id))], was);
  // Which way the internet travels, for the light in the cables.
  const { flow } = networkMap(site);
  const far = fromInternet(site.cables, flow, (id) => routes.byId.get(id)?.length ?? 300);
  for (const r of routes.list) {
    const n = objects.id(cableName(r.cable.id));
    objects.set(n, 'length', r.length);
    const f = flow.get(r.cable.id);
    if (f) objects.set(n, 'from', f * ((far.get(r.cable.id) ?? 0) + 1));
  }
  for (const d of layout.devices.values()) if (isCovered(layout, d)) {
    const n = objects.id(deviceName(d.device.id));
    objects.set(n, 'front', d.at[2] + d.face * d.proud); objects.set(n, 'covered', d.face);
  }
  if (print.crowded) print.wipe();
  for (;;) {
    try {
      const drawn = shapes(layout, routes, objects, print, sides);
      const angle = angles({ layout, routes: routes.list, flags: drawn.cables?.flags ?? [] });
      return { site, layout, routes, objects, flows: routes.list.some((r) => flow.has(r.cable.id)), angle, lead: leads(routes), ...drawn };
    } catch (e) {
      if (!(e instanceof SheetFull)) throw e;
      print.wipe(true);
    }
  }
}
