// What a rack shows on each side. In 3D the camera finds its own way round to things; a flat drawing has to be turned over.
import { useEffect, useState } from 'react';
import { facesBack, lookup, templateOf, unitsHigh } from '../../shared/lookup.ts';
import type { Device, Site, Template } from '../../shared/schema.ts';
import { boxesOf } from './Face.tsx';

export type Side = 'front' | 'rear';
type Jack = { deviceId: string; portId: string };
export type InView = { d: Device; t: Template; /** The side of it that can be seen from here. */ face: Side };

const unitsOf = (d: Device, t: Template): number[] => (d.place.type === 'rack' ? Array.from({ length: unitsHigh(t) }, (_, i) => (d.place as { u: number }).u + i) : []);

/** What can be seen from one side, furthest first. Gear bolted to the other side shows its back, unless what is nearer hides all of it. */
export function inView(site: Site, rackId: string, from: Side): InView[] {
  const all = (lookup(site).inRack.get(rackId) ?? []).map((d): InView => ({ d, t: templateOf(site, d), face: facesBack(site, d) === (from === 'rear') ? 'front' : 'rear' }));
  const near = (x: InView): boolean => x.face === 'front';
  const hidden = new Set(all.flatMap((x) => (near(x) && x.t.form === 'rack' && x.t.kind !== 'shelf' ? unitsOf(x.d, x.t) : [])));
  // Shelves come before what stands on them.
  const order = (x: InView): number => (near(x) ? 2 : 0) + (x.d.kind === 'shelf' ? 0 : 1);
  return all.filter((x) => near(x) || !unitsOf(x.d, x.t).every((u) => hidden.has(u))).sort((a, b) => order(a) - order(b));
}

/** The side someone is looking at, unless the jack can only be seen from the other one. */
export function sideWith(site: Site, jack: Jack, now: Side): Side {
  const place = lookup(site).device.get(jack.deviceId)?.place;
  const shows = (side: Side): boolean => place?.type === 'rack' && inView(site, place.rackId, side).some((x) => x.d.id === jack.deviceId && boxesOf(x.t, x.face).some((b) => b.id === jack.portId));
  const other = now === 'front' ? 'rear' : 'front';
  return !shows(now) && shows(other) ? other : now;
}

/** The side to draw: the one somebody chose, turned over for as long as a jack is picked that only shows on the other. `turnBack` is for when they choose again. */
export function useSide(site: Site, jack: Jack | null, chosen: Side): { side: Side; turnBack: () => void } {
  const [turned, setTurned] = useState<Side | null>(null);
  const side = turned ?? chosen;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setTurned(jack && sideWith(site, jack, side)); }, [jack, site]);
  return { side, turnBack: () => setTurned(null) };
}
