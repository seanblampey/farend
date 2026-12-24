import { expect, test } from 'vitest';
import { demoSite } from './demo/site.ts';
import { portsOf } from './faceplate.ts';
import { LIBRARY } from './library/index.ts';
import { lookup } from './lookup.ts';
import { makeCable, makeGroup, makePhoto, makeTemplate, portEnd } from './make.ts';
import { applyOps } from './ops.ts';
import { describeOps } from './ops.words.ts';
import { Ops, type DeviceKind, type Op, type PortGroup, type PortKind, type Site, type Template } from './schema.ts';
import { movesTo, sayMoves, swapOps } from './carry.ts';

const demo = demoSite();
type Row = [id: string, kind: PortKind, count: number, more?: Partial<PortGroup>];
const box = (id: string, kind: DeviceKind, ...rows: Row[]): Template => makeTemplate({ id, maker: 'Sample', model: id, kind, groups: rows.map(([row, of, count, more]) => makeGroup({ id: row, kind: of, count, ...more })) });
/** Each counts its sockets the way some real model does. They are made up, so putting a real one right in the library never breaks these tests. */
const MODELS = [
  box('all-numbers-48', 'switch', ['lan', 'rj45', 32], ['lan2', 'rj45', 16, { start: 33 }], ['sfp', 'sfp', 4, { start: 49, role: 'uplink' }], ['in', 'inlet', 1, { face: 'rear' }]),
  box('all-numbers-24', 'switch', ['lan', 'rj45', 16], ['lan2', 'rj45', 8, { start: 17 }], ['sfp', 'sfp', 2, { start: 25, role: 'uplink' }]),
  box('forty-and-eight', 'switch', ['lan', 'rj45', 40], ['lan2', 'rj45', 8, { start: 41 }], ['sfp', 'sfp', 4, { start: 49, role: 'uplink' }]),
  box('two-sorts-of-slot', 'switch', ['lan', 'rj45', 48], ['sfp', 'sfp', 2, { prefix: 'SFP+ ', role: 'uplink' }], ['sfp2', 'sfp', 2, { prefix: 'SFP ', role: 'uplink' }]),
  box('fed-by-1', 'switch', ['up', 'rj45', 1, { labels: ['1 PoE in'], role: 'uplink' }], ['lan', 'rj45', 4, { start: 2 }]),
  box('fed-by-9', 'switch', ['lan', 'rj45', 8], ['up', 'rj45', 1, { labels: ['9 PoE in'], role: 'uplink' }], ['sfp', 'sfp', 1, { start: 10, role: 'uplink' }]),
  box('two-supplies', 'switch', ['lan', 'rj45', 48], ['psu', 'inlet', 2, { prefix: 'PSU ', face: 'rear' }]),
  box('managed-first', 'switch', ['mgmt', 'rj45', 1, { labels: ['OOB'], role: 'management' }], ['lan', 'rj45', 8], ['lan2', 'rj45', 2, { start: 9 }]),
  box('managed-last', 'switch', ['lan', 'rj45', 24], ['mgmt', 'rj45', 1, { labels: ['Management'], role: 'management' }]),
  box('wan-is-1', 'firewall', ['wan', 'rj45', 1, { labels: ['1 WAN'], role: 'wan' }], ['lan', 'rj45', 4, { start: 2 }]),
  box('wan-is-5', 'firewall', ['lan', 'rj45', 4], ['wan', 'rj45', 1, { labels: ['5 WAN'], role: 'wan' }]),
  box('from-nought', 'firewall', ['lan', 'rj45', 8, { start: 0 }]),
  box('right-to-left', 'firewall', ['wan', 'rj45', 2, { labels: ['WAN2', 'WAN1'], role: 'wan' }], ['link', 'rj45', 2, { labels: ['B', 'A'] }], ['lan', 'rj45', 5, { labels: ['5', '4', '3', '2', '1'] }]),
  box('left-to-right', 'firewall', ['wan', 'rj45', 2, { prefix: 'WAN', role: 'wan' }], ['lan', 'rj45', 6], ['link', 'rj45', 2, { labels: ['A', 'B'] }]),
  box('a-pair-of-them', 'firewall', ['wan', 'rj45', 2, { prefix: 'WAN', role: 'wan' }], ['ha', 'rj45', 2, { prefix: 'HA' }], ['lan', 'rj45', 4]),
  box('plain-recorder', 'recorder', ['lan', 'rj45', 1], ['sfp', 'sfp', 1, { start: 2, role: 'uplink' }]),
  box('camera-recorder', 'recorder', ['lan', 'rj45', 6, { poe: 'af' }], ['up', 'rj45', 1, { labels: ['7'], role: 'uplink' }]),
  box('ap-with-two', 'access-point', ['lan2', 'rj45', 1, { labels: ['LAN 2'] }], ['lan', 'rj45', 1, { labels: ['PoE in'] }]),
  box('ap-in-a-wall', 'access-point', ['out', 'rj45', 1, { labels: ['PoE out'] }], ['lan', 'rj45', 3, { start: 2 }], ['up', 'rj45', 1, { labels: ['Behind'], role: 'uplink' }]),
];
const type = (id: string): Template => MODELS.find((t) => t.id === id) ?? LIBRARY.find((t) => t.id === id) ?? expect.fail(`no ${id}`);
const device = (site: Site, id: string) => lookup(site).device.get(id)!;
const update = (id: string, t: Template): Op => ({ op: 'device.update', id, patch: { templateId: t.id, kind: t.kind } });
const swap = (site: Site, id: string, t: Template) => {
  const ops: Op[] = [...(site.templates[t.id] ? [] : [{ op: 'template.put' as const, template: t }]), ...swapOps(site, device(site, id), t, movesTo(site, device(site, id), t), update(id, t))];
  return { ops, ...applyOps(site, ops) };
};
/** The printed name of the port each cable is in on this device, by cable. */
const printed = (site: Site, id: string) => {
  const d = device(site, id);
  return new Map((lookup(site).cablesOf.get(id) ?? []).map((c) => [c.id, [c.a, c.b].flatMap((e) => (e.type === 'port' && e.deviceId === id ? `${portsOf(site.templates[d.templateId]).get(e.portId)?.label}` : [])).join('+')]));
};
/** A device of one type with cables in the ports printed so. */
const wired = (from: string, labels: string[]): Site => {
  const t = type(from);
  const base = applyOps(demo, [{ op: 'template.put', template: t }, { op: 'device.add', device: { ...device(demo, 'printer'), id: 'x', name: 'Box', templateId: t.id, kind: t.kind } }]).site;
  return applyOps(base, labels.map((l) => ({ op: 'cable.add', cable: makeCable({ id: `x-${l}`, a: portEnd('x', [...portsOf(t).values()].find((p) => p.label === l)!.id), b: { type: 'place', text: l } }) }))).site;
};
const after = (from: string, labels: string[], to: string) => [...printed(swap(wired(from, labels), 'x', type(to)).site, 'x').values()];
const says = (from: string, labels: string[], to: string): string => { try { after(from, labels, to); return ''; } catch (e) { return (e as Error).message; } };

test('a stand-in becomes the exact model with every cable in the socket with the same number', () => {
  const r = swap(demo, 'core', type('all-numbers-48'));
  const [was, now] = [printed(demo, 'core'), printed(r.site, 'core')];
  expect(now.size).toBe(25);
  const other: Record<string, string> = { 'SFP+ 1': '49', 'SFP+ 2': '50', Power: '1' };
  for (const [id, label] of was) expect(now.get(id)).toBe(other[label ?? ''] ?? label);
  expect(r.site.templates['all-numbers-48']).toEqual(type('all-numbers-48'));
  expect(describeOps(demo, r.site, r.ops)).toMatch(/^Changed 1 device and \d+ cables/);
});

test('gear that counts its sockets another way keeps them in order', () => {
  expect(after('gen-switch-5', ['1', '2', '5'], 'fed-by-1')).toEqual(['1 PoE in', '2', '5']);
  expect(after('gen-switch-8-poe', ['3', 'Uplink'], 'fed-by-9')).toEqual(['3', '9 PoE in']);
  expect(after('gen-router', ['WAN', 'LAN 1', 'LAN 2'], 'wan-is-1')).toEqual(['1 WAN', '2', '3']);
  expect(after('gen-firewall', ['WAN', '1', '2'], 'from-nought')).toEqual(['0', '1', '2']);
  expect(after('gen-firewall', ['WAN', '1', '4'], 'right-to-left')).toEqual(['WAN1', '1', '4']);
  expect(after('gen-recorder', ['LAN'], 'plain-recorder')).toEqual(['1']);
  expect(after('forty-and-eight', ['41', '49'], 'all-numbers-48')).toEqual(['41', '49']);
});

test('sockets for something else are left out of it', () => {
  expect(after('gen-firewall-1u', ['WAN 1', 'LAN 1'], 'a-pair-of-them')).toEqual(['WAN1', '1']); // not HA1
  expect(after('gen-switch-8', ['1', '2'], 'managed-first')).toEqual(['1', '2']); // not OOB, which comes first
  expect(says('managed-last', ['1', 'Management'], 'gen-switch-48')).toMatch(/^1 cable on Box/); // not 25
});

test('gear with one socket is fed through the right one of several', () => {
  expect(after('gen-ap', ['LAN'], 'ap-with-two')).toEqual(['PoE in']);
  expect(after('gen-ap', ['LAN'], 'ap-in-a-wall')).toEqual(['Behind']);
  expect(after('gen-recorder', ['LAN'], 'camera-recorder')).toEqual(['7']);
  // And on something with a single socket, the one cable goes in it, whichever it was in.
  expect(after('gen-other', ['2'], 'gen-till')).toEqual(['LAN']);
  expect(says('gen-other', ['1', '2'], 'gen-till')).toMatch(/^1 cable on Box/);
  expect(says('gen-switch-24', ['17'], 'gen-switch-8')).toMatch(/^1 cable on Box/);
});

test('a power lead comes along, whether it is a mains lead or a plug pack', () => {
  expect(after('gen-switch-16', ['Power', '3'], 'gen-switch-24-poe')).toEqual(['Power', '3']);
  expect(after('gen-switch-8', ['Power', '3'], 'gen-switch-16')).toEqual(['Power', '3']);
  expect(after('gen-switch-16', ['Power', '3'], 'gen-switch-8')).toEqual(['Power', '3']);
  expect(after('gen-server-2u', ['Power 1', 'NIC 2'], 'gen-computer')).toEqual(['Power', 'LAN']);
  expect(says('gen-server-1u', ['Power 1', 'Power 2'], 'gen-switch-16')).toMatch(/^1 cable on Box/);
  // An access point that runs on PoE has nowhere for a plug pack.
  expect(says('gen-iot', ['Power', 'LAN'], 'gen-ap')).toMatch(/^1 cable on Box/);
});

test('two cables that swap places by id still end up beside their own numbers', () => {
  // Counted from the left, WAN2 comes first on one of these and WAN1 on the other.
  expect(after('right-to-left', ['WAN1', 'WAN2', '1', '3', 'A'], 'left-to-right')).toEqual(['WAN1', 'WAN2', '1', '3', 'A']);
});

test('a cable with nowhere to go stops the change, and only that one is counted', () => {
  expect(says('gen-switch-24', ['1', '17'], 'gen-switch-8')).toBe('1 cable on Box would have nowhere to plug in. Unplug them first.');
  expect(says('gen-firewall-1u', ['WAN 1', 'WAN 2', 'LAN 1'], 'wan-is-5')).toMatch(/^1 cable on Box/); // it has one WAN socket
  expect(says('gen-switch-48', ['1', '33', '34', 'SFP+ 1'], 'all-numbers-24')).toMatch(/^2 cables on Box/);
});

test('a cable never slips across to another number because the ids happen to match', () => {
  expect(portsOf(type('all-numbers-48')).get('lan2-1')?.label).toBe('33');
  expect(portsOf(type('all-numbers-24')).get('lan2-1')?.label).toBe('17');
  expect(says('all-numbers-48', ['4', '33', '34'], 'all-numbers-24')).toMatch(/^2 cables on Box/);
  expect(after('all-numbers-48', ['4', '20'], 'all-numbers-24')).toEqual(['4', '20']);
});

test('labels and photos of a port go along with it, and never stand in the way', () => {
  const photo = makePhoto({ id: 'pic', on: { type: 'port', deviceId: 'core', portId: 'lan-41' }, width: 10, height: 10 });
  const site = applyOps(demo, [
    { op: 'port.update', deviceId: 'core', portId: 'lan-41', patch: { label: 'Bar', vlan: '20' } },
    { op: 'port.update', deviceId: 'core', portId: 'sfp-4', patch: { note: 'Dusty' } }, { op: 'photo.add', photo },
  ]).site;
  const full = swap(site, 'core', type('all-numbers-48'));
  expect(device(full.site, 'core').ports['lan2-9']).toMatchObject({ label: 'Bar', vlan: '20' });
  expect(device(full.site, 'core').ports['sfp-4'].note).toBe('Dusty');
  expect(full.site.photos[0].on).toEqual({ type: 'port', deviceId: 'core', portId: 'lan2-9' });
  // This one has two SFP+ sockets, so there is nothing to hang that last note on.
  const less = wired('gen-switch-48', ['3', 'SFP+ 1']);
  const noted = applyOps(less, [{ op: 'port.update', deviceId: 'x', portId: 'sfp-4', patch: { note: 'Dusty' } }, { op: 'port.update', deviceId: 'x', portId: 'lan-40', patch: { note: 'Loose' } }]).site;
  const r = swap(noted, 'x', type('two-sorts-of-slot'));
  expect([...printed(r.site, 'x').values()]).toEqual(['3', 'SFP+ 1']);
  expect(device(r.site, 'x').ports['lan-40'].note).toBe('Loose');
});

test('undoing any swap puts everything back exactly as it was', () => {
  const noted = applyOps(demo, ['core', 'office-switch', 'pack-switch'].map((deviceId) => ({ op: 'port.update', deviceId, portId: 'lan-20', patch: { label: 'Bar' } }))).site;
  const rest = ({ version: _v, updatedAt: _u, templates: _t, ...s }: Site) => s;
  let tried = 0; let carried = 0;
  for (const id of ['core', 'office-switch', 'pack-switch', 'firewall', 'panel-a', 'nbn', 'lte', 'server', 'phone-front', 'ups']) {
    const d = device(noted, id);
    const was = noted.templates[d.templateId];
    for (const t of LIBRARY.filter((x) => x.kind === d.kind && x.id !== d.templateId && x.form === was.form && x.units <= was.units)) {
      tried++;
      if (movesTo(noted, d, t).lost.length) { expect(() => swap(noted, id, t)).toThrow('would have nowhere to plug in'); continue; }
      const r = swap(noted, id, t);
      carried++;
      expect(Ops.safeParse(r.ops).success).toBe(true);
      expect(r.site.templates[t.id]).toEqual(t);
      expect(r.site.cables.map((c) => c.id)).toEqual(noted.cables.map((c) => c.id));
      expect([...printed(r.site, id).values()].join()).not.toContain('undefined');
      const back = applyOps(r.site, r.undo).site;
      expect(rest(back)).toEqual(rest(noted));
      if (back.templates[t.id]) expect(back.templates[t.id]).toEqual(t);
    }
  }
  expect(tried).toBeGreaterThan(150);
  expect(carried).toBeGreaterThan(100);
});

test('says what becomes of the cables', () => {
  const say = (site: Site, id: string, to: string) => { const d = device(site, id); return sayMoves(site, d, type(to), movesTo(site, d, type(to))); };
  expect(say(demo, 'core', 'all-numbers-48')).toBe('Its 25 cables come along. SFP+ 1 becomes 49 and SFP+ 2 becomes 50.');
  expect(say(demo, 'core', 'gen-switch-48')).toBe('Its 25 cables come along, each in the same port.');
  expect(say(wired('gen-router', ['WAN']), 'x', 'wan-is-1')).toBe('Its cable comes along. WAN becomes 1 WAN.');
  expect(say(wired('gen-switch-48', ['SFP+ 1', 'SFP+ 2', 'SFP+ 3']), 'x', 'all-numbers-48')).toBe('Its 3 cables come along. SFP+ 1 becomes 49, SFP+ 2 becomes 50 and 1 more follows in order.');
  expect(say(wired('gen-router', ['WAN', 'LAN 1', 'LAN 2']), 'x', 'wan-is-5')).toBe('Its 3 cables come along. WAN becomes 5 WAN.');
  // What its power inlet is called only matters once there are two to choose from.
  expect(say(wired('gen-switch-48', ['3', 'Power']), 'x', 'all-numbers-48')).toBe('Its 2 cables come along, each in the same port.');
  expect(say(wired('gen-switch-48', ['3', 'Power']), 'x', 'two-supplies')).toBe('Its 2 cables come along. Power becomes PSU 1.');
  expect(say(wired('gen-switch-48', []), 'x', 'all-numbers-48')).toBe('');
  expect(say(demo, 'core', 'gen-switch-24')).toBe('');
});
