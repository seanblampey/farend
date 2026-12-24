import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../library/index.ts';
import { socketOn } from './paths.ts';

const socket = (id: string, farPort = '', kind: 'rj45' | 'sfp' = 'rj45'): string | null => socketOn(LIBRARY.find((t) => t.id === id) ?? expect.fail(`no equipment type called ${id}`), farPort, kind);

describe('the socket a lead from a switch must be in', () => {
  it('is the one it takes its power through', () => {
    expect(socket('gen-camera')).toBe('lan-1');
    expect(socket('ubnt-u6-iw')).toBe('up-1'); // and not the one that hands power on, or the three beside it
    expect(socket('gen-phone')).toBe('lan-1');
  });
  it('is the one made for that on a camera recorder, and not one of those for cameras', () => {
    expect(socket('hikvision-ds-7616ni-i2-16p')).toBe('lan-1');
    expect(socket('ubnt-unvr-instant')).toBe('up-1');
  });
  it('is the one the far end named, whatever is usual', () => {
    expect(socket('hikvision-ds-7616ni-i2-16p', 'cam-3')).not.toBe('lan-1');
    expect(socket('gen-switch-24', 'Port 7')).toBe('lan-7');
  });
  it('is anybody’s guess on gear that is plugged into in all sorts of ways', () => {
    for (const id of ['gen-switch-24', 'gen-firewall-1u', 'fortinet-100f']) expect(socket(id)).toBeNull();
    expect(socket('watchguard-t145', '', 'sfp')).toBe('sfp-1'); // the only one of its sort
  });
});
