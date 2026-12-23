import { describe, expect, it } from 'vitest';
import { EVERYTHING, ORDERS, readAddress, writeAddress, type At, type Browse } from './address.ts';

const round = (browse: Browse, at?: At) => readAddress(writeAddress(browse, at).split('?')[1] ?? '');

describe('the address of what is on screen', () => {
  it('is just /equipment until something is chosen', () => {
    expect(writeAddress(EVERYTHING)).toBe('/equipment');
    expect(readAddress('')).toEqual({ browse: EVERYTHING, at: { at: 'wall' } });
  });

  it('comes back exactly as it went in', () => {
    const browse: Browse = { find: '48 poe+ & more', kind: 'access-point', maker: 'Cisco Meraki', as: 'list', by: '-poe' };
    const places: At[] = [{ at: 'wall' }, { at: 'see', id: 'gen-tv' }, { at: 'start' }, { at: 'make', from: 'ubnt-usw-24' }, { at: 'change', id: 't_7k2m9q' }];
    for (const at of places) expect(round(browse, at)).toEqual({ browse, at });
  });

  it('keeps every order the list offers', () => {
    for (const { by } of ORDERS) expect(round({ ...EVERYTHING, by }).browse.by).toBe(by);
  });

  it('ignores what it does not understand', () => {
    expect(readAddress('kind=spaceship&as=film&by=--poe&type=&change=')).toEqual({ browse: EVERYTHING, at: { at: 'wall' } });
    expect(readAddress(`find=${'x'.repeat(900)}`).browse.find).toHaveLength(120);
  });
});
