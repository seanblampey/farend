import { describe, expect, test } from 'vitest';
import { textToTarget } from '../../../app/where.ts';
import { homeOf, isNumber, reachOf, signUrl } from './address.ts';
import { pairUp, sizeOf, type Sign } from './layout.ts';

const sign = (key: string): Sign => ({ key, site: 'Farm', rack: key, url: 'https://racks.example/s/abc' });

describe('who can open an address', () => {
  test('nobody but this computer', () => {
    for (const x of ['http://localhost:4870/s/a', 'http://farend.localhost/s/a', 'http://127.0.0.1:4870/s/a', 'http://[::1]:4870/s/a', 'http://0.0.0.0/s/a', '', 'not an address']) expect(reachOf(x), x).toBe('nowhere');
  });
  test('phones on the same network', () => {
    for (const x of ['http://10.20.0.5:4870/s/a', 'http://192.168.1.4/s/a', 'http://172.16.0.1/', 'http://172.31.9.9/', 'http://100.64.0.1/', 'http://[fd00:1::2]/', 'http://[fe80::1]/', 'http://closet/s/a', 'http://closet.local/', 'https://farend.home.arpa/']) expect(reachOf(x), x).toBe('nearby');
  });
  test('anybody', () => {
    for (const x of ['https://racks.example.com/s/a', 'http://203.0.113.9/', 'http://172.32.0.1/', 'http://100.128.0.1/', 'http://[2001:db8::1]/', 'https://RACKS.example.com./']) expect(reachOf(x), x).toBe('anywhere');
  });
  test('knows a number from a name', () => {
    expect(isNumber('http://10.20.0.5:4870/s/a')).toBe(true);
    expect(isNumber('http://[fd00:1::2]/')).toBe(true);
    expect(isNumber('http://closet.local/')).toBe(false);
  });
});

describe('the address in a code', () => {
  test('starts the page at the rack the sign is on', () => {
    const url = signUrl('https://racks.example/s/abc', 'rack-main');
    expect(url).toBe('https://racks.example/s/abc?at=rack.rack-main');
    expect(textToTarget(new URL(url).searchParams.get('at'))).toEqual({ type: 'rack', id: 'rack-main' });
  });
  test('has nothing extra for a sign about the whole site', () => expect(signUrl('https://racks.example/s/abc', null)).toBe('https://racks.example/s/abc'));
  test('is shown without the code itself', () => expect(homeOf('http://10.20.0.5:4870/s/abc')).toBe('http://10.20.0.5:4870'));
});

describe('signs on paper', () => {
  test('one is printed twice on a sheet that is cut in half', () => expect(pairUp([sign('a')], 'a4').map((x) => x.map((y) => y?.key))).toEqual([['a', 'a']]));
  test('several go two to a sheet, and an odd one leaves a gap', () => expect(pairUp([sign('a'), sign('b'), sign('c')], 'letter').map((x) => x.map((y) => y?.key ?? null))).toEqual([['a', 'b'], ['c', null]]));
  test('A5 takes one each', () => expect(pairUp([sign('a'), sign('b')], 'a5')).toHaveLength(2));
  test('nothing to print is no sheets', () => { expect(pairUp([], 'a4')).toEqual([]); expect(pairUp([], 'a5')).toEqual([]); });
  test('two A5 signs side by side fill A4 on its side', () => {
    expect(sizeOf('a4')).toEqual({ width: 297, height: 210 });
    expect(sizeOf('a5').height).toBe(sizeOf('a4').height);
    expect(2 * sizeOf('a5').width).toBeLessThanOrEqual(sizeOf('a4').width);
  });
});
