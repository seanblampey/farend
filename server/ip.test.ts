import { describe, expect, it } from 'vitest';
import { countAs, hostName, isLocalName, isNearby, isPublicAddress, isThisComputer, matcher, tidyAddress } from './ip.ts';

describe('addresses', () => {
  it('knows this computer in every way it can be written', () => {
    for (const a of ['127.0.0.1', '127.8.9.10', '::1', '::ffff:127.0.0.1', '::FFFF:127.0.0.1']) expect([a, isThisComputer(a)]).toEqual([a, true]);
    for (const a of ['10.0.0.1', '::ffff:10.0.0.1', '1270.0.0.1', '', undefined, 'localhost']) expect([a, isThisComputer(a)]).toEqual([a, false]);
  });

  it('tells private networks from the internet', () => {
    const near = ['10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.3.4', '100.64.0.1', 'fd12::1', 'fe80::1%eth0', '127.0.0.1'];
    const far = ['8.8.8.8', '172.32.0.1', '192.169.0.1', '100.128.0.1', '2001:db8::1', '::ffff:8.8.8.8'];
    expect(near.filter((a) => !isNearby(a) || isPublicAddress(a))).toEqual([]);
    expect(far.filter((a) => isNearby(a) || !isPublicAddress(a))).toEqual([]);
    expect(isPublicAddress('unifi.example.com')).toBe(false);
  });

  it('matches addresses and ranges, and refuses nonsense', () => {
    const is = matcher(['10.0.0.5', '172.18.0.0/16', 'fd00::/8']);
    expect(['10.0.0.5', '::ffff:10.0.0.5', '172.18.9.9', 'fd12::1'].every(is)).toBe(true);
    expect(['10.0.0.6', '172.19.0.1', 'fe80::1', '', undefined].some(is)).toBe(false);
    for (const bad of ['proxy', '10.0.0.0/33', '10.0.0.0/x', '10.0.0.0/', '']) expect(() => matcher([bad])).toThrow();
  });

  it('counts everyone on one IPv6 network together', () => {
    expect(countAs('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2::/64');
    expect(countAs('2001:0db8:0001:0002::9')).toBe('2001:db8:1:2::/64');
    expect(countAs('2001:db8::9')).toBe('2001:db8:0:0::/64');
    expect(countAs('::ffff:10.0.0.5')).toBe('10.0.0.5');
    expect(countAs('fe80::1%wlan0')).toBe('fe80:0:0:0::/64');
  });

  it('reads the name out of a Host header', () => {
    expect(['nas.local:4870', '10.0.0.5', '[::1]:4870', 'LOCALHOST'].map(hostName)).toEqual(['nas.local', '10.0.0.5', '::1', 'localhost']);
    expect(['localhost', 'localhost:4870', '127.0.0.1:80', '[::1]', 'farend.localhost'].every(isLocalName)).toBe(true);
    expect(['', 'localhost.evil.example', '127.0.0.1.evil.example', 'nas.local', '[fd00::1]:80'].some(isLocalName)).toBe(false);
    expect(tidyAddress(undefined)).toBe('');
  });
});
