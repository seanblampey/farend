import { describe, expect, it } from 'vitest';
import type { Device, Host } from '../schema.ts';
import { deviceLive, matchHosts } from './match.ts';
import { hostTitle, hostnameOf, mainIp, plainIp, plainName } from './names.ts';
import { device, host, live, mac, siteOf } from './test-kit.ts';

const pairs = (devices: Device[], hosts: Host[]): Record<string, string> =>
  Object.fromEntries([...matchHosts(siteOf(devices), live({ hosts })).host].map(([id, h]) => [id, h.key]));

describe('matching recorded devices with hosts on the network', () => {
  it('goes by hardware address first, however either side writes it', () => {
    const till = device('till', 'till', { mac: '00-00-5E-00-53-01', ip: '10.20.0.5' });
    const [a, b] = [host({ mac: mac(1), ips: ['10.20.0.99'] }), host({ mac: mac(2), ips: ['10.20.0.5'] })];
    expect(pairs([till], [b, a])).toEqual({ till: a.key }); // even though something else now has its address
  });
  it('then by IP address', () => {
    const h = host({ ips: ['10.20.0.5'] });
    expect(pairs([device('till', 'till', { ip: '10.20.0.5' })], [h])).toEqual({ till: h.key });
    expect(pairs([device('till', 'till', { ip: '10.20.0.5', mac: mac(1) })], [h])).toEqual({ till: h.key }); // no hardware address to disagree with
    const six = host({ mac: mac(3), ips: ['fe80::1%eth0', '2001:db8:0:0::5'] });
    expect(pairs([device('nas', 'storage', { ip: '2001:db8::5' })], [six])).toEqual({ nas: six.key });
  });
  it('does not mistake a different machine that took the address for the recorded one', () => {
    const till = device('till', 'till', { ip: '10.20.0.5', mac: mac(1) });
    expect(pairs([till], [host({ mac: mac(2), ips: ['10.20.0.5'] })])).toEqual({});
  });
  it('allows for gear that changes its own hardware address, but not for a visitor’s phone that picked up the address', () => {
    const laptop = device('laptop', 'laptop', { ip: '10.20.0.5', mac: mac(1) });
    const now = host({ mac: '02:00:5e:00:53:02', ips: ['10.20.0.5'], privateMac: true, kind: 'laptop' });
    expect(pairs([laptop], [now])).toEqual({ laptop: now.key });
    const printer = device('printer', 'printer', { ip: '10.20.0.5' });
    expect(pairs([printer], [{ ...now, kind: 'mobile' }])).toEqual({});
    expect(pairs([printer], [now])).toEqual({ printer: now.key });
  });
  it('then by a distinctive name, ignoring case, spaces, punctuation and the domain', () => {
    const h = host({ mac: mac(7), ips: ['10.20.0.7'], name: 'TILL-3.sbc.local' });
    expect(pairs([device('d', 'till', { name: 'Till 3' })], [h])).toEqual({ d: h.key });
    expect(pairs([device('d', 'till', { name: 'Beer garden', hostname: 'till3' })], [h])).toEqual({ d: h.key });
    const known = host({ mac: mac(8), names: [{ source: 'netbios', name: 'BREW_SERVER' }] });
    expect(pairs([device('d', 'server', { name: 'Brew server' })], [known])).toEqual({ d: known.key });
  });
  it('does not trust names that gear has out of the box, or that two things share', () => {
    expect(pairs([device('d', 'mobile', { name: 'iPhone' })], [host({ mac: mac(1), name: 'iPhone' })])).toEqual({});
    expect(pairs([device('d', 'printer', { name: 'Printer' })], [host({ mac: mac(1), name: 'printer.local' })])).toEqual({});
    const twins = [host({ mac: mac(1), name: 'taproom' }), host({ mac: mac(2), name: 'taproom' })];
    expect(pairs([device('d', 'tv', { name: 'Taproom' })], twins)).toEqual({});
    expect(pairs([device('d', 'tv', { name: 'Taproom' })], [twins[0], { ...twins[1], online: false }])).toEqual({ d: twins[0].key }); // the other one has gone
    expect(pairs([device('a', 'tv', { name: 'Taproom' }), device('b', 'speaker', { name: 'taproom' })], [twins[0]])).toEqual({});
    expect(pairs([device('p', 'patch-panel', { name: 'Taproom' })], [twins[0]])).toEqual({}); // nothing answers for a patch panel
    expect(pairs([device('d', 'other', { name: '10.20.0.5' })], [host({ mac: mac(1), name: '10.20.0.5' })])).toEqual({}); // an address is not a name
  });
  it('goes by the device’s own id on a page shared by code, where addresses are left out and two things may have one name', () => {
    const trimmed = [host({ key: 'b', name: 'Camera' }), host({ key: 'a', name: 'Camera' }), host({ key: 'h3', name: 'Firewall' })];
    expect(pairs([device('a', 'camera', { name: 'Camera' }), device('b', 'camera', { name: 'Camera' }), device('fw', 'firewall', { name: 'Firewall' })], trimmed)).toEqual({ a: 'a', b: 'b' });
  });
  it('never pairs one host with two devices or one device with two hosts', () => {
    const twice = [device('a', 'till', { mac: mac(1) }), device('b', 'till', { mac: mac(1), ip: '10.20.0.5' })];
    expect(pairs(twice, [host({ mac: mac(1), ips: ['10.20.0.5'] })])).toEqual({ b: keyFor(1) }); // the closer of the two
    const router = host({ mac: mac(9), ips: ['10.20.0.1', '10.30.0.1'] });
    expect(pairs([device('a', 'router', { ip: '10.20.0.1' }), device('b', 'router', { ip: '10.30.0.1' })], [router])).toEqual({ a: router.key });
    const both = [host({ mac: mac(4), ips: ['10.20.0.5'], online: false }), host({ mac: mac(5), ips: ['10.20.0.5'] })];
    expect(pairs([device('a', 'till', { ip: '10.20.0.5' })], both)).toEqual({ a: both[1].key }); // whoever has the address now
  });
  it('works each pair of record and network out only once', () => {
    const site = siteOf([device('a', 'till', { mac: mac(1) })]);
    const now = live({ hosts: [host({ mac: mac(1) })] });
    expect(matchHosts(site, now)).toBe(matchHosts(site, now));
    expect(matchHosts({ ...site }, now)).not.toBe(matchHosts(site, now));
  });
});

const keyFor = (n: number): string => mac(n).replaceAll(':', '-');

describe('how a device is doing', () => {
  it('is up, quiet, or unknown', () => {
    const site = siteOf([device('a', 'till', { mac: mac(1) }), device('b', 'till', { mac: mac(2) }), device('c', 'till')]);
    const now = live({ hosts: [host({ mac: mac(1) }), host({ mac: mac(2), online: false })] });
    expect(['a', 'b', 'c', 'nobody'].map((id) => deviceLive(site, now, id).state)).toEqual(['up', 'quiet', 'unknown', 'unknown']);
    expect(deviceLive(site, now, 'b').host?.mac).toBe(mac(2));
  });
});

describe('names and addresses', () => {
  it('boils different spellings down to one', () => {
    expect(['2001:DB8::1', '2001:db8:0::1', 'fe80::1%eth0', '::ffff:10.0.0.5', ' 10.0.0.5 ', 'nope', ''].map(plainIp)).toEqual(['2001:db8:0:0:0:0:0:1', '2001:db8:0:0:0:0:0:1', 'fe80:0:0:0:0:0:0:1', '10.0.0.5', '10.0.0.5', '', '']);
    expect(['TILL-3.sbc.local', 'Till 3', 'Manager’s computer', '10.0.0.5', ' '].map(plainName)).toEqual(['till3', 'till3', 'managerscomputer', '', '']);
  });
  it('picks the address worth writing down', () => {
    expect(mainIp(host({ ips: ['fe80::1', '169.254.3.4', '2001:db8::5', '10.20.0.5'] }))).toBe('10.20.0.5');
    expect(mainIp(host({ ips: ['fe80::1', '2001:db8::5'] }))).toBe('2001:db8::5');
    expect(mainIp(host({ ips: ['fe80::1%eth0', 'junk'] }))).toBe('');
  });
  it('always finds something to call a host', () => {
    expect(hostTitle(host({ mac: mac(1), name: 'till-9.sbc.local' }))).toBe('till-9');
    expect(hostTitle(host({ mac: mac(1), name: 'Barrel room sensor' }))).toBe('Barrel room sensor');
    expect(hostTitle(host({ mac: mac(1), maker: 'Sample Camera Co', model: 'Dome 4' }))).toBe('Sample Camera Co Dome 4');
    expect(hostTitle(host({ ips: ['10.20.0.77'], kind: 'camera' }))).toBe('Camera at 10.20.0.77');
    expect(hostTitle(host({ mac: mac(1), name: ' . ' }))).toBe(`Device ${mac(1)}`);
  });
  it('prefers a real hostname over a friendly name when filling in the hostname', () => {
    expect(hostnameOf(host({ name: 'Barrel room sensor', names: [{ source: 'mdns', name: 'Barrel room sensor' }, { source: 'dns', name: 'barrel-sensor.sbc.local' }] }))).toBe('barrel-sensor');
    expect(hostnameOf(host({ name: 'Barrel room sensor' }))).toBe('Barrel room sensor');
    expect(hostnameOf(host({ name: '10.0.0.5' }))).toBe('');
  });
});

describe('a report as awkward as can be', () => {
  it('finds out who is who just as quickly', () => {
    // One sign that unfolds into 18 letters, over and over, in every name a device may have, and addresses that many of them claim.
    const names = Array.from({ length: 32 }, (_, i) => ({ source: 'mdns' as const, name: `${i}${'\ufdfa'.repeat(198)}` }));
    const ips = Array.from({ length: 64 }, (_, i) => `10.20.0.${i + 1}`);
    const hosts = Array.from({ length: 300 }, (_, i) => host({ key: `h${i}`, ips, names, online: i > 5 }));
    const devices = Array.from({ length: 200 }, (_, i) => device(`d${i}`, 'computer', { ip: ips[i % 8] }));
    const from = performance.now();
    expect(Object.keys(pairs(devices, hosts))).toHaveLength(200);
    expect(performance.now() - from).toBeLessThan(1000); // it took a minute when every name was unfolded again for every pair
  });

  it('gives an address that has had many owners to the one that has it now', () => {
    const had = (i: number, p: Partial<Host> = {}): Host => host({ key: `h${i}`, ips: ['10.20.0.50'], online: false, lastSeen: `2026-11-${String(1 + (i % 28)).padStart(2, '0')}T00:00:00.000Z`, ...p });
    const many = Array.from({ length: 400 }, (_, i) => had(i));
    expect(pairs([device('till', 'till', { ip: '10.20.0.50' })], [...many, had(400, { online: true }), had(401)])).toEqual({ till: 'h400' });
    expect(pairs([device('till', 'till', { ip: '10.20.0.50' })], [...many, had(400, { lastSeen: '2026-12-01T00:00:00.000Z' }), had(401)])).toEqual({ till: 'h400' });
  });
});
