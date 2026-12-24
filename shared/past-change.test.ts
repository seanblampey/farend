import { describe, expect, it } from 'vitest';
import { demoSite } from './demo/site.ts';
import { makeDevice } from './make.ts';
import { applyOps } from './ops.ts';
import { Site, type Op } from './schema.ts';
import { partAbout } from './past-change.ts';

const site = demoSite();
const done = (ops: Op[]) => { const { site: after, undo } = applyOps(site, ops); return { after, undo, left: partAbout(undo, after) }; };
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe('the part of a record that a change is about', () => {
  it('holds what was changed, as it was left, and is a record in its own right', () => {
    const { left, after } = done([{ op: 'device.update', id: 'core', patch: { name: 'Main switch' } }, { op: 'port.update', deviceId: 'storage', portId: 'lan-2', patch: { label: 'Spare' } }]);
    expect(ids(left.devices)).toEqual(['core', 'storage']);
    expect(left.devices[0]).toEqual(after.devices.find((d) => d.id === 'core'));
    expect([left.racks, left.rooms, left.cables, left.photos]).toEqual([[], [], [], []]);
    expect(Object.keys(left.templates).sort()).toEqual([...new Set(left.devices.map((d) => d.templateId))].sort());
    expect(Site.safeParse(left).success).toBe(true);
    expect(left).toMatchObject({ id: site.id, name: site.name, version: after.version });
  });
  it('knows what a cable was plugged into, so it can be called something', () => {
    const { left } = done([{ op: 'cable.update', id: 'lead-core-17', patch: { label: 'A-99' } }]);
    expect(ids(left.cables)).toEqual(['lead-core-17']);
    expect(ids(left.devices).sort()).toEqual(['core', 'panel-a']);
  });
  it('is next to nothing when things were only taken away, because none of them are there', () => {
    const { undo, left } = done([{ op: 'device.remove', id: 'core' }]);
    expect(undo.length).toBeGreaterThan(20);
    expect([left.devices, left.cables, left.racks]).toEqual([[], [], []]);
    expect(JSON.stringify(left).length).toBeLessThan(1000);
  });
  it('has what was added, so it can be seen whether somebody has changed it since', () => {
    const cam = makeDevice({ id: 'cam', name: 'Camera', templateId: site.devices.find((d) => d.kind === 'camera')!.templateId, kind: 'camera', place: { type: 'room', roomId: null, spot: '' } });
    const { left } = done([{ op: 'device.add', device: cam }]);
    expect(left.devices).toEqual([cam]);
  });
});
