import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { applyOps } from '../../shared/ops.ts';
import { layoutSite, unitY } from './layout.ts';
import type { Ray } from './pick.ts';
import { alongShelf, holdOf, landing } from './snap.ts';
import { sub, unit, type V3 } from './vec.ts';

const site = demoSite();
const l = layoutSite(site);
const eye: V3 = [1500, 1700, 4200];
const through = (p: V3): Ray => ({ from: eye, way: unit(sub(p, eye)) });
const main = l.rack.get('rack-main')!;
const pack = l.rack.get('rack-pack')!;

/** Takes hold of a device at its middle and moves the pointer to a spot on the front of a rack. */
function drag(id: string, to: V3) {
  const d = l.devices.get(id)!;
  const hold = holdOf(through([d.at[0] + 20, d.at[1] + 10, d.at[2]]), d)!;
  return landing(site, l, d, hold, through([to[0] + 20, to[1] + 10, to[2]]))!;
}

describe('dragging a device', () => {
  it('stays put when the pointer has not moved', () => {
    for (const id of ['core', 'ups', 'nbn', 'pack-switch']) {
      const d = l.devices.get(id)!;
      const at = drag(id, d.at);
      if (d.device.place.type !== 'rack') throw new Error('not in a rack');
      expect([at.rackId, at.u, at.offset, at.ok]).toEqual([d.device.place.rackId, d.device.place.u, d.device.place.offset, true]);
      expect(at.spot.at).toEqual(d.at);
    }
  });
  it('snaps to the nearest unit, and says when something is in the way', () => {
    const free = drag('firewall', [main.x, unitY(main, 7) + 15, main.z]);
    expect(free).toMatchObject({ rackId: 'rack-main', u: 7, ok: true });
    const taken = drag('firewall', [main.x, unitY(main, 22) - 12, main.z]);
    expect(taken).toMatchObject({ u: 22, ok: false });
  });
  it('keeps tall gear inside the rack', () => {
    expect(drag('ups', [main.x, main.top + 300, main.z]).u).toBe(23);
    expect(drag('ups', [main.x, -400, main.z]).u).toBe(1);
  });
  it('finds another rack by its own front, however far back it hangs', () => {
    const at = drag('firewall', [pack.x, unitY(pack, 5) + 4, pack.z]);
    expect(at).toMatchObject({ rackId: 'rack-pack', u: 5, ok: true });
  });
  it('agrees with what the record would say about the same move', () => {
    for (let u = 1; u <= 24; u++) {
      const at = drag('server', [main.x, unitY(main, u), main.z]);
      let allowed = true;
      try { applyOps(site, [{ op: 'device.update', id: 'server', patch: { place: { type: 'rack', rackId: at.rackId, u: at.u, side: 'front', offset: at.offset } } }]); } catch { allowed = false; }
      expect([u, at.ok]).toEqual([u, allowed]);
    }
  });
  it('slides small gear along its shelf without leaving it', () => {
    const d = l.devices.get('nbn')!;
    const right = drag('nbn', [d.at[0] + 5000, d.at[1], d.at[2]]);
    expect(right.offset + d.width).toBeLessThanOrEqual(482.6 - 20);
    expect(drag('nbn', [d.at[0] - 5000, d.at[1], d.at[2]]).offset).toBe(0);
  });
  it('tucks small gear in beside its neighbour', () => {
    expect(alongShelf(107, 80, 300, [{ from: 0, to: 100 }])).toBe(106);
    expect(alongShelf(12, 80, 300, [{ from: 100, to: 200 }])).toBe(14);
    expect(alongShelf(63, 80, 300, [])).toBe(65);
    expect(alongShelf(999, 80, 300, [])).toBe(300);
  });
});
