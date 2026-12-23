import { describe, expect, it } from 'vitest';
import { planTargets, sizeOf } from '../../../../discovery/net/addresses.ts';
import { TAKES_A_WHILE, addressesAt, ipNumber, planScan, samePlace } from './targets.ts';

describe('reading places to scan', () => {
  it('reads networks, ranges and single addresses, however they are spaced', () => {
    expect(planScan([], '10.20.0.0/24')).toEqual({ targets: ['10.20.0.0/24'], count: 254, problem: '' });
    expect(planScan([], ' 10.20.0.10 – 50 ')).toEqual({ targets: ['10.20.0.10-50'], count: 41, problem: '' });
    expect(planScan([], '10.20.0.250-10.20.1.5')).toEqual({ targets: ['10.20.0.250-10.20.1.5'], count: 12, problem: '' });
    expect(planScan([], '10.20.0.5, 10.20.0.9;10.20.0.7\n10.20.0.5')).toEqual({ targets: ['10.20.0.5', '10.20.0.9', '10.20.0.7'], count: 3, problem: '' });
  });
  it('turns someone’s own address and mask into the network it is on', () => {
    expect(planScan([], '10.20.0.57/24').targets).toEqual(['10.20.0.0/24']);
  });
  it('counts an address once when what is ticked and what is typed overlap', () => {
    expect(planScan(['10.20.0.0/24'], '10.20.0.10-50').count).toBe(254);
    expect(planScan(['10.20.0.0/24', '10.20.0.0/24'], '').targets).toEqual(['10.20.0.0/24']);
    expect(planScan(['10.20.0.0/29'], '10.20.0.4-12').count).toBe(12);
  });
  it('is empty when nothing is chosen', () => {
    expect(planScan([], ' , ')).toEqual({ targets: [], count: 0, problem: '' });
  });
  it('says what to change when it can’t be read', () => {
    expect(planScan(['10.20.0.0/24'], 'the shed').problem).toMatch(/the shed.*Use something like/);
    expect(planScan([], '10.20.0.0/33').problem).toMatch(/10\.20\.0\.0\/33.*goes up to 32/);
    expect(planScan([], '10.20.0.50-10').problem).toMatch(/10\.20\.0\.50-10.*lower address first/);
    expect(planScan([], '10.20.0.1-2-3').problem).toMatch(/10\.20\.0\.1-2-3.*Use something like/);
  });
  it('refuses more than the scanner would take, and says when it will take a while', () => {
    expect(planScan(['10.0.0.0/8'], '').problem).toBe('That is 16,777,214 addresses. Farend looks at up to 65,536 at a time, so choose a smaller range, such as 10.0.0.0/24.');
    expect(planScan([], '10.20.0.0/16').problem).toBe('');
    expect(planScan([], '10.20.0.0/20').count).toBeLessThanOrEqual(TAKES_A_WHILE);
    expect(planScan([], '10.20.0.0/19').count).toBeGreaterThan(TAKES_A_WHILE);
  });
  it('knows when two ways of writing a place mean the same one', () => {
    expect(samePlace('10.20.0.7/24', '10.20.0.0/24')).toBe(true);
    expect(samePlace('10.20.0.0/24', '10.20.0.0/25')).toBe(false);
    expect(samePlace('10.20.0.10 - 10.20.0.50', '10.20.0.10-50')).toBe(true);
    expect(samePlace('nonsense', 'nonsense ')).toBe(true);
  });
  it('orders addresses the way people count', () => {
    expect(ipNumber('10.20.0.9')! < ipNumber('10.20.0.10')!).toBe(true);
    expect(ipNumber('fe80::1')).toBeNull();
  });
});

describe('agreement with the scanner', () => {
  const same = ['10.20.0.0/24', '10.20.0.57/24', '10.20.0.10-50', '10.20.0.10-10.20.0.50', '10.20.0.250-10.20.1.5', '10.20.0.5', '10.20.0.8/31', '10.20.0.8/32', '10.20.0.0/19', '172.16.0.0/16', '10.20.0.1-5, 10.20.0.4-9'];
  it.each(same)('counts %s the same', (text) => {
    const theirs = planTargets([text]);
    const ours = planScan([], text);
    expect([ours.targets, ours.count, ours.problem, ours.count > TAKES_A_WHILE]).toEqual([theirs.labels, theirs.count, '', theirs.big]);
    expect(planTargets(ours.targets).count).toBe(theirs.count);
  });
  it.each(['nonsense', '10.20.0', '10.20.0.300', '10.20.0.0/33', '10.20.0.9-3', '10.20.0.1-2-3', '10.0.0.0/8', '10.20.0.0/16, 10.21.0.0/24', `${'9'.repeat(60)}`])('refuses %s in the same words', (text) => {
    expect(() => planTargets([text])).toThrow(planScan([], text).problem);
  });
  it('gives networks the same size', () => {
    for (const c of ['10.20.0.0/24', '10.20.0.8/31', '10.20.0.8/32', '10.20.0.0/30', '10.0.0.0/8']) expect(addressesAt(c)).toBe(sizeOf(c));
  });
});
