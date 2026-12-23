import { describe, expect, it } from 'vitest';
import type { Cable, Device, Host, SeenLink, SwitchPort } from '../schema.ts';
import { bareJack, hostName, type BareJack } from './jack.ts';
import { CORE, CORE_HOST, cord, device, host, live, mac, port, seenLink, siteOf, view } from './test-kit.ts';

const TILL = host({ mac: mac(1), ips: ['10.20.0.131'], name: 'till-1' });
const RECORDED = device('till', 'till', { name: 'Till 1', mac: mac(1) });
const SENSOR = host({ mac: mac(2), ips: ['10.20.0.56'], name: 'Barrel room sensor' });
const PLAIN = host({ mac: mac(3), ips: ['10.20.0.57'] });

/** What is said about 'sw/lan-1', or another jack, when the core switch says this about its port 1. */
function on(p: Partial<SwitchPort>, o: { at?: string; hosts?: Host[]; devices?: Device[]; cables?: Cable[]; links?: SeenLink[]; core?: Partial<Device> } = {}): BareJack {
  const site = siteOf([{ ...CORE, ...o.core }, ...(o.devices ?? [])], { cables: o.cables ?? [] });
  const [deviceId, portId] = (o.at ?? 'sw/lan-1').split('/');
  return bareJack(site, live({ hosts: [CORE_HOST, ...(o.hosts ?? [])], switches: [view(CORE_HOST.key, [port(1, p)])], links: o.links ?? [] }), { deviceId, portId });
}

describe('a jack with no cable in the record', () => {
  it('is free when nothing is linked, and when nobody can say', () => {
    expect(on({ up: false })).toEqual({ state: 'free', title: 'Free', detail: '', on: [] });
    expect(on({ up: false }, { at: 'sw/lan-2' }).state).toBe('free');
  });
  it('is not free when it was turned off', () => {
    expect(on({ up: false, enabled: false })).toEqual({ state: 'off', title: 'Turned off', detail: '', on: [] });
    expect(on({ up: false }, { core: { ports: { 'lan-1': { label: '', vlan: '', note: '', off: true } } } }).title).toBe('Turned off');
  });
  it('names the one thing on it, by its name in the record when it has one', () => {
    const seen = { up: true, macs: [mac(1)] };
    expect(on(seen, { hosts: [TILL], devices: [RECORDED] })).toEqual({ state: 'seen', title: 'Till 1', detail: 'The switch can see it here, but no cable is recorded.', on: [{ type: 'device', id: 'till' }] });
    expect(on(seen, { hosts: [TILL] })).toMatchObject({ title: 'till-1', on: [{ type: 'host', key: TILL.key }] });
  });
  it('names what is plugged straight in when more can be seen past it', () => {
    const seen = { up: true, macs: [mac(1), mac(2), mac(3)] };
    const hosts = [TILL, SENSOR, PLAIN];
    expect(on(seen, { hosts })).toMatchObject({ title: '3 things', detail: 'The switch can see till-1, Barrel room sensor and Device at 10.20.0.57 here, but no cable is recorded.' });
    expect(on(seen, { hosts, links: [seenLink(CORE_HOST.key, 1, SENSOR.key, { confidence: 'certain' })] }).title).toBe('Barrel room sensor');
    expect(on(seen, { hosts, links: [seenLink(CORE_HOST.key, 1, SENSOR.key, { confidence: 'guess' })] }).title).toBe('3 things');
  });
  it('says there is something when that is all anybody knows', () => {
    expect(on({ up: true })).toMatchObject({ state: 'seen', title: 'Something is plugged in', on: [] });
    expect(on({ up: true }, { core: { kind: 'firewall' } }).detail).toBe('The firewall can see a link, but no cable is recorded.');
  });
  it('says which switch port has it, when it is looked at from the other end', () => {
    const from = on({ up: true, macs: [mac(1)] }, { at: 'till/lan-1', hosts: [TILL], devices: [RECORDED], links: [seenLink(CORE_HOST.key, 1, TILL.key)] });
    expect(from).toEqual({ state: 'seen', title: 'Core switch port 1', detail: 'Going by the switch it’s plugged in there, but no cable is recorded.', on: [{ type: 'port', deviceId: 'sw', portId: 'lan-1' }] });
  });
});

it('calls a host what the record calls it, then whatever it says about itself', () => {
  const now = live({ hosts: [TILL, PLAIN] });
  expect([hostName(siteOf([RECORDED]), now, TILL), hostName(siteOf([]), now, TILL), hostName(siteOf([]), now, PLAIN)]).toEqual(['Till 1', 'till-1', 'Device at 10.20.0.57']);
});
