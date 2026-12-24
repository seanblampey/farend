import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { GENERIC } from '../../shared/library/generic.ts';
import { RACK_UNIT, makeDevice, makeRack, makeSite } from '../../shared/make.ts';
import type { Rack, Site } from '../../shared/schema.ts';
import { emptyUnits, isCovered, layoutSite, shelfOffset, shelfX, solids, unitY } from './layout.ts';

const site = demoSite();
const all = layoutSite(site);
const templates = Object.fromEntries(GENERIC.map((t) => [t.id, t]));
const put = (id: string, templateId: string, rackId: string, u: number, offset = 0, side: 'front' | 'rear' = 'front') =>
  makeDevice({ id, name: id, templateId, kind: templates[templateId].kind, place: { type: 'rack', rackId, u, offset, side } });
const siteWith = (rack: Partial<Rack>, devices: ReturnType<typeof put>[]): Site =>
  makeSite({ name: 'T', racks: [makeRack({ id: 'r', name: 'R', ...rack })], templates, devices });

describe('where racks stand', () => {
  it('puts them side by side in the site’s order, never touching', () => {
    expect(all.racks.map((r) => r.rack.id)).toEqual(['rack-main', 'rack-pack']);
    expect(all.racks[0].box.max[0]).toBeLessThan(all.racks[1].box.min[0] - 100);
    expect(all.racks[0].box.min[0]).toBeCloseTo(-all.racks[1].box.max[0]);
  });
  it('stands floor racks on the floor and hangs cabinets on the wall, tops level', () => {
    const [main, pack] = all.racks;
    expect(main.bottom).toBe(0);
    expect(pack.bottom).toBeGreaterThan(600);
    expect(pack.top).toBeCloseTo(main.top);
    expect(pack.back).toBe(0);
  });
  it('shows only the racks asked for, and copes with none at all', () => {
    const one = layoutSite(site, ['rack-pack']);
    expect(one.racks.length).toBe(1);
    expect(one.devices.has('core')).toBe(false);
    expect(one.devices.has('pack-switch')).toBe(true);
    expect(layoutSite(makeSite({ name: 'Empty' })).racks).toEqual([]);
  });
});

describe('where devices and ports are', () => {
  it('stacks units from the bottom without overlaps', () => {
    const core = all.devices.get('core')!;
    const tidy = all.devices.get('tidy-1')!;
    expect(core.box.min[1]).toBeGreaterThanOrEqual(unitY(core.rack, 22));
    expect(core.box.max[1]).toBeLessThanOrEqual(tidy.box.min[1]);
    expect(core.box.max[1] - core.box.min[1]).toBeLessThan(RACK_UNIT);
  });
  it('reads ports left to right from the front, with 1 above 2', () => {
    const p = (n: number) => all.ports.get(`core/lan-${n}/front`)!;
    expect(p(1).at[0]).toBeLessThan(p(3).at[0]);
    expect(p(1).at[1]).toBeGreaterThan(p(2).at[1]);
    expect(p(1).out).toBe(1);
  });
  it('mirrors the back, because it is drawn as seen from behind', () => {
    const [one, two] = ['server/nic-1/front', 'server/nic-2/front'].map((k) => all.ports.get(k)!);
    expect(one.out).toBe(-1);
    expect(one.at[0]).toBeGreaterThan(two.at[0]);
    expect(one.at[2]).toBeCloseTo(all.devices.get('server')!.box.min[2]);
  });
  it('gives every patch panel jack a punched-down back behind the same jack', () => {
    const front = all.ports.get('panel-a/p-17/front')!;
    const back = all.ports.get('panel-a/p-17/back')!;
    expect(back.at[0]).toBeCloseTo(front.at[0]);
    expect(back.out).toBe(-1);
    expect(back.at[2]).toBeLessThan(front.at[2]);
  });
  it('turns gear on the back rails round to face the wall', () => {
    const l = layoutSite(siteWith({ units: 12 }, [put('a', 'gen-switch-24', 'r', 3, 0, 'rear')]));
    const d = l.devices.get('a')!;
    expect(d.face).toBe(-1);
    expect(l.ports.get('a/lan-1/front')!.out).toBe(-1);
    expect(l.ports.get('a/lan-1/front')!.at[0]).toBeGreaterThan(l.ports.get('a/lan-23/front')!.at[0]);
    expect(d.box.min[2]).toBeGreaterThan(0);
  });
  it('never pushes deep gear through the wall', () => {
    const d = layoutSite(siteWith({ kind: 'wall', units: 6, depth: 300 }, [put('s', 'gen-server-1u', 'r', 1)])).devices.get('s')!;
    expect(d.box.min[2]).toBeGreaterThan(0);
  });
  it('bolts narrow gear to the rails of a wide rack with a plate each side', () => {
    const l = layoutSite(siteWith({ units: 9 }, [put('p', 'gen-panel-12', 'r', 4)]));
    const [d, r] = [l.devices.get('p')!, l.racks[0]];
    expect(d.width).toBeLessThan(260);
    const [face, body] = solids(d);
    expect([face.min[0], face.max[0]].map((x) => Math.abs(x - r.x))).toEqual([r.half, r.half]);
    expect(body.max[0] - body.min[0]).toBeLessThan(d.width);
  });
  it('turns a shelf position into a place and back again', () => {
    expect(shelfOffset(241.3, 118, shelfX(241.3, 118, 262))).toBeCloseTo(262);
  });
  it('knows which gear has more gear right on top of it', () => {
    const covered = (id: string): boolean => isCovered(all, all.devices.get(id)!);
    // A cable tidy sits on the core switch. There is nothing above the top patch panel, and a gap above the firewall.
    expect([covered('core'), covered('panel-a'), covered('firewall')]).toEqual([true, false, false]);
  });
  it('lists the empty units', () => {
    expect(emptyUnits(site, 'rack-main').sort((a, b) => a - b)).toEqual([5, 6, 7, 8, 9, 10, 15, 18]);
  });
});

describe('boards', () => {
  it('needs none where the record already has a shelf', () => {
    expect(all.boards).toEqual([]);
  });
  it('gives floating gear in a rack something to stand on', () => {
    const l = layoutSite(siteWith({ units: 9 }, [put('m', 'gen-router', 'r', 4)]));
    expect(l.boards.length).toBe(1);
    expect(l.boards[0].y).toBeCloseTo(unitY(l.racks[0], 4));
    // A tray of sheet steel behind the front rails, which doesn't reach the back.
    const { box } = l.boards[0];
    expect(box.max[1] - box.min[1]).toBeLessThan(3);
    expect(box.max[2]).toBe(l.racks[0].z);
    expect(box.min[2]).toBeGreaterThan(l.racks[0].back + 60);
  });
  it('runs a shelf at each level gear stands on, stopping short of tall things', () => {
    const l = layoutSite(siteWith({ kind: 'shelf', units: 12 }, [
      put('nas', 'gen-storage', 'r', 1, 0), put('router', 'gen-router', 'r', 1, 200), put('sw', 'gen-switch-8', 'r', 3, 200),
    ]));
    const [low, high] = l.boards;
    expect(l.boards.length).toBe(2);
    expect(high.y).toBeGreaterThan(low.y);
    expect(high.from).toBeGreaterThan(l.devices.get('nas')!.box.max[0]);
    expect(low.to - low.from).toBeCloseTo(2 * l.racks[0].outer);
    // On the wall they are thick, and go right back to it.
    expect(low.box.max[1] - low.box.min[1]).toBeGreaterThan(15);
    expect(low.box.min[2]).toBeLessThan(2);
  });
  it('makes a shelf thin enough to clear the gear right under it', () => {
    const l = layoutSite(siteWith({ kind: 'shelf', units: 12 }, [
      put('low', 'gen-switch-8', 'r', 3, 20), put('mid', 'gen-router', 'r', 4, 20), put('high', 'gen-switch-8', 'r', 8, 20),
    ]));
    for (const [id, over] of [['low', l.boards[2]], ['mid', l.boards[3]]] as const) {
      expect(over.box.min[1], id).toBeGreaterThanOrEqual(l.devices.get(id)!.box.max[1]);
      expect(over.box.max[1], id).toBe(over.y);
    }
    // With plenty of room it is as thick as any other.
    expect(l.boards[3].box.max[1] - l.boards[3].box.min[1]).toBeGreaterThan(15);
  });
});
