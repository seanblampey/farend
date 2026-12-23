import { describe, expect, it } from 'vitest';
import { emptyLive, makeDevice, makeSite, makeTemplate } from '../../../../shared/make.ts';
import type { DeviceKind, Host, Place, Site, SiteLive } from '../../../../shared/schema.ts';
import { consolesOn, switchesOn } from './found.ts';

const host = (ip: string, kind: DeviceKind, p: Partial<Host> = {}): Host => ({
  key: `ip-${ip}`, mac: '', ips: [ip], name: '', names: [], maker: '', model: '', system: '', kind, confidence: 1, because: [], services: [], link: '',
  online: true, rtt: 1, privateMac: false, wifiVia: '', firstSeen: '2026-01-01T00:00:00.000Z', lastSeen: '2026-01-01T00:00:00.000Z', ...p,
});
const live = (...hosts: Host[]): SiteLive => ({ ...emptyLive('s_1'), hosts });
const cisco = makeTemplate({ id: 'cisco-x', maker: 'Cisco', model: 'CBS250-24P', kind: 'switch' });
const gateway = makeTemplate({ id: 'ubnt-ucg-ultra', maker: 'Ubiquiti', model: 'UCG-Ultra', kind: 'firewall' });
const place: Place = { type: 'room', roomId: null, spot: '' };
const site = (p: Partial<Site> = {}): Site => makeSite({ name: 'Saltbush', templates: { [cisco.id]: cisco, [gateway.id]: gateway }, ...p });

describe('switches to try a login on', () => {
  it('puts switches first, in the order people count, and calls them what the record does', () => {
    const s = site({ devices: [makeDevice({ name: 'Core switch', templateId: cisco.id, kind: 'switch', place, ip: '10.20.0.2' })] });
    expect(switchesOn(s, live(host('10.20.0.1', 'router', { name: 'gw' }), host('10.20.0.10', 'switch', { name: 'bar-sw' }), host('10.20.0.2', 'switch', { name: 'sw01' }), host('10.20.0.30', 'printer'))))
      .toEqual([{ ip: '10.20.0.2', name: 'Core switch' }, { ip: '10.20.0.10', name: 'bar-sw' }, { ip: '10.20.0.1', name: 'gw' }]);
  });
  it('puts ones that have gone quiet, or were only written down, after the rest', () => {
    const s = site({ devices: [makeDevice({ name: 'Shed switch', templateId: cisco.id, kind: 'switch', place, ip: '10.20.0.3' })] });
    expect(switchesOn(s, live(host('10.20.0.2', 'switch', { name: 'old', online: false }), host('10.20.0.9', 'switch', { name: 'new' }))).map((x) => x.name)).toEqual(['new', 'old', 'Shed switch']);
  });
  it('has nothing to offer before the first scan of an empty record', () => { expect(switchesOn(site(), live())).toEqual([]); });
});

describe('UniFi consoles', () => {
  const seen = (model: string, kind: DeviceKind = 'router', p: Partial<Host> = {}) => host('10.20.0.1', kind, { maker: 'Ubiquiti', model, name: 'gw', ...p });
  it.each([seen('UCG-Ultra'), seen('Cloud Gateway Ultra', 'firewall'), seen('UDM-Pro'), seen(''), seen('UCK-G2-Plus', 'controller')])('knows one when it sees it: $model', (h) => {
    expect(consolesOn(site(), live(h))).toEqual([{ ip: '10.20.0.1', name: 'gw' }]);
  });
  it.each([seen('UXG-Lite'), seen('UNVR', 'recorder'), seen('USW-24-PoE', 'switch'), seen('U6-Pro', 'access-point'), host('10.20.0.1', 'router', { maker: 'MikroTik' })])('leaves out what can’t make a key: $model', (h) => {
    expect(consolesOn(site(), live(h))).toEqual([]);
  });
  it('uses the address on this side of a gateway, not the one out on the internet', () => {
    expect(consolesOn(site(), live(seen('UCG-Ultra', 'router', { ips: ['203.0.113.9', 'fe80::1', '10.20.0.1'] })))[0].ip).toBe('10.20.0.1');
  });
  it('knows one that is only in the record', () => {
    expect(consolesOn(site({ devices: [makeDevice({ name: 'Gateway', templateId: gateway.id, kind: 'firewall', place, ip: '10.20.0.1' })] }), live())).toEqual([{ ip: '10.20.0.1', name: 'Gateway' }]);
  });
});
