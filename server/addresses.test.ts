import type { FastifyRequest } from 'fastify';
import type { NetworkInterfaceInfo } from 'node:os';
import { describe, expect, it } from 'vitest';
import { linkBase, listAddresses, reachable } from './addresses.ts';
import { hello } from './hello.ts';

const v4 = (address: string, internal = false): NetworkInterfaceInfo => ({ address, internal, family: 'IPv4', netmask: '255.255.255.0', mac: '00:00:5e:00:53:01', cidr: `${address}/24` });
const v6 = (address: string): NetworkInterfaceInfo => ({ address, internal: false, family: 'IPv6', netmask: 'ffff::', mac: '00:00:5e:00:53:01', cidr: null, scopeid: 0 });
const adapters = () => ({
  lo: [v4('127.0.0.1', true)], docker0: [v4('172.17.0.1')], 'br-1234567890ab': [v4('172.18.0.1')], tailscale0: [v4('100.64.0.9')], veth123: [v4('172.19.0.1')],
  enp3s0: [v4('10.20.0.5'), v6('fe80::5')], wlan0: [v4('10.20.1.5')], usb0: [v4('169.254.1.1')], 'vEthernet (WSL)': [v4('172.20.0.1')],
});
const list = (host: string): string[] => listAddresses({ host, port: 4870, adapters });

describe('where Farend can be opened', () => {
  it('lists only this computer until other devices are let in', () => {
    for (const host of ['127.0.0.1', '::1', 'localhost']) expect(list(host)).toEqual(['http://localhost:4870']);
  });
  it('lists real networks first, then VPNs, and leaves out what nobody else can reach', () => {
    for (const host of ['0.0.0.0', '::']) expect(list(host)).toEqual(['http://10.20.0.5:4870', 'http://10.20.1.5:4870', 'http://100.64.0.9:4870', 'http://localhost:4870']);
  });
  it('lists one address when it was given one', () => {
    expect(list('10.20.0.5')).toEqual(['http://10.20.0.5:4870']);
    expect(list('fd00::5')).toEqual(['http://[fd00::5]:4870']);
    expect(reachable(list('0.0.0.0'))).not.toContain('http://localhost:4870');
  });
});

describe('the start of a shared link', () => {
  const from = (host: string, publicUrl = '', addresses = list('0.0.0.0'), protocol = 'http'): string => linkBase({ protocol, host } as FastifyRequest, publicUrl, addresses);
  it('uses the address someone set', () => {
    expect(from('localhost:4870', 'https://farend.example/closet/')).toBe('https://farend.example/closet');
  });
  it('uses the address they are on, if others could use it too', () => {
    expect(from('nas.local:4870')).toBe('http://nas.local:4870');
    expect(from('farend.example', '', [], 'https')).toBe('https://farend.example');
  });
  it('swaps this computer’s own name for one that works from a phone', () => {
    expect(from('localhost:4870')).toBe('http://10.20.0.5:4870');
    expect(from('127.0.0.1:4870')).toBe('http://10.20.0.5:4870');
    expect(from('localhost:4870', '', list('127.0.0.1'))).toBe('http://localhost:4870'); // nothing better to offer
  });
  it('never repeats a host that isn’t one', () => {
    for (const odd of ['', 'a b', '"><script>', 'evil.example/path?x=']) expect(from(odd)).toMatch(/^http:\/\/[\w.:-]+$/);
  });
});

describe('the start message', () => {
  const show = (host: string, setupCode: string | null, addresses = list(host)): string => hello({ host, setupCode, addresses, dataDir: '/srv/farend' });
  it('says where to open it, the code, and how to let others in', () => {
    const text = show('127.0.0.1', 'ABCD-EFGH-JKMN');
    for (const part of ['http://localhost:4870', 'the code is ABCD-EFGH-JKMN', 'FAREND_HOST=0.0.0.0', '/srv/farend']) expect(text).toContain(part);
  });
  it('lists the addresses for other devices once they are let in', () => {
    const text = show('0.0.0.0', null);
    expect(text).toContain('On other devices:  http://10.20.0.5:4870');
    expect(text).not.toMatch(/FAREND_HOST|code/);
  });
  it('doesn’t tell someone with a web server in front of it to let the whole network in as well', () => {
    const text = hello({ host: '127.0.0.1', setupCode: 'ABCD-EFGH-JKMN', addresses: list('127.0.0.1'), dataDir: '/srv/farend', trustProxy: () => true });
    for (const part of ['http://localhost:4870', 'the code is ABCD-EFGH-JKMN', 'through the web server in front of it']) expect(text).toContain(part);
    expect(text).not.toMatch(/FAREND_HOST|Only this computer/);
  });
  it('doesn’t offer addresses that only work inside a container', () => {
    const text = show('0.0.0.0', null, listAddresses({ host: '0.0.0.0', port: 4870, adapters: () => ({}) }));
    expect(text).toContain('Other devices can open it too');
    expect(text).not.toContain('Only this computer');
  });
});
