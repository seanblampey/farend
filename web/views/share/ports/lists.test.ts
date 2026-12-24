import { describe, expect, test } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { lookup } from '../../../../shared/lookup.ts';
import type { Site } from '../../../../shared/schema.ts';
import { portList } from './lists.ts';
import { hasPortList, withPorts } from './which.ts';

const site = demoSite();
const list = (id: string, s: Site = site) => portList(s, lookup(s).device.get(id)!);

describe('a port list', () => {
  test('has a row for every port, in order, used or not', () => {
    const core = list('core');
    expect(core.rows.slice(0, 48).map((r) => r.port)).toEqual(Array.from({ length: 48 }, (_, i) => String(i + 1)));
    expect(core.rows.slice(48).map((r) => r.port)).toEqual(['SFP+ 1', 'SFP+ 2', 'SFP+ 3', 'SFP+ 4', 'Power']);
    expect(core.used).toBe(core.rows.filter((r) => r.front).length);
    expect(core.panel).toBe(false);
  });
  test('says what is in it, how long it is, and what is on the far end', () => {
    expect(list('core').rows.find((r) => r.key === 'lan-17')?.front).toMatchObject({ label: 'A-17', cable: 'Cat 6, 0.5 m', far: 'Taproom access point', through: 'Patch panel A 17' });
    expect(list('core').rows.find((r) => r.key === 'lan-4')?.front).toBeNull();
  });
  test('says nothing about a type or a length that nobody has written down', () => {
    const cable = (p: object) => list('core', { ...site, cables: site.cables.map((c) => (c.id === 'lead-core-17' ? { ...c, ...p } : c)) }).rows.find((r) => r.key === 'lan-17')?.front;
    expect(cable({ kind: 'unknown' })?.cable).toBe('0.5 m');
    expect(cable({ kind: 'unknown', color: null, meters: null })).toMatchObject({ cable: '', color: null, label: 'A-17', far: 'Taproom access point' });
  });
  test('of a panel has both sides, and owns up to what nobody has written down', () => {
    const b = list('panel-b');
    expect(b.panel).toBe(true);
    expect(b.rows.find((r) => r.key === 'p-5')).toMatchObject({ front: { far: 'Office switch 5' }, back: { far: 'Accounts computer' } });
    expect(b.rows.find((r) => r.key === 'p-11')).toMatchObject({ front: { far: 'Office switch 11' }, back: null });
    expect(list('office-switch').rows.find((r) => r.key === 'lan-11')?.front).toMatchObject({ far: 'Patch panel B 11', through: 'Nothing recorded past there' });
  });
  test('only makes room for VLANs and notes that are there', () => {
    const plain: Site = { ...site, devices: site.devices.map((d) => ({ ...d, ports: {} })) };
    expect(list('core', plain).vlans).toBe(false);
    const noted: Site = { ...plain, devices: plain.devices.map((d) => (d.id === 'core' ? { ...d, ports: { 'lan-1': { label: '', vlan: '20', note: 'Loose clip', off: true } } } : d)) };
    expect(list('core', noted).vlans).toBe(true);
    expect(list('core', noted).rows[0]).toMatchObject({ vlan: '20', note: 'Loose clip', off: true });
  });
});

test('offers switches and panels first, in the order they stand', () => {
  const { main, other } = withPorts(site);
  expect(main.slice(0, 4).map((d) => d.id)).toEqual(['panel-a', 'core', 'panel-b', 'office-switch']);
  expect(main.every((d) => d.kind === 'switch' || d.kind === 'patch-panel')).toBe(true);
  expect(other.map((d) => d.id)).toContain('firewall');
  // A till, and a controller with two network ports, have a power socket as well. That is no reason for a page.
  for (const id of ['till-1', 'tank-control']) expect(other.map((d) => d.id)).not.toContain(id);
  // The menu on a card asks about one thing at a time.
  expect(site.devices.filter((d) => hasPortList(site, d)).map((d) => d.id).sort()).toEqual([...main, ...other].map((d) => d.id).sort());
});
