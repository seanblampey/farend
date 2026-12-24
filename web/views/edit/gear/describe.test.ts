import { describe as group, expect, it } from 'vitest';
import { faceplate, portsOf } from '../../../../shared/faceplate.ts';
import { LIBRARY, standIn } from '../../../../shared/library/index.ts';
import { DeviceKind, Template } from '../../../../shared/schema.ts';
import { takesPower } from '../../../../shared/words.ts';
import { asks, describe, describedName, fromTyped, sideToShow, socketSide, startWith, switchKind, type Answers } from './describe.ts';

const make = (p: Partial<Answers> & { kind: DeviceKind }): Template => describe({ ...startWith(p.kind), ...p }, 't_test');

group('describing equipment', () => {
  it('starts from the usual size for each kind, and every start is a complete type', () => {
    for (const kind of DeviceKind.options) {
      const t = make({ kind });
      expect(Template.parse(t), kind).toEqual(t);
      expect(t.custom).toBe(true);
      expect(t.kind).toBe(kind);
    }
  });
  it('names it from the answers until someone types a model', () => {
    expect(make({ kind: 'switch', ports: 24, poe: 'at', form: 'rack' }).model).toBe('24-port PoE switch');
    expect(make({ kind: 'switch', ports: 5, poe: 'none' }).model).toBe('5-port switch');
    expect(make({ kind: 'patch-panel', ports: 12, inches: 10 }).model).toBe('12-port patch panel, 10-inch');
    expect(make({ kind: 'ups', outlets: 8, units: 3 }).model).toBe('8-outlet battery backup, 3 units');
    expect(make({ kind: 'access-point' }).model).toBe('Wi-Fi access point');
    expect(make({ kind: 'server', ports: 4 }).model).toBe('Server');
    expect(make({ kind: 'modem', ports: 4 }).model).toBe('4-port internet box');
    expect(make({ kind: 'tv', ports: 1 }).model).toBe('TV or streamer');
    expect(make({ kind: 'shelf', units: 2 }).model).toBe('Shelf, 2 units');
    expect(make({ kind: 'switch', model: '  GS-8 ' }).model).toBe('GS-8');
  });
  it('keeps the port ids the library uses, so cables stay plugged in when the type changes', () => {
    expect([...portsOf(make({ kind: 'switch', ports: 48 })).keys()]).toContain('lan-48');
    expect([...portsOf(make({ kind: 'patch-panel', ports: 24 })).keys()]).toContain('p-24');
    expect([...portsOf(make({ kind: 'firewall', ports: 5, slots: 0 })).keys()]).toEqual(['wan-1', 'lan-1', 'lan-2', 'lan-3', 'lan-4', 'dc-1']);
  });
  it('has somewhere for its power to come in, the way the everyday ones do', () => {
    const power = (p: Partial<Answers> & { kind: DeviceKind }) => make(p).groups.filter((g) => takesPower(g.kind)).map((g) => `${g.kind} ${g.count} ${g.face}`);
    for (const kind of DeviceKind.options) expect(power({ kind }), kind).toEqual(standIn(kind).groups.filter((g) => takesPower(g.kind)).map((g) => `${g.kind} ${g.count} ${g.face}`));
    expect(power({ kind: 'switch', form: 'rack' })).toEqual(['inlet 1 rear']);
    expect(power({ kind: 'server', form: 'desktop' })).toEqual(['inlet 1 rear']);
    expect(power({ kind: 'server' })).toEqual(['inlet 2 rear']);
    // A camera gets its power through its network lead, until someone says it doesn't.
    expect([power({ kind: 'camera' }), power({ kind: 'camera', poe: 'none' })]).toEqual([[], ['dc 1 rear']]);
    expect(power({ kind: 'patch-panel' })).toEqual([]);
    // A phone or tablet charges by itself. One on an adapter gets a network jack, and still no power.
    expect([startWith('mobile').ports, make({ kind: 'mobile' }).groups, make({ kind: 'mobile', ports: 1 }).groups.map((g) => g.id)]).toEqual([0, [], ['lan']]);
  });
  it('is no smaller than its sockets, and about the size of others like it', () => {
    expect(make({ kind: 'switch', ports: 5 })).toMatchObject({ width: 100, height: 26 });
    expect(make({ kind: 'storage', form: 'desktop', ports: 4 })).toMatchObject({ width: 168, height: 165 });
    expect(make({ kind: 'server', form: 'desktop' }).height).toBeGreaterThan(100);
    expect(make({ kind: 'pdu', form: 'desktop', outlets: 12 }).width).toBeGreaterThan(12 * 26);
  });
  it('puts speed and PoE on the ports', () => {
    const t = make({ kind: 'switch', ports: 8, speed: 2500, poe: 'bt' });
    expect(t.groups[0]).toMatchObject({ count: 8, speed: 2500, poe: 'bt', role: 'lan' });
    expect(make({ kind: 'server', poe: 'at' }).groups[0].poe).toBe('none');
    // Nobody knows how fast a till goes until they look, and saying 1 Gb would have it called slow.
    expect(startWith('till').speed).toBeNull();
    expect(make({ kind: 'till' }).groups[0].speed).toBeNull();
    expect(make({ kind: 'ups', ports: 1 }).groups.find((g) => g.kind === 'rj45')?.speed).toBe(100);
  });
  it('draws every port inside the face without overlaps, whatever the answers', () => {
    const wrong: string[] = [];
    for (const kind of ['switch', 'router', 'firewall', 'patch-panel', 'server', 'modem', 'ups', 'pdu', 'camera'] as const) {
      for (const form of asks(kind).forms) for (const inches of [19, 10] as const) for (const units of [1, 2]) for (const ports of [0, 1, 5, 8, 12, 16, 24, 48, 96]) for (const slots of [0, 2, 12]) {
        const t = make({ kind, form, inches, units, ports, slots, outlets: Math.min(24, ports) });
        for (const side of [faceplate(t).front, faceplate(t).rear]) side.forEach((p, i) => {
          const inside = p.x >= -0.01 && p.x + p.w <= t.width + 0.01 && p.y >= 0 && p.y + p.h <= t.height + 0.01;
          const clear = side.slice(i + 1).every((o) => p.x + p.w <= o.x + 0.02 || o.x + o.w <= p.x + 0.02 || p.y + p.h <= o.y + 0.02 || o.y + o.h <= p.y + 0.02);
          if (!inside || !clear) wrong.push(`${kind} ${form} ${inches}in ${units}u ${ports}+${slots}: ${p.id}`);
        });
      }
    }
    expect(wrong).toEqual([]);
  });
  it('grows a small box to hold its sockets', () => {
    expect(make({ kind: 'switch', form: 'desktop', ports: 24 }).width).toBeGreaterThan(make({ kind: 'switch', form: 'desktop', ports: 5 }).width);
  });
  it('takes the usual answers when the kind changes, and keeps the maker and model', () => {
    const a = switchKind({ ...startWith('switch'), maker: 'Acme', model: 'X1' }, 'camera');
    expect(a).toMatchObject({ kind: 'camera', maker: 'Acme', model: 'X1', form: 'wall', slots: 0 });
    expect(describedName({ ...a, model: '' })).toBe('Camera');
  });
});

it('shows the side of a box that has its sockets', () => {
  const type = (model: string) => LIBRARY.find((t) => t.model === model) as Template;
  expect(sideToShow(type('Firebox T45'))).toBe('rear');
  expect(sideToShow(type('USW-24-PoE'))).toBe('front');
  expect(sideToShow(type('Server'))).toBe('front');
  expect(sideToShow(type('PowerEdge R740'))).toBe('front');
  expect(sideToShow(type('DS220+'))).toBe('rear');
  expect(sideToShow(type('U6-Lite'))).toBe('rear');
  expect(sideToShow(type('U6-IW'))).toBe('front');
  expect(sideToShow(make({ kind: 'ups' }))).toBe('rear');
  expect(sideToShow(make({ kind: 'pdu' }))).toBe('front');
  expect(socketSide(make({ kind: 'shelf' }))).toBe('front');
});

it('starts from what was typed in the search', () => {
  const makers = ['Netgear', 'Cisco', 'Cisco Meraki'];
  expect(fromTyped('Netgear GS724T', null, makers)).toMatchObject({ maker: 'Netgear', model: 'GS724T', kind: 'switch' });
  expect(fromTyped('cisco meraki MX5', null, makers)).toMatchObject({ maker: 'Cisco Meraki', model: 'MX5' });
  expect(fromTyped('netgear 8 port poe switch', null, makers)).toMatchObject({ maker: 'Netgear', model: '', ports: 8, poe: 'at', kind: 'switch' });
  expect(fromTyped('patch panel', null, makers)).toMatchObject({ kind: 'patch-panel', model: '', maker: '' });
  expect(fromTyped('XR-9', 'router', makers)).toMatchObject({ kind: 'router', model: 'XR-9' });
  expect(fromTyped('', null, makers)).toEqual(startWith('switch'));
});
