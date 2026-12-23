import { describe, expect, it } from 'vitest';
import { privateResolvers } from './system.ts';

describe('choosing name servers', () => {
  it('only ever asks ones on private addresses, so nothing about a network is sent to the internet', () => {
    expect(privateResolvers(['10.20.0.1', '203.0.113.8', '192.168.1.1:5353', '198.51.100.1:53', '127.0.0.53', '100.100.100.100', '[fe80::1%eth0]:53', 'fd00::53', '::1', '2001:4860:4860::8888', '[2606:4700::1111]:53']))
      .toEqual(['10.20.0.1', '192.168.1.1:5353', '127.0.0.53', '100.100.100.100', '[fe80::1%eth0]:53', 'fd00::53', '::1']);
  });
});
