import { describe, expect, it } from 'vitest';
import { LIBRARY } from './library/index.ts';
import { canAnswer, poeText, runsOnPoe } from './lookup.ts';
import { makeGroup, makeTemplate } from './make.ts';
import type { DeviceKind, PortGroup } from './schema.ts';

describe('who gives power over the cable and who takes it', () => {
  const jack = (id: string, more: Partial<PortGroup> = {}): PortGroup => makeGroup({ id, kind: 'rj45', count: 1, poe: 'at', ...more });
  const make = (kind: DeviceKind, groups: PortGroup[]) => makeTemplate({ id: 'x', maker: '', model: 'X', kind, groups });
  it('says a switch gives it', () => {
    const t = make('switch', [jack('lan')]);
    expect(poeText(t, t.groups[0])).toBe('PoE+, up to 30 W');
    expect(runsOnPoe(t, t.groups[0])).toBe(false);
  });
  it('says a camera runs on it', () => {
    const t = make('camera', [jack('lan')]);
    expect(poeText(t, t.groups[0])).toBe('Runs on PoE+');
  });
  it('knows which jack is which on an access point that hands it on', () => {
    const t = make('access-point', [jack('up', { role: 'uplink' }), jack('out', { poe: 'af' })]);
    expect(t.groups.map((g) => poeText(t, g))).toEqual(['Runs on PoE+', 'PoE, up to 15 W']);
  });
  it('says nothing about a jack without it, or one that only passes a cable on', () => {
    const plain = make('camera', [jack('lan', { poe: 'none' })]);
    const panel = make('patch-panel', [jack('p')]);
    expect(poeText(plain, plain.groups[0])).toBe('');
    expect(poeText(panel, panel.groups[0])).toBe('');
  });
  it('never says of anything in the library that it runs on the power it gives', () => {
    const wrong = LIBRARY.filter((t) => ['phone', 'camera', 'access-point', 'sensor', 'door'].includes(t.kind) && t.groups.some((g) => g.poe !== 'none') && !t.groups.some((g) => runsOnPoe(t, g)));
    expect(wrong.map((t) => t.id)).toEqual([]);
  });
});

describe('what can answer on the network', () => {
  const socket = makeGroup({ id: 'net', kind: 'rj45', count: 1 });
  const says = (kind: DeviceKind, groups: PortGroup[] = [], written: { ip?: string; mac?: string } = {}): boolean =>
    canAnswer({ kind, ip: '', mac: '', ...written }, makeTemplate({ id: 'x', maker: '', model: 'X', kind, groups }));
  it('is never a patch panel or a bit of rack, whatever somebody wrote down', () => {
    for (const kind of ['patch-panel', 'cable-manager', 'shelf', 'blank'] as const) expect([kind, says(kind, [socket], { ip: '10.20.0.9' })]).toEqual([kind, false]);
  });
  it('is a power strip or a battery backup with a network socket, or with an address', () => {
    for (const kind of ['pdu', 'ups'] as const)
      expect([kind, says(kind), says(kind, [socket]), says(kind, [], { ip: '10.20.0.9' }), says(kind, [], { mac: '00:00:5e:00:53:09' })]).toEqual([kind, false, true, true, true]);
  });
  it('is anything else, with or without a socket', () => {
    expect([says('laptop'), says('mobile'), says('camera'), says('switch', [socket])]).toEqual([true, true, true, true]);
  });
});
