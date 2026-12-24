import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { anyChange, dice } from '../../shared/live/muddle.ts';
import { makeCable, makeDevice, makePhoto, makeRack, portEnd } from '../../shared/make.ts';
import { OpError, applyOps } from '../../shared/ops.ts';
import { describeOps } from '../../shared/ops.words.ts';
import type { Op, Site } from '../../shared/schema.ts';
import { pastOf } from '../../shared/past-change.ts';
import { openRecord } from './open-record.ts';
import { same } from './same.ts';
import { pastStep, wayBack, wayBackWords, type Step } from './undo.ts';

const device = (id: string, patch: Extract<Op, { op: 'device.update' }>['patch']): Op => ({ op: 'device.update', id, patch });
const lead = (id: string, a: string, b: string): Op => ({ op: 'cable.add', cable: makeCable({ id, a: portEnd('core', a), b: portEnd('storage', b) }) });
const camera = (id: string, name: string): Op => ({ op: 'device.add', device: makeDevice({ id, name, templateId: 'gen-camera', kind: 'camera', place: { type: 'room', roomId: 'room-office', spot: '' } }) });

/** I do `mine`, then others do `theirs`, then I press Undo. */
function after(mine: Op[], theirs: Op[] = [], start: Site = demoSite()) {
  const record = openRecord(start);
  const change = record.add('m', mine);
  const step: Step = { label: describeOps(start, change.after, mine), parts: [change], at: 1 };
  const now = theirs.length ? applyOps(change.after, theirs).site : change.after;
  const way = wayBack(step, now);
  // The history keeps only the part of the record that a change was about, and has to come to the same.
  const past = pastStep({ id: 1, siteId: start.id, at: '', who: '', text: step.label, version: change.after.version, canUndo: true }, pastOf(change.undo, change.after));
  expect(wayBack(past, now)).toEqual(way);
  const undone = way.ops.length ? applyOps(now, way.ops) : { site: now, undo: [] };
  return { start, now, way, says: wayBackWords(step, way, false).text, site: undone.site, step, redo: undone.undo };
}
const content = ({ version: _, updatedAt: __, ...rest }: Site) => rest;
const core = (site: Site) => site.devices.find((d) => d.id === 'core')!;

describe('undo', () => {
  it('puts everything back when nobody else has been there', () => {
    for (const mine of [
      [device('core', { name: 'X', notes: 'Y' })],
      [{ op: 'device.remove', id: 'core' }],
      [{ op: 'rack.remove', id: 'rack-main' }],
      [{ op: 'room.remove', id: 'room-office' }],
      [{ op: 'cable.remove', id: 'lead-core-17' }, lead('new', 'lan-17', 'lan-2')],
      [camera('cam', 'Camera'), device('cam', { name: 'Camera 9' })],
      [{ op: 'port.update', deviceId: 'core', portId: 'lan-30', patch: { label: 'Spare', off: true } }],
      [{ op: 'site.update', patch: { name: 'New name' } }],
      // The first two trade places by way of the room, so one of them moves twice.
      [device('server', { place: { type: 'room', roomId: null, spot: '' } }), device('recorder', { place: { type: 'rack', rackId: 'rack-main', u: 13, side: 'front', offset: 0 } }), device('server', { place: { type: 'rack', rackId: 'rack-main', u: 14, side: 'front', offset: 0 } })],
    ] as Op[][]) {
      const { start, site, says, way } = after(mine);
      expect(content(site)).toEqual(content(start));
      expect(way).toMatchObject({ changed: [], removed: [], misfits: [] });
      expect(says).toMatch(/^Undone: [a-z]/);
    }
  });
  it('leaves what somebody has written since, and says so', () => {
    const { site, says } = after([device('panel-a', { notes: 'Mine' })], [device('panel-a', { notes: 'Mine, and more by Bea' })]);
    expect(site.devices.find((d) => d.id === 'panel-a')?.notes).toBe('Mine, and more by Bea');
    expect(says).toBe('That can’t be undone any more. Patch panel A has been changed since, so that stays as it is.');
  });
  it('still puts back the parts that nobody has touched', () => {
    const { start, site, says } = after([device('core', { name: 'X', notes: 'Mine' }), device('storage', { name: 'Y' })], [device('core', { notes: 'Theirs' })]);
    expect(core(site)).toEqual({ ...core(start), notes: 'Theirs' });
    expect(site.devices.find((d) => d.id === 'storage')?.name).toBe('Backup storage');
    expect(says).toBe('Undone, but not all of it. Core switch has been changed since, so that stays as it is.');
  });
  it('doesn’t mistake a value written in another order for a change', () => {
    const mine = device('till-1', { place: { type: 'room', roomId: 'room-office', spot: 'Desk' } });
    const { start, now, step } = after([mine]);
    const again = structuredClone(now);
    again.devices.find((d) => d.id === 'till-1')!.place = { spot: 'Desk', roomId: 'room-office', type: 'room' };
    expect(content(applyOps(again, wayBack(step, again).ops).site)).toEqual(content(start));
    expect(same({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(same([1], { 0: 1 })).toBe(false);
  });
  it('has nothing left to do when somebody has already put it back', () => {
    expect(after([device('core', { name: 'X' })], [device('core', { name: 'Core switch' })])).toMatchObject({ way: { ops: [] }, says: 'That has already been undone.' });
    expect(after([camera('cam', 'Camera')], [{ op: 'device.remove', id: 'cam' }])).toMatchObject({ way: { ops: [] }, says: 'That has already been undone.' });
  });
  it('says so when the thing itself is gone', () => {
    expect(after([device('till-1', { name: 'X' })], [{ op: 'device.remove', id: 'till-1' }]).says).toBe('That can’t be undone any more. X has been removed since.');
    expect(after([{ op: 'port.update', deviceId: 'core', portId: 'lan-30', patch: { label: 'Spare' } }], [{ op: 'device.remove', id: 'core' }]).says).toBe('That can’t be undone any more. Core switch has been removed since.');
  });
});

describe('undoing something that was added', () => {
  it('keeps it once somebody else has worked on it', () => {
    const { site, says } = after([camera('cam', 'Camera 9')], [device('cam', { serial: 'TYPED-BY-BEA' })]);
    expect(site.devices.find((d) => d.id === 'cam')?.serial).toBe('TYPED-BY-BEA');
    expect(says).toBe('That can’t be undone any more. Camera 9 has been changed since, so that stays as it is.');
  });
  it('keeps it when somebody has plugged into it, photographed it or put something in it', () => {
    const rack = makeRack({ id: 'k', name: 'New rack' });
    const into: Op = device('storage', { place: { type: 'rack', rackId: 'k', u: 1, side: 'front', offset: 0 } });
    const plugged: Op = { op: 'cable.add', cable: makeCable({ id: 'theirs', a: portEnd('cam', 'lan-1'), b: portEnd('core', 'lan-30') }) };
    const pictured: Op = { op: 'photo.add', photo: makePhoto({ id: 'p', on: { type: 'device', deviceId: 'cam' }, width: 1, height: 1 }) };
    for (const [mine, theirs] of [[camera('cam', 'Camera 9'), plugged], [camera('cam', 'Camera 9'), pictured], [{ op: 'rack.add', rack }, into]] as [Op, Op][]) {
      const { now, site, says } = after([mine], [theirs]);
      expect(content(site)).toEqual(content(now));
      expect(says).toContain('has been changed since, so that stays as it is.');
    }
  });
  it('takes everything away that came with it', () => {
    const rack = makeRack({ id: 'k', name: 'New rack' });
    const { start, site } = after([{ op: 'rack.add', rack }, camera('cam', 'Camera'), device('storage', { place: { type: 'rack', rackId: 'k', u: 1, side: 'front', offset: 0 } }), lead('new', 'lan-30', 'lan-2')]);
    expect(content(site)).toEqual(content(start));
  });
  it('keeps a device whose cable has to stay', () => {
    const mine: Op[] = [camera('cam', 'Camera 9'), { op: 'cable.add', cable: makeCable({ id: 'run', a: portEnd('cam', 'lan-1'), b: portEnd('core', 'lan-30') }) }];
    const { now, site, says } = after(mine, [{ op: 'cable.update', id: 'run', patch: { label: 'C-09' } }]);
    expect(content(site)).toEqual(content(now));
    expect(says).toBe('That can’t be undone any more. The cable from Camera 9 to Core switch port 30 and Camera 9 have been changed since, so those stay as they are.');
  });
});

describe('undoing something that was removed', () => {
  it('leaves out a cable whose port has been used since, and brings back the rest', () => {
    const { start, site, says } = after([{ op: 'device.remove', id: 'till-1' }, { op: 'cable.remove', id: 'lead-core-17' }], [lead('theirs', 'lan-17', 'lan-2')]);
    expect(site.devices.map((d) => d.id).sort()).toEqual(start.devices.map((d) => d.id).sort());
    expect(site.cables.map((c) => c.id)).toContain('run-a-01');
    expect(site.cables.map((c) => c.id)).not.toContain('lead-core-17');
    expect(says).toBe('Undone, but not all of it. Core switch port 17 already has a cable in it.');
  });
  it('puts gear beside the rack when its place has been taken, with all of its cables', () => {
    const { u } = core(demoSite()).place as { u: number };
    const taken = device('server', { place: { type: 'rack', rackId: 'rack-main', u, side: 'front', offset: 0 } });
    const { start, site, says } = after([{ op: 'device.remove', id: 'core' }], [taken]);
    expect(core(site).place).toEqual({ type: 'room', roomId: start.racks.find((r) => r.id === 'rack-main')!.roomId, spot: 'Was in Main rack' });
    expect(site.cables).toHaveLength(start.cables.length);
    expect(says).toBe(`Undone, but not all of it. Brew server is already in unit ${u} of Main rack. Core switch is back, but not where it was.`);
  });
  it('finds it a place when its rack or its room has gone too', () => {
    const rack = after([{ op: 'device.remove', id: 'pack-switch' }], [{ op: 'rack.remove', id: 'rack-pack' }]);
    expect(rack.site.devices.find((d) => d.id === 'pack-switch')?.place).toEqual({ type: 'room', roomId: null, spot: '' });
    const room = after([{ op: 'device.remove', id: 'printer' }], [{ op: 'room.remove', id: 'room-office' }]);
    expect(room.site.devices.find((d) => d.id === 'printer')?.place).toEqual({ type: 'room', roomId: null, spot: 'By the kitchenette' });
    expect(room.says).toContain('Office printer is back, but not where it was.');
  });
  it('leaves something where it is when it can’t move back', () => {
    const { u } = core(demoSite()).place as { u: number };
    const away = device('core', { place: { type: 'room', roomId: 'room-office', spot: '' }, notes: 'Out for repair' });
    const taken = device('server', { place: { type: 'rack', rackId: 'rack-main', u, side: 'front', offset: 0 } });
    const { site, says } = after([away], [taken]);
    expect(core(site).place).toEqual({ type: 'room', roomId: 'room-office', spot: '' });
    expect(core(site).notes).toBe('');
    expect(says).toBe(`Undone, but not all of it. Brew server is already in unit ${u} of Main rack.`);
  });
  it('counts what didn’t fit instead of listing it', () => {
    const { says } = after([{ op: 'cable.remove', id: 'lead-core-17' }, { op: 'cable.remove', id: 'lead-core-18' }, { op: 'cable.remove', id: 'lead-core-21' }], [lead('x', 'lan-17', 'lan-2'), { op: 'device.remove', id: 'panel-a' }]);
    expect(says).toMatch(/^That can’t be undone any more\. .+ 2 other things didn’t fit either\.$/);
  });
});

describe('doing it again', () => {
  it('is held to the same rules', () => {
    const first = after([device('core', { notes: 'Mine' })]);
    const record = openRecord(first.now);
    const undo = record.add('u', first.way.ops);
    const redo: Step = { label: 'Changed Core switch', parts: [undo], at: 2 };
    const back = wayBack(redo, undo.after);
    expect(core(applyOps(undo.after, back.ops).site).notes).toBe('Mine');
    expect(wayBackWords(redo, back, true)).toEqual({ isAll: true, text: 'Done again: changed Core switch' });
    const now = applyOps(undo.after, [device('core', { notes: 'Theirs' })]).site;
    expect(wayBackWords(redo, wayBack(redo, now), true)).toEqual({ isAll: false, text: 'That can’t be done again any more. Core switch has been changed since, so that stays as it is.' });
  });
});

it('goes back on two thousand things without making anybody wait', () => {
  const start = demoSite();
  const mine = Array.from({ length: 2000 }, (_, i) => camera(`cam-${i}`, `Camera ${i}`));
  const began = performance.now();
  const { site } = after(mine, [], start);
  expect(content(site)).toEqual(content(start));
  expect(performance.now() - began).toBeLessThan(2000);
});

describe('undoing something from the history', () => {
  it('comes to the same as it would have on the page, whatever has happened since', () => {
    const counts = { all: 0, some: 0, none: 0 };
    for (let seed = 1; seed <= 400; seed++) {
      const d = dice(seed);
      const more = (s: Site): Op[] => d.pick<() => Op[]>([
        () => anyChange(s, d), () => anyChange(s, d), () => anyChange(s, d), () => [{ op: 'rack.remove', id: d.pick(s.racks).id }], () => [{ op: 'room.remove', id: d.pick(s.rooms).id }],
        () => [{ op: 'rack.update', id: d.pick(s.racks).id, patch: { name: `Rack ${d.under(9)}`, roomId: d.pick(s.rooms).id } }], () => [{ op: 'site.update', patch: { name: `Site ${d.under(9)}` } }],
        () => [camera(`cam-${d.under(1e6)}`, 'Camera')], () => [device(d.pick(s.devices).id, { place: { type: 'room', roomId: d.pick(s.rooms).id, spot: '' } })],
      ])();
      /** So many changes, one after another. What the record would refuse is left out. */
      const some = (site: Site, n: number): { site: Site; ops: Op[] } => {
        const ops: Op[] = [];
        for (let s = site; n > 0; n--) { try { const next = s.racks.length && s.rooms.length ? more(s) : []; s = site = applyOps(s, next).site; ops.push(...next); } catch (e) { if (!(e instanceof OpError)) throw e; } }
        return { site, ops };
      };
      const { ops: mine } = some(demoSite(), 1 + d.under(4));
      const { ops: theirs } = some(applyOps(demoSite(), mine).site, d.under(8));
      if (!mine.length) continue;
      const { way } = after(mine, theirs); // which holds one against the other
      counts[!way.ops.length ? 'none' : way.changed.length + way.removed.length + way.misfits.length ? 'some' : 'all']++;
    }
    for (const n of Object.values(counts)) expect(n).toBeGreaterThan(15);
  });
});
