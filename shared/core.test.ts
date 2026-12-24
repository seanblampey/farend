import { describe, expect, it } from 'vitest';
import { demoSite } from './demo/site.ts';
import { faceplate, portsOf } from './faceplate.ts';
import { GENERIC } from './library/generic.ts';
import { aboutDevice, describeEnd, freeSpace, lookup, templateOf, whereIs } from './lookup.ts';
import { fullType } from './live/heavy.ts';
import { makeCable, makeDevice, makeRack, makeSite, newId, placeEnd, portEnd, tidyMac } from './make.ts';
import { OpError, applyOps } from './ops.ts';
import { describeOps } from './ops.words.ts';
import { DevicePatch, Op, Site, Template } from './schema.ts';
import { rebuildSite } from './starters.ts';
import { dependsOn, dependsOnCable, farEnd, followFrom, networkMap, pathToInternet, wholeRun } from './trace.ts';

const site = demoSite();
const strip = (s: Site) => ({ ...s, version: 0, updatedAt: '', devices: [...s.devices].sort((a, b) => (a.id < b.id ? -1 : 1)), cables: [...s.cables].sort((a, b) => (a.id < b.id ? -1 : 1)), photos: [], racks: [...s.racks].sort((a, b) => (a.id < b.id ? -1 : 1)), rooms: [...s.rooms].sort((a, b) => (a.id < b.id ? -1 : 1)) });
const refused = (fn: () => unknown): string => { try { fn(); } catch (e) { if (e instanceof OpError) return e.problem; throw e; } return 'allowed'; };

describe('sample site and library', () => {
  it('is a valid record, and every placement and cable in it is allowed', () => {
    expect(Site.parse(site)).toEqual(site);
    const empty = { ...site, devices: [], cables: [] };
    const again = applyOps(empty, [...site.devices.map((device) => ({ op: 'device.add' as const, device })), ...site.cables.map((cable) => ({ op: 'cable.add' as const, cable }))]);
    expect(strip(again.site)).toEqual(strip(site));
  });
  it('has valid equipment with every port inside the face and none overlapping', () => {
    for (const t of GENERIC) {
      expect(Template.parse(t)).toEqual(t);
      const f = faceplate(t);
      for (const side of [f.front, f.rear]) {
        for (const p of side) {
          expect(p.x, `${t.id} ${p.id}`).toBeGreaterThanOrEqual(-0.01);
          expect(p.x + p.w, `${t.id} ${p.id}`).toBeLessThanOrEqual(t.width + 0.01);
          expect(p.y, `${t.id} ${p.id}`).toBeGreaterThanOrEqual(0);
          expect(p.y + p.h, `${t.id} ${p.id}`).toBeLessThanOrEqual(t.height + 0.01);
        }
        for (let i = 0; i < side.length; i++) for (let j = i + 1; j < side.length; j++) {
          const [a, b] = [side[i], side[j]];
          const apart = a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01;
          expect(apart, `${t.id}: ${a.id} overlaps ${b.id}`).toBe(true);
        }
      }
    }
  });
  it('numbers two-row switches the way they are printed: 1 above 2', () => {
    const f = faceplate(GENERIC.find((t) => t.id === 'gen-switch-48-poe')!);
    const [p1, p2, p3] = ['lan-1', 'lan-2', 'lan-3'].map((id) => f.front.find((p) => p.id === id)!);
    expect(p1.y).toBeLessThan(p2.y);
    expect(p1.x).toBeCloseTo(p2.x);
    expect(p3.x).toBeGreaterThan(p1.x);
    expect([...portsOf(GENERIC[0]).values()].filter((p) => p.kind === 'sfp').map((p) => p.label)).toEqual(['SFP+ 1', 'SFP+ 2', 'SFP+ 3', 'SFP+ 4']);
  });
});

describe('changing a site', () => {
  it('never touches the site it was given, and undo puts everything back', () => {
    const before = structuredClone(site);
    const ops = [
      { op: 'device.remove' as const, id: 'core' }, { op: 'rack.remove' as const, id: 'rack-pack' }, { op: 'room.remove' as const, id: 'room-taproom' },
      { op: 'port.update' as const, deviceId: 'panel-a', portId: 'p-4', patch: { label: 'SPARE' } }, { op: 'cable.remove' as const, id: 'desk-front' },
      { op: 'site.update' as const, patch: { name: 'Somewhere else' } },
    ];
    const done = applyOps(site, ops);
    expect(site).toEqual(before);
    expect(done.site.version).toBe(site.version + 1);
    expect(lookup(done.site).cablesOf.get('core')).toBeUndefined();
    expect(done.site.devices.find((d) => d.id === 'pack-switch')!.place).toMatchObject({ type: 'room', roomId: 'room-packaging' });
    expect(strip(applyOps(done.site, done.undo).site)).toEqual(strip(site));
  });
  it('is all or nothing', () => {
    expect(() => applyOps(site, [{ op: 'site.update', patch: { name: 'X' } }, { op: 'cable.remove', id: 'nope' }])).toThrow(OpError);
  });
  it('refuses the impossible, with the reason', () => {
    const at = (u: number, offset = 0) => ({ type: 'rack' as const, rackId: 'rack-main', u, offset, side: 'front' as const });
    const sw = (p: object) => makeDevice({ name: 'New', kind: 'switch', templateId: 'gen-switch-24-poe', place: at(9), ...p });
    expect(refused(() => applyOps(site, [{ op: 'device.add', device: sw({}) }]))).toBe('allowed');
    expect(refused(() => applyOps(site, [{ op: 'device.add', device: sw({ place: at(22) }) }]))).toBe('space-taken');
    expect(refused(() => applyOps(site, [{ op: 'device.add', device: sw({ place: at(25) }) }]))).toBe('does-not-fit');
    expect(refused(() => applyOps(site, [{ op: 'device.add', device: sw({ id: 'core' }) }]))).toBe('exists');
    expect(refused(() => applyOps(site, [{ op: 'device.add', device: sw({ templateId: 'gen-nothing' }) }]))).toBe('missing');
    expect(refused(() => applyOps(site, [{ op: 'device.update', id: 'lte', patch: { place: at(16, 60) } }]))).toBe('space-taken');
    expect(refused(() => applyOps(site, [{ op: 'device.update', id: 'lte', patch: { place: at(16, 420) } }]))).toBe('does-not-fit');
    expect(refused(() => applyOps(site, [{ op: 'rack.update', id: 'rack-main', patch: { units: 12 } }]))).toBe('does-not-fit');
    const lead = (a: ReturnType<typeof portEnd>, b: Parameters<typeof makeCable>[0]['b']) => ({ op: 'cable.add' as const, cable: makeCable({ a, b }) });
    expect(refused(() => applyOps(site, [lead(portEnd('core', 'lan-17'), placeEnd('Shed'))]))).toBe('port-busy');
    expect(refused(() => applyOps(site, [lead(portEnd('core', 'lan-99'), placeEnd('Shed'))]))).toBe('no-such-port');
    expect(refused(() => applyOps(site, [lead(portEnd('core', 'lan-30', 'back'), placeEnd('Shed'))]))).toBe('no-such-port');
    expect(refused(() => applyOps(site, [lead(portEnd('core', 'lan-30'), portEnd('core', 'lan-30'))]))).toBe('same-port');
    expect(refused(() => applyOps(site, [{ op: 'cable.update', id: 'server-1', patch: { a: placeEnd('x'), b: placeEnd('y') } }]))).toBe('needs-a-port');
    expect(refused(() => applyOps(site, [{ op: 'device.update', id: 'core', patch: { templateId: 'gen-switch-24-poe' } }]))).toBe('ports-in-use');
  });
  it('lets a cable be re-plugged into its own port and frees the old one', () => {
    const moved = applyOps(site, [{ op: 'cable.update', id: 'server-1', patch: { a: portEnd('core', 'lan-40') } }, { op: 'cable.add', cable: makeCable({ a: portEnd('core', 'lan-41'), b: placeEnd('Spare') }) }]);
    expect(moved.site.cables.length).toBe(site.cables.length + 1);
    expect(refused(() => applyOps(site, [{ op: 'cable.update', id: 'server-1', patch: { a: portEnd('core', 'lan-41'), label: 'X' } }]))).toBe('allowed');
  });
  it('never lets a patch invent fields it was not given', () => {
    expect(DevicePatch.parse({ name: 'New name' })).toEqual({ name: 'New name' });
    expect(DevicePatch.safeParse({ id: 'x' }).success).toBe(false);
  });
  it('frees the jacks at both ends when a device goes, in the same step', () => {
    const spare = makeCable({ a: portEnd('panel-a', 'p-17'), b: placeEnd('Bench') });
    expect(refused(() => applyOps(site, [{ op: 'cable.add', cable: spare }]))).toBe('port-busy');
    expect(refused(() => applyOps(site, [{ op: 'device.remove', id: 'core' }, { op: 'cable.add', cable: spare }]))).toBe('allowed');
  });
  it('drops notes about ports a device does not have', () => {
    const note = { label: 'Bar', vlan: '', note: '', off: false };
    const device = makeDevice({ id: 'x', name: 'New', kind: 'switch', templateId: 'gen-switch-24-poe', place: { type: 'room', roomId: null, spot: '' }, ports: { 'lan-2': note, 'lan-99': note } });
    expect(lookup(applyOps(site, [{ op: 'device.add', device }]).site).device.get('x')!.ports).toEqual({ 'lan-2': note });
  });
  it('refuses ids that already mean something to JavaScript', () => {
    const device = makeDevice({ name: 'New', kind: 'switch', templateId: 'gen-switch-24-poe', place: { type: 'room', roomId: null, spot: '' } });
    for (const id of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      expect(Op.safeParse({ op: 'device.add', device: { ...device, templateId: id } }).success, id).toBe(false);
      const read = Site.safeParse({ ...site, templates: JSON.parse(`{"${id}":${JSON.stringify(GENERIC[0])}}`) });
      expect(read.success ? Object.keys(read.data.templates) : [], id).toEqual([]);
    }
  });
  it('writes history in plain sentences', () => {
    const say = (ops: Parameters<typeof applyOps>[1]) => describeOps(site, applyOps(site, ops).site, ops);
    expect(say([{ op: 'device.update', id: 'recorder', patch: { place: { type: 'rack', rackId: 'rack-main', u: 9, offset: 0, side: 'front' } } }])).toBe('Moved Camera recorder to unit 9 of Main rack');
    expect(say([{ op: 'cable.remove', id: 'lead-core-17' }])).toBe('Unplugged Core switch port 17 from Patch panel A port 17');
    expect(say([{ op: 'rack.add', rack: makeRack({ name: 'A' }) }, { op: 'rack.add', rack: makeRack({ name: 'B' }) }, { op: 'cable.remove', id: 'server-1' }])).toBe('Added 2 racks and removed 1 cable');
  });
  it('says what a group change was for, not how it was made', () => {
    const say = (ops: Parameters<typeof applyOps>[1]) => describeOps(site, applyOps(site, ops).site, ops);
    const into = (id: string, rackId: string, u: number) => ({ op: 'device.update' as const, id, patch: { place: { type: 'rack' as const, rackId, u, offset: 0, side: 'rear' as const } } });
    const shelf = makeDevice({ name: 'Shelf', kind: 'shelf', templateId: site.devices.find((d) => d.kind === 'shelf')!.templateId, place: { type: 'rack', rackId: 'rack-pack', u: 1, offset: 0, side: 'rear' } });
    const nas = makeDevice({ name: 'Big NAS', kind: 'storage', templateId: 'gen-switch-24-poe', place: { type: 'room', roomId: null, spot: '' } });
    // What comes along with a device goes without saying.
    expect(say([{ op: 'template.put', template: GENERIC[0] }, { op: 'device.add', device: nas }])).toBe('Added Big NAS');
    expect(say([{ op: 'device.add', device: shelf }, into('core', 'rack-pack', 2)])).toBe('Moved Core switch to unit 2 at the back of Packaging cabinet');
    expect(say([{ op: 'device.add', device: shelf }])).toBe('Added Shelf');
    expect(say([{ op: 'template.put', template: GENERIC[0] }])).toBe(`Updated the equipment type ${GENERIC[0].model}`);
    expect(say([{ op: 'device.add', device: nas }, { op: 'cable.remove', id: 'server-1' }])).toBe('Added Big NAS and removed 1 cable');
    // Many at once.
    expect(say([{ op: 'device.add', device: shelf }, into('core', 'rack-pack', 2), into('office-switch', 'rack-pack', 4)])).toBe('Put 2 devices in Packaging cabinet');
    expect(say([into('core', 'rack-main', 10), into('office-switch', 'rack-main', 8)])).toBe('Moved 2 devices in Main rack');
    expect(say([{ op: 'rack.update', id: 'rack-pack', patch: { units: 12 } }, into('core', 'rack-pack', 10), into('office-switch', 'rack-pack', 11)])).toBe('Put 2 devices in Packaging cabinet and made it 12 units tall');
    expect(say([{ op: 'rack.update', id: 'rack-pack', patch: { units: 12 } }, into('core', 'rack-pack', 10)])).toBe('Moved Core switch to unit 10 at the back of Packaging cabinet');
    expect(say([{ op: 'rack.update', id: 'rack-main', patch: { units: 27 } }, into('core', 'rack-pack', 2)])).toBe('Moved Core switch and changed Main rack');
    expect(say([into('core', 'rack-main', 10), { op: 'device.update', id: 'till-1', patch: { place: { type: 'room', roomId: null, spot: '' } } }])).toBe('Moved 2 devices');
    expect(say([{ op: 'device.update', id: 'core', patch: { status: 'confirmed' } }, { op: 'device.update', id: 'till-1', patch: { status: 'confirmed' } }])).toBe('Confirmed 2 devices');
    expect(say([{ op: 'device.update', id: 'core', patch: { status: 'flagged' } }, { op: 'cable.update', id: 'server-1', patch: { status: 'flagged' } }])).toBe('Flagged 1 device and 1 cable');
    expect(say([{ op: 'device.update', id: 'core', patch: { status: 'flagged' } }, { op: 'device.update', id: 'till-1', patch: { status: 'confirmed' } }])).toBe('Changed 2 devices');
    expect(say([])).toBe('Made some changes');
  });
  it('knows which units are free', () => {
    expect(freeSpace(site, 'rack-main')).toEqual([{ from: 18, to: 18 }, { from: 15, to: 15 }, { from: 5, to: 10 }]);
  });
});

describe('as much as a site can hold', () => {
  const box = (i: number): Op => ({ op: 'device.add', device: makeDevice({ id: `d${i}`, name: `Box ${i}`, kind: 'switch', templateId: 'full', place: { type: 'room', roomId: null, spot: '' } }) });
  const boxes = (n: number): Op[] => Array.from({ length: n }, (_, i) => box(i));
  const empty = makeSite({ id: 's', name: 'Full', templates: { full: fullType() } });

  it('counts the ports on all its gear together, however few devices that is', () => {
    const { site: full } = applyOps(empty, boxes(108)); // 2,304 each, so one more is too many
    const message = 'All the gear in a site can have 250,000 ports at most. Split it into two sites.';
    expect(() => applyOps(full, [box(108)])).toThrow(message);
    expect(() => rebuildSite({ ...full, devices: [...full.devices, { ...full.devices[0], id: 'more' }] })).toThrow(message);
    // A type that grows takes every device of that type with it.
    const small = applyOps({ ...empty, templates: { full: { ...fullType(), groups: fullType().groups.slice(0, 1) } } }, boxes(200)).site;
    expect(() => applyOps(small, [{ op: 'template.put', template: fullType() }])).toThrow(message);
  });
  it('counts the types of equipment it keeps', () => {
    const types = (n: number): Op[] => Array.from({ length: n }, (_, i) => ({ op: 'template.put', template: fullType(`t${i}`) }));
    const { site: full } = applyOps(empty, types(1999));
    expect(() => applyOps(full, [{ op: 'template.put', template: fullType('more') }])).toThrow('A site can keep 2,000 types of equipment at most. Split it into two sites.');
    expect(applyOps(full, [{ op: 'template.put', template: { ...fullType('t1'), model: 'Another' } }]).site.templates.t1.model).toBe('Another');
  });
});

describe('following cables', () => {
  it('goes from a switch port, through the patch panel, to the device', () => {
    expect(farEnd(site, { deviceId: 'core', portId: 'lan-17' })).toMatchObject({ title: 'Taproom access point', detail: 'through Patch panel A port 17', deviceId: 'ap-taproom' });
    expect(farEnd(site, { deviceId: 'ap-taproom', portId: 'lan-1' })).toMatchObject({ title: 'Core switch', detail: 'port 17, through Patch panel A port 17' });
    expect(farEnd(site, { deviceId: 'nbn', portId: 'fiber-1' }).title).toBe('Internet: Fibre to the premises, 250/100');
    expect(farEnd(site, { deviceId: 'core', portId: 'lan-30' }).title).toBe('');
    expect(farEnd(site, { deviceId: 'office-switch', portId: 'lan-11' }).title).toBe('Stops at Patch panel B port 11');
  });
  it('finds the same whole run from any point along it', () => {
    const cables = ['lead-core-17', 'run-a-17'];
    for (const from of [{ cableId: 'lead-core-17' }, { cableId: 'run-a-17' }, { deviceId: 'panel-a', portId: 'p-17' }, { deviceId: 'panel-a', portId: 'p-17', side: 'back' as const }, { deviceId: 'core', portId: 'lan-17' }]) {
      expect([...wholeRun(site, from).cables].sort()).toEqual(cables);
    }
  });
  it('does not hang when panels are patched in a circle', () => {
    const looped = applyOps(site, [
      { op: 'cable.add', cable: makeCable({ a: portEnd('panel-a', 'p-4'), b: portEnd('panel-b', 'p-4') }) },
      { op: 'cable.add', cable: makeCable({ a: portEnd('panel-a', 'p-4', 'back'), b: portEnd('panel-b', 'p-4', 'back') }) },
    ]).site;
    expect(followFrom(looped, { deviceId: 'panel-a', portId: 'p-4' }).end.type).toBe('loop');
    expect(wholeRun(looped, { deviceId: 'panel-a', portId: 'p-4' }).end.type).toBe('loop');
    expect(networkMap(looped).links.length).toBe(networkMap(site).links.length);
  });
  it('finds the way back to the internet and what depends on each device', () => {
    const path = pathToInternet(site, 'pc-manager');
    expect(path.stops.map((s) => s.deviceId)).toEqual(['pc-manager', 'phone-manager', 'office-switch', 'core', 'firewall', 'nbn']);
    expect(path.service).toBe('Fibre to the premises, 250/100');
    expect(path.cables).toContain('nbn-street');
    expect(dependsOn(site, 'nbn')).toEqual([]); // the 4G modem keeps everyone online
    expect(dependsOn(site, 'office-switch').sort()).toEqual(['ap-office', 'pc-accounts', 'pc-front', 'pc-manager', 'phone-front', 'phone-manager', 'printer']);
    expect(pathToInternet(site, 'pack-ups')).toEqual({ stops: [], cables: [], service: '' });
  });
  it('knows what stops when one cable comes out', () => {
    const lead = lookup(site).cableAt.get('core/lan-17/front')?.id ?? '';
    expect(dependsOnCable(site, lead)).toEqual(['ap-taproom']);
    const uplink = networkMap(site).parent.get('core')?.link.cables[0] ?? '';
    expect(dependsOnCable(site, uplink)).toContain('core');
    expect(dependsOnCable(site, uplink)).toHaveLength(dependsOn(site, 'core').length + 1);
    expect(dependsOnCable(site, 'no-such-cable')).toEqual([]);
  });
  it('sends the light the right way down every cable', () => {
    const { flow } = networkMap(site);
    expect(flow.get('lead-core-17')).toBe(1); // recorded switch end first
    expect(flow.get('run-a-17')).toBe(1); // panel to access point
    expect(flow.get('core-firewall')).toBe(-1); // recorded switch end first, but the internet comes from the firewall
    expect(flow.get('nbn-street')).toBe(-1);
    expect(flow.has('power-1')).toBe(false);
  });
  it('spots a second way round between switches', () => {
    expect(networkMap(site).extra).toEqual([]); // a backup internet connection is not a loop
    expect(networkMap(site).flow.get('firewall-lte')).toBe(-1); // and it still feeds the firewall
    const twice = applyOps(site, [{ op: 'cable.add', cable: makeCable({ a: portEnd('office-switch', 'sfp-2'), b: portEnd('pack-switch', 'sfp-2') }) }]).site;
    expect(networkMap(twice).extra.length).toBe(1);
  });
  it('copes with a cable whose equipment type has vanished', () => {
    const odd = { ...site, templates: {} };
    expect(templateOf(odd, site.devices[0]).model).toBe('Unknown equipment');
    expect(() => networkMap(odd)).not.toThrow();
  });
});

describe('small helpers', () => {
  it('says what a device is once, and never repeats its name', () => {
    const about = (id: string, more: Partial<Site['devices'][number]> = {}, model: Partial<Site['templates'][string]> = {}): string => {
      const d = { ...lookup(site).device.get(id)!, ...more };
      return aboutDevice({ ...site, templates: { ...site.templates, [d.templateId]: { ...templateOf(site, d), ...model } } }, d);
    };
    expect(about('core')).toBe('48-port PoE switch');
    expect(about('core', {}, { maker: 'Cisco', model: 'C1200-48P' })).toBe('Switch, Cisco C1200-48P');
    expect(about('core', {}, { maker: 'Ubiquiti', model: 'UniFi Switch 48' })).toBe('Ubiquiti UniFi Switch 48');
    expect(about('core', {}, { model: 'Big blue one', custom: true })).toBe('Switch, Big blue one');
    expect(about('core', { name: 'Switch' }, { maker: 'Cisco', model: 'C1200-48P' })).toBe('Cisco C1200-48P');
    expect(about('core', { name: 'cisco c1200-48p' }, { maker: 'Cisco', model: 'C1200-48P' })).toBe('Switch');
    expect(about('core', { name: '48-port PoE switch' })).toBe('');
    expect(about('core', { kind: 'router' })).toBe('Router');
  });
  it('says which port a cable ends at, and only the name when there is just the one', () => {
    const end = (deviceId: string, portId: string) => describeEnd(site, portEnd(deviceId, portId));
    expect(end('core', 'lan-17')).toBe('Core switch port 17');
    expect(end('till-1', 'lan-1')).toBe('Till 1');
    expect(end('ups', 'out-1')).toBe('Battery backup outlet 1');
    expect(end('pdu', 'in-1')).toBe('Power strip');
    expect(end('server', 'psu-2')).toBe('Brew server Power 2');
    expect(end('recorder', 'usb-1')).toBe('Camera recorder port USB');
    expect(end('nobody', 'lan-1')).toBe('Unknown port');
    expect(describeEnd(site, placeEnd('Wall jack behind the bar'))).toBe('Wall jack behind the bar');
  });
  it('says where things are in one breath, and keeps the capitals of names', () => {
    const where = (spot: string, roomId: string | null = 'room-taproom', asTyped = false): string => whereIs(site, { ...site.devices[0], place: { type: 'room', roomId, spot } }, asTyped);
    expect(where('Ceiling, above the bar')).toBe('Taproom, ceiling, above the bar');
    expect(where('Ceiling, above the bar', null)).toBe('Ceiling, above the bar');
    expect(where('Ceiling, above the bar', 'room-taproom', true)).toBe('Taproom, Ceiling, above the bar');
    expect(where('Ceiling')).toBe('Taproom, ceiling');
    for (const name of ['Truss 3', 'Kev’s desk', 'Front Row', 'Overhead door', 'TV wall']) expect(where(name)).toBe(`Taproom, ${name}`);
    expect(where('')).toBe('Taproom');
    expect(where('', null)).toBe('Not placed yet');
  });
  it('reads hardware addresses however they are written', () => {
    expect(['00-00-5E-00-53-0B', '0000.5e00.530b', '0:0:5e:0:53:b', '00005E00530B', 'nope', '00:00:5e:00:53'].map(tidyMac)).toEqual([...Array(4).fill('00:00:5e:00:53:0b'), '', '']);
  });
  it('makes ids that do not repeat', () => {
    expect(new Set(Array.from({ length: 5000 }, () => newId('d'))).size).toBe(5000);
  });
});
