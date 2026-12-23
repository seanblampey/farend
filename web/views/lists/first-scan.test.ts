import { describe, expect, it } from 'vitest';
import type { NetworkChoice } from '../../../shared/schema.ts';
import { firstScan } from './first-scan.ts';

const net = (cidr: string, p: Partial<NetworkChoice> = {}): NetworkChoice => ({ adapter: 'Ethernet', ip: cidr.replace(/0\/\d+$/, '10'), cidr, gateway: '', size: 256, type: 'wired', suggested: true, ...p });
const login = { id: 'c1', name: 'Brewery switches', type: 'snmp2', createdAt: '2026-12-01T01:00:00.000Z' } as unknown as Parameters<typeof firstScan>[1][number];

describe('where the first scan looks', () => {
  it('starts with the network the scanner suggests, and with any login already saved', () => {
    expect(firstScan([net('10.20.0.0/24'), net('10.30.0.0/24', { suggested: false, type: 'virtual' })], [login])).toEqual({
      where: 'Wired, 10.20.0.0/24', request: { targets: ['10.20.0.0/24'], speed: 'normal', services: true, credentialIds: ['c1'] },
    });
  });
  it('looks at every suggested network', () => {
    expect(firstScan([net('10.20.0.0/24'), net('10.30.0.0/24', { type: 'wifi' })], [])?.where).toBe('10.20.0.0/24 and 10.30.0.0/24');
  });
  it('leaves it to a person when there is no good guess', () => {
    expect([firstScan([], []), firstScan([net('10.20.0.0/24', { suggested: false })], []), firstScan([net('10.0.0.0/8')], [])]).toEqual([null, null, null]);
  });
});
