import { describe, expect, it } from 'vitest';
import { isGroupMac, isPrivateMac, sameBlock, sharedBy } from './mac.ts';

describe('hardware addresses', () => {
  it('spots the made-up addresses phones use, but not the ones virtual machines always have', () => {
    expect(['da:a1:19:00:00:01', '02:00:5e:00:53:01', 'f6:00:5e:00:53:01', '0e:00:5e:00:53:01'].map(isPrivateMac)).toEqual([true, true, true, true]);
    expect(['00:00:5e:00:53:01', 'fc:00:5e:00:53:01', ''].map(isPrivateMac)).toEqual([false, false, false]);
    expect(['52:54:00:00:53:01', '02:42:ac:11:00:02'].map(isPrivateMac)).toEqual([false, false]); // QEMU and Docker: these never change
  });
  it('knows addresses that stand for a group of devices', () => {
    expect(['ff:ff:ff:ff:ff:ff', '01:00:5e:00:00:fb', '33:33:00:00:00:01'].map(isGroupMac)).toEqual([true, true, true]);
    expect(isGroupMac('00:00:5e:00:53:01')).toBe(false);
  });
  it('can tell when two addresses could belong to one device', () => {
    expect(sameBlock('00:00:5e:00:53:01', '00:00:5e:00:53:7f')).toBe(true);
    expect(sameBlock('00:00:5e:00:53:01', '02:00:5e:00:53:01')).toBe(true); // access points make up an address for each network they offer
    expect(sameBlock('00:00:5e:00:53:01', '00:00:0c:00:53:01')).toBe(false);
  });
  it('recognises an address that two routers take turns to hold', () => {
    expect(sharedBy('00:00:5e:00:01:0a')).toBe('VRRP');
    expect(sharedBy('00:00:5e:00:02:0a')).toBe('VRRP');
    expect(sharedBy('00:00:0c:07:ac:01')).toBe('HSRP');
    expect(sharedBy('00:00:0c:9f:f0:01')).toBe('HSRP');
    expect(sharedBy('00:07:b4:00:01:02')).toBe('GLBP');
    expect(['00:00:5e:00:53:01', '00:00:0c:01:02:03', ''].map(sharedBy)).toEqual(['', '', '']);
  });
});
