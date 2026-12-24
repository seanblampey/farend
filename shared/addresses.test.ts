import { describe, expect, it } from 'vitest';
import { addressesIn, cidrOf, inCidr, inPlan, intToIp, ipToInt, isLoopback, isPrivateIp, planTargets, samePlace, sizeOf, touchesNetwork } from './addresses.ts';

const ips = (...targets: string[]): string[] => [...addressesIn(planTargets(targets))].map(intToIp);
const refused = (targets: string[], allow: Parameters<typeof planTargets>[1] = {}): string => planTargets(targets, allow).problem || 'allowed';

describe('IPv4 arithmetic', () => {
  it('goes there and back, and refuses things that only look like addresses', () => {
    for (const ip of ['0.0.0.0', '10.20.0.1', '192.168.255.254', '255.255.255.255']) expect(intToIp(ipToInt(ip) as number)).toBe(ip);
    for (const bad of ['', '10.20.0', '10.20.0.256', '10.20.0.1.2', '010.20.0.1', '10.20.0.-1', '1e1.0.0.1', ' 10.20.0.1', 'fe80::1']) expect(ipToInt(bad), bad).toBeNull();
  });
  it('works out networks from an address and its mask', () => {
    expect(cidrOf('10.20.0.57', '255.255.255.0')).toBe('10.20.0.0/24');
    expect(cidrOf('172.17.4.2', '255.255.0.0')).toBe('172.17.0.0/16');
    expect(cidrOf('10.20.0.9', '255.255.255.254')).toBe('10.20.0.8/31');
    expect(cidrOf('100.64.3.4', '255.255.255.255')).toBe('100.64.3.4/32');
    expect(cidrOf('10.20.0.57', '255.0.255.0')).toBe(''); // not a real mask
    expect(['10.20.0.0/24', '10.20.0.8/31', '10.20.0.8/32', '10.20.0.0/30', '10.0.0.0/8', 'nonsense'].map(sizeOf)).toEqual([254, 2, 1, 2, 16_777_214, 0]);
    expect(inCidr('10.20.0.255', '10.20.0.0/24')).toBe(true);
    expect(inCidr('10.20.1.0', '10.20.0.0/24')).toBe(false);
    expect(inCidr('200.1.1.1', '128.0.0.0/1')).toBe(true);
  });
  it('knows private addresses from public ones', () => {
    for (const ip of ['10.0.0.1', '172.16.0.1', '172.31.255.254', '192.168.1.1', '169.254.7.7', '100.64.0.1', '100.127.255.254', '127.0.1.1']) expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '172.32.0.1', '172.15.255.255', '192.169.0.1', '100.128.0.1', '11.0.0.1', '1.1.1.1']) expect(isPrivateIp(ip), ip).toBe(false);
    expect(isLoopback('127.0.1.1')).toBe(true);
    expect(isLoopback('10.0.0.1')).toBe(false);
  });
});

describe('what people type as a place to scan', () => {
  it('reads networks, leaving out the two addresses no device can have', () => {
    expect(ips('10.20.0.0/29')).toEqual(['10.20.0.1', '10.20.0.2', '10.20.0.3', '10.20.0.4', '10.20.0.5', '10.20.0.6']);
    expect(ips('10.20.0.5/29')).toEqual(ips('10.20.0.0/29')); // people type their own address with the mask
    expect(ips('10.20.0.8/31')).toEqual(['10.20.0.8', '10.20.0.9']);
    expect(ips('10.20.0.8/32')).toEqual(['10.20.0.8']);
  });
  it('reads ranges and single addresses, however they are spaced', () => {
    expect(ips('10.0.0.10-12')).toEqual(['10.0.0.10', '10.0.0.11', '10.0.0.12']);
    expect(ips('10.0.0.254-10.0.1.1')).toEqual(['10.0.0.254', '10.0.0.255', '10.0.1.0', '10.0.1.1']);
    expect(ips(' 10.0.0.10 – 11 ')).toEqual(['10.0.0.10', '10.0.0.11']);
    expect(ips('10.0.0.5')).toEqual(['10.0.0.5']);
    expect(ips('10.0.0.5, 10.0.0.9;10.0.0.7')).toEqual(['10.0.0.5', '10.0.0.7', '10.0.0.9']);
  });
  it('counts an address once when targets overlap', () => {
    expect(ips('10.0.0.1-5', '10.0.0.4-7', '10.0.0.2')).toHaveLength(7);
    expect(planTargets(['10.0.0.0/24', '10.0.0.0/24']).count).toBe(254);
  });
  it('tidies what was asked for, and says each place once', () => {
    expect(planTargets(['10.20.0.57/24', '10.0.0.10-10.0.0.50', '10.0.0.5']).targets).toEqual(['10.20.0.0/24', '10.0.0.10-50', '10.0.0.5']);
    expect(planTargets(['10.20.0.0/24', '10.20.0.7/24, 10.20.0.0/24']).targets).toEqual(['10.20.0.0/24']);
    expect(planTargets(['10.20.0.250-10.20.1.5']).targets).toEqual(['10.20.0.250-10.20.1.5']);
  });
  it('reads its own tidied words the same way again', () => {
    for (const t of ['10.20.0.57/24', '10.20.0.10 – 10.20.0.50', '10.20.0.250-10.20.1.5', '10.20.0.8/31', '10.20.0.1-5, 10.20.0.4-9']) {
      const plan = planTargets([t]);
      expect(planTargets(plan.targets), t).toEqual(plan);
    }
  });
  it('still tells about the parts it could read when something else is wrong', () => {
    expect(planTargets(['10.20.0.0/24', 'the shed'])).toMatchObject({ targets: ['10.20.0.0/24'], count: 254, problem: 'Farend can’t scan “the shed”. Use something like 10.0.0.0/24, 10.0.0.10-50 or 10.0.0.5.' });
  });
  it('knows when two ways of writing a place mean the same one', () => {
    expect(samePlace('10.20.0.7/24', '10.20.0.0/24')).toBe(true);
    expect(samePlace('10.20.0.0/24', '10.20.0.0/25')).toBe(false);
    expect(samePlace('10.20.0.10 - 10.20.0.50', '10.20.0.10-50')).toBe(true);
    expect(samePlace('nonsense', 'nonsense ')).toBe(true);
    expect(samePlace('nonsense', '10.20.0.0/24')).toBe(false);
  });
  it('allows a /16 and no more, without ever building the full list first', () => {
    expect(planTargets(['10.20.0.0/16']).count).toBe(65_534);
    expect(planTargets(['10.20.0.0-10.20.255.255']).count).toBe(65_536);
    expect(refused(['10.0.0.0/8'])).toBe('That is 16,777,214 addresses. Farend looks at up to 65,536 at a time, so choose a smaller range, such as 10.0.0.0/24.');
    expect(refused(['10.55.3.7/8'])).toMatch(/such as 10\.55\.3\.0\/24\.$/); // near the address they typed
    expect(refused(['10.20.0.0/16', '10.21.0.0/16'])).toMatch(/such as 10\.20\.0\.0\/24\.$/);
    expect(refused(['10.20.0.0/16', '10.21.0.0/24'])).toMatch(/^That is 65,788 addresses/);
    expect(refused(['0.0.0.0/0'], { public: true, own: true })).not.toBe('allowed');
  });
  it('knows which addresses and networks are part of it', () => {
    const plan = planTargets(['10.20.0.10-50', '10.30.0.0/24']);
    expect(['10.20.0.9', '10.20.0.10', '10.20.0.50', '10.20.0.51', '10.30.0.0', '10.30.0.1', 'x'].map((ip) => inPlan(ip, plan))).toEqual([false, true, true, false, false, true, false]);
    expect(['10.20.0.0/24', '10.20.0.64/26', '10.0.0.0/8', '10.40.0.0/24', 'x'].map((c) => touchesNetwork(plan, c))).toEqual([true, false, true, false, false]);
  });
  it('says when a range is big enough to take a while', () => {
    expect(planTargets(['10.20.0.0/20']).big).toBe(false); // 4,094
    expect(planTargets(['10.20.0.0/19']).big).toBe(true);
  });
  it('refuses the public internet unless the person running Farend allowed it', () => {
    expect(refused(['203.0.113.0/24'])).toBe('Farend only looks at private networks, such as 192.168.1.0/24, and 203.0.113.0/24 is on the public internet. If it really is your own network, start Farend with FAREND_ALLOW_PUBLIC=1.');
    expect(refused(['203.0.113.0/24'], { public: true })).toBe('allowed');
    expect(refused(['192.167.255.250-192.168.0.5'])).toMatch(/public internet/); // half in, half out
    expect(refused(['172.16.0.0/11'])).not.toBe('allowed');
  });
  it('refuses the inside of the computer that scans, unless whoever is at that computer allowed it', () => {
    expect(refused(['127.0.0.1'])).toBe('127.0.0.1 is inside the computer Farend runs on, not on your network. Use something like 10.0.0.0/24, 10.0.0.10-50 or 10.0.0.5.');
    for (const t of ['127.0.0.0/8', '127.3.2.1', '126.255.255.250-127.0.0.5', '10.20.0.0/24, 127.0.0.1']) expect(refused([t], { public: true }), t).toMatch(/inside the computer/);
    expect(refused(['127.0.0.1', '127.0.1.0/24'], { own: true })).toBe('allowed');
  });
  it('always refuses addresses that can’t belong to a device', () => {
    for (const t of ['224.0.0.1', '239.255.255.250', '255.255.255.255', '0.0.0.0', '0.1.2.3', '250.1.1.1', '223.255.255.250-224.0.0.5']) {
      expect(refused([t], { public: true, own: true }), t).toMatch(/can’t belong to a device/);
      expect(refused([t]), t).not.toBe('allowed');
    }
  });
  it('finds nothing wrong with nothing', () => {
    for (const none of [[], ['  '], [' , ']]) expect(planTargets(none)).toEqual({ ranges: [], count: 0, targets: [], big: false, problem: '' });
  });
  it('explains everything else in plain words', () => {
    for (const t of ['printer.local', '10.0.0', '10.0.0.0/', '10.0.0.0/2x', '10.0.0.1-', '10.0.0.1-2-3', '10.0.0.1-300', 'fe80::1', '10.0.0.0/24/24', '; rm -rf /']) {
      expect(refused([t]), t).toMatch(/^Farend can’t scan “.+”\. Use something like 10\.0\.0\.0\/24, 10\.0\.0\.10-50 or 10\.0\.0\.5\.$/);
    }
    expect(refused(['10.0.0.0/33'])).toBe('Farend can’t scan 10.0.0.0/33. The number after the slash goes up to 32.');
    expect(refused(['10.0.0.50-10'])).toBe('The range 10.0.0.50-10 runs backwards. Put the lower address first.');
    expect(refused(['x'.repeat(5000)]).length).toBeLessThan(200);
  });
});
