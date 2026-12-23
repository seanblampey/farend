import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { makeRack, makeRoom, makeSite } from '../../../../shared/make.ts';
import { applyOps } from '../../../../shared/ops.ts';
import type { Rack } from '../../../../shared/schema.ts';
import { lastOrder, orderAt, placeInRow, rackOps, rowWith, sizeTrouble, sticksOut, suggestRack, type RackForm } from './rack.ts';
import { inOrder } from './spots.ts';

const site = demoSite();
const main = site.racks.find((r) => r.id === 'rack-main') as Rack;
const pack = site.racks.find((r) => r.id === 'rack-pack') as Rack;
const names = (racks: Rack[]) => inOrder(racks).map((r) => r.name);
const row = (...orders: number[]): Rack[] => orders.map((order, i) => makeRack({ id: `k_${i}`, name: String.fromCharCode(65 + i), order }));
const formOf = (rack: Rack, p: Partial<RackForm> = {}): RackForm => ({ rack, room: site.rooms.find((r) => r.id === rack.roomId) ?? null, at: placeInRow(site.racks, rack), ...p });
const opsOf = (r: ReturnType<typeof rackOps>) => { if (r.slips) throw new Error(JSON.stringify(r.slips)); return r.ops; };

describe('a first name', () => {
  it('is the main one when there is no other, and is named after its room when that helps', () => {
    const empty = makeSite({ name: 'New' });
    expect(suggestRack(empty, 'floor', null)).toBe('Main rack');
    expect(suggestRack(empty, 'wall', makeRoom('Comms cupboard'))).toBe('Main cabinet');
    expect(suggestRack(site, 'floor', null)).toBe('Rack 2');
    expect(suggestRack(site, 'wall', makeRoom('Brewhouse'))).toBe('Brewhouse cabinet');
    expect(suggestRack({ ...site, racks: [...site.racks, makeRack({ name: 'Brewhouse cabinet' })] }, 'wall', makeRoom('Brewhouse'))).toBe('Brewhouse cabinet 2');
  });
});

describe('the row of racks', () => {
  it('counts from the left and puts new ones on the right', () => {
    expect(placeInRow(site.racks, main)).toBe(0);
    expect(placeInRow(site.racks, pack)).toBe(1);
    expect(placeInRow(site.racks, makeRack({ name: 'New', order: lastOrder(site.racks) }))).toBe(2);
    expect(lastOrder([])).toBe(0);
  });
  it('fits a rack in between without touching the others', () => {
    const racks = row(0, 1, 2);
    expect(orderAt(racks, racks[2], 1)).toEqual({ order: 0.5, ops: [] });
    expect(orderAt(racks, racks[2], 0)).toEqual({ order: -1, ops: [] });
    expect(orderAt(racks, racks[0], 2)).toEqual({ order: 3, ops: [] });
    expect(rowWith(racks, racks[2], 0).map((r) => r.name)).toEqual(['C', 'A', 'B']);
  });
  it('counts them all again when two share a number', () => {
    const racks = row(0, 0, 0);
    const { order, ops } = orderAt(racks, racks[2], 1);
    const start = { ...makeSite({ name: 'Same' }), racks };
    expect(names(applyOps(start, [{ op: 'rack.update', id: 'k_2', patch: { order } }, ...ops]).site.racks)).toEqual(['A', 'C', 'B']);
  });
  it('moves a rack with one change, or none when it stayed put', () => {
    const ops = opsOf(rackOps(site, formOf(pack, { at: 0 }), pack));
    expect(ops).toEqual([{ op: 'rack.update', id: 'rack-pack', patch: { order: -1 } }]);
    expect(names(applyOps(site, ops).site.racks)).toEqual(['Packaging cabinet', 'Main rack']);
    expect(opsOf(rackOps(site, formOf(main), main))).toEqual([]);
  });
});

describe('the size', () => {
  it('says what is in the way beside the answer that causes it', () => {
    expect(sizeTrouble(site, main, { units: 20, inches: 19 }).units).toMatch(/runs past the top of Main rack/);
    expect(sizeTrouble(site, main, { units: 24, inches: 10 }).inches).toMatch(/too wide for Main rack/);
    expect(sizeTrouble(site, main, { units: 42, inches: 19 })).toEqual({});
  });
  it('mentions gear that would stick out of the back', () => {
    expect(sticksOut(site, 'rack-main', 200)).toMatch(/is \d+ cm deep, so it sticks out/);
    expect(sticksOut(site, 'rack-main', 1400)).toBe('');
  });
});

describe('saving a rack', () => {
  it('adds a new one, and its room if that is new too', () => {
    const rack = makeRack({ id: 'k_new', name: ' Shed cabinet ', kind: 'wall', units: 9, order: 2 });
    const ops = opsOf(rackOps(site, { rack, room: makeRoom('Shed', 'r_shed'), at: 2 }, null));
    expect(ops.map((o) => o.op)).toEqual(['room.add', 'rack.add']);
    expect(applyOps(site, ops).site.racks.at(-1)).toMatchObject({ name: 'Shed cabinet', roomId: 'r_shed', order: 2 });
  });
  it('sends only what changed', () => {
    expect(opsOf(rackOps(site, formOf({ ...main, notes: 'Key is in the office.' }), main))).toEqual([{ op: 'rack.update', id: 'rack-main', patch: { notes: 'Key is in the office.' } }]);
  });
  it('needs a name, and says so', () => {
    expect(rackOps(site, formOf({ ...main, name: ' ' }), main).slips?.name).toBe('Give the rack a name.');
  });
});
