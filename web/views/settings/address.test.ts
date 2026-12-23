import { describe, expect, it } from 'vitest';
import { Settings } from '../../../shared/schema.ts';
import { addressForOthers, choices, isOnlyHere, tidyAddress } from './address.ts';

const LAN = 'http://10.20.0.5:4870';
const OTHER = 'http://192.0.2.20:4870';
const HERE = 'http://localhost:4870';

describe('addresses that only work on one computer', () => {
  it('knows them in all their forms', () => {
    for (const a of [HERE, 'http://127.0.0.1:4870', 'http://127.1', 'http://[::1]:4870', 'http://farend.localhost', 'http://0.0.0.0:4870', 'http://LOCALHOST']) expect(isOnlyHere(a), a).toBe(true);
    for (const a of [LAN, 'https://farend.example', 'http://localhost.example', 'not an address']) expect(isOnlyHere(a), a).toBe(false);
  });
});

describe('what to offer', () => {
  it('puts the address in use first, once, and leaves out the ones no phone can open', () => {
    expect(choices(OTHER, [LAN, OTHER, HERE])).toEqual([OTHER, LAN]);
    expect(choices(HERE, [LAN, HERE])).toEqual([LAN]);
    expect(choices('https://farend.example', [HERE])).toEqual(['https://farend.example']);
    expect(choices(HERE, [HERE])).toEqual([]);
  });
});

describe('the address in a code', () => {
  it('is the one that was chosen, or how you got here, or the best one there is', () => {
    expect(addressForOthers({ publicUrl: 'https://farend.example', here: LAN, addresses: [LAN] })).toBe('https://farend.example');
    expect(addressForOthers({ publicUrl: '', here: OTHER, addresses: [LAN, OTHER] })).toBe(OTHER);
    expect(addressForOthers({ publicUrl: '', here: HERE, addresses: [LAN, HERE] })).toBe(LAN);
  });
  it('is nothing while only one computer can open Farend', () => {
    expect(addressForOthers({ publicUrl: '', here: HERE, addresses: [HERE] })).toBeNull();
  });
});

describe('an address that was typed in', () => {
  it('is tidied into one the server accepts', () => {
    const wanted: [string, string][] = [
      ['10.20.0.5:4870', LAN], [' http://10.20.0.5:4870/ ', LAN], ['farend.example', 'http://farend.example'], ['HTTPS://Farend.Example/closet/', 'https://farend.example/closet'],
      ['http://someone:secret@farend.example/?x=1#y', 'http://farend.example'], ['farend.local:4870', 'http://farend.local:4870'],
    ];
    for (const [typed, url] of wanted) {
      expect(tidyAddress(typed).url, typed).toBe(url);
      expect(Settings.safeParse({ publicUrl: url }).success, url).toBe(true);
    }
  });
  it('is refused with a reason when it can’t work', () => {
    expect(tidyAddress('  ').problem).toBe('Type an address');
    expect(tidyAddress('ftp://farend.example').problem).toMatch(/http/);
    expect(tidyAddress('localhost:4870').problem).toMatch(/phone itself/);
    expect(tidyAddress('the pc in the office').problem).toMatch(/can’t open that/);
    expect(tidyAddress('http://').problem).toMatch(/can’t open that/);
  });
});
