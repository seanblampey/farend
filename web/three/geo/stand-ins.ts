// Plain boxes in place of the racks and equipment, for working out the soft shadow they throw on the wall and the floor.
// At that distance nobody can tell a server from a box, and simple shapes leave time for many more rays of light.
import type { BufferGeometry } from 'three';
import { BEAM_BACK, opaque, posts, type Layout, type RackSpot } from '../layout.ts';
import type { Box } from '../vec.ts';
import { box } from '../vec.ts';
import { Solid } from './solid.ts';

/** The parts of a frame that `posts` leaves out because no cable ever has to go round them. */
function frame(r: RackSpot): Box[] {
  const { kind, units } = r.rack;
  if (kind === 'shelf') return [];
  const [x0, x1] = [r.x - r.outer, r.x + r.outer];
  if (kind === 'open') return [-1, 1].map((k) => box([r.x + k * (r.half + 11) - 41, 0, r.z - 246], [r.x + k * (r.half + 11) + 41, 7, r.z + 130]));
  const foot = kind === 'floor' ? 30 : 0;
  const out = [
    box([x0, r.bottom + foot, r.back], [x1, r.base - 4, r.z]), // the plinth
    box([x0 + 36, r.top - 9, r.back + BEAM_BACK], [x1 - 36, r.top - 3, r.z - 40]), // the roof
  ];
  if (kind === 'wall') return [...out, box([x0 + 4, r.bottom, r.back], [x0 + 6, r.top, r.z]), box([x1 - 6, r.bottom, r.back], [x1 - 4, r.top, r.z])];
  const tall = (units * 44.45) / (Math.max(1, Math.round((units * 44.45) / 480)) + 1);
  for (const x of [x0 + 10, x1 - 10]) for (let y = r.base + tall; y < r.top - 80; y += tall) out.push(box([x - 4, y - 17, r.back], [x + 4, y + 17, r.z]));
  return out;
}

/** `objectOf` ties each box to its device, so its shadow goes with it when it is moved. */
export function standIns(l: Layout, objectOf: (deviceId: string) => number): BufferGeometry {
  const s = new Solid();
  const put = (b: Box): void => { s.box(b.min, b.max, { bevel: 0 }); };
  s.of(0);
  for (const r of l.racks) {
    [...posts(r), ...frame(r)].forEach(put);
    // Round feet, a touch wider than they are, so the floor darkens just where they touch it.
    if (r.rack.kind === 'floor') for (const x of [r.x - r.outer + 34, r.x + r.outer - 34]) for (const z of [r.back + 34, r.z - 34]) s.bar([[x, 0, z], [x, 9, z]], 27.5, 14).bar([[x, 9, z], [x, 30, z]], 8, 6);
  }
  for (const b of l.boards) put(b.box);
  for (const d of l.devices.values()) { s.of(objectOf(d.device.id)); opaque(d).forEach(put); }
  return s.geometry();
}
